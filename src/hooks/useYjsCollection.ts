/**
 * useYjsCollection - Generic hook for reactive Yjs Y.Map collections
 * 
 * Provides:
 * - Reactive state that updates when the Y.Map changes
 * - Type-safe CRUD operations
 * - Loading state tracking
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import * as Y from 'yjs';
import { useYjs } from '@/contexts/YjsContext';
import { generateId } from '@/utils/idUtils';
import { markMeaningfulActivity, type UsageMetricsAction } from '@/utils/usageMetrics';
import { readEntity, objectToYMap, yMapToObject, collectEntities } from '@/stores/yjs/entityUtils';
import { validateCollectionEntity, safeValidateCollectionEntity, type YjsCollectionName } from '@/stores/yjs/validation';
import { assertEntityIdentityAvailable } from '@/domain/entities/entityIdentity';

const COLLECTION_ACTION_BASE_NAMES: Partial<Record<YjsCollectionName, string>> = {
    businessInfos: 'business_info',
    clients: 'client',
    expenseCategories: 'expense_category',
    expenses: 'expense',
    invoices: 'invoice',
    invoiceTemplates: 'invoice_template',
    paymentMethods: 'payment_method',
    projects: 'project',
    tasks: 'task',
    taxReturnPeriods: 'tax_return_period',
    timeEntries: 'time_entry',
};

const getCollectionAction = (
    collectionName: YjsCollectionName | undefined,
    verb: 'create' | 'update' | 'delete'
): UsageMetricsAction => {
    const baseName = collectionName ? COLLECTION_ACTION_BASE_NAMES[collectionName] : null;

    if (!baseName) {
        return `generic_${verb}`;
    }

    return `${baseName}_${verb}`;
};

export interface UseYjsCollectionResult<T extends { id: string }> {
    /** All items in the collection */
    items: T[];
    /** Whether the collection is still loading */
    isLoading: boolean;
    /** Get a single item by ID */
    get: (id: string) => T | undefined;
    /** Create a new item (ID is optional - auto-generated if not provided) */
    create: (data: Omit<T, 'id'> & { id?: string }) => T;
    /** Update an existing item (automatically updates updatedAt timestamp) */
    update: (id: string, updates: Partial<T>, options?: { origin?: unknown }) => T | undefined;
    /** Delete an item */
    remove: (id: string) => boolean;
}

export interface UseYjsCollectionOptions {
    collectionName?: YjsCollectionName;
    /** When false, skips reading and subscribing to the collection while retaining mutation helpers. */
    enabled?: boolean;
}

/**
 * Generic hook for accessing a Yjs collection
 * 
 * @param getMap - Function to get the Y.Map from the store (called when store is ready)
 * @returns Reactive items array and CRUD operations
 */
export function useYjsCollection<T extends { id: string }>(
    getMap: (store: ReturnType<typeof useYjs>['store']) => Y.Map<string, T>,
    options: UseYjsCollectionOptions = {}
): UseYjsCollectionResult<T> {
    const { store, isReady } = useYjs();

    const readValidItems = useCallback((map: Y.Map<string, unknown>, context: string) => {
        const entities = collectEntities<unknown>(map);

        if (!options.collectionName) {
            return entities as T[];
        }

        const items: T[] = [];

        for (const entity of entities) {
            const validated = safeValidateCollectionEntity<T>(options.collectionName, entity, context);

            if (validated) {
                items.push(validated);
            }
        }

        return items;
    }, [options.collectionName]);

    const enabled = options.enabled !== false;

    const getInitialItems = useCallback(() => {
        if (!isReady || !enabled) return [] as T[];

        try {
            const map = getMap(store);
            return readValidItems(map as unknown as Y.Map<string, unknown>, 'initial collection read');
        } catch {
            return [] as T[];
        }
    }, [enabled, getMap, isReady, readValidItems, store]);

    // Start with a snapshot if the store is already ready to avoid empty-state flicker on mount
    const [items, setItems] = useState<T[]>(getInitialItems);
    const [isLoading, setIsLoading] = useState(enabled ? !isReady : false);

    // Get the Y.Map (memoized to avoid recreating on every render)
    const yMap = useMemo(() => {
        if (!isReady) return null;
        try {
            return getMap(store);
        } catch {
            return null;
        }
    }, [store, isReady, getMap]);

    // Sync state from Yjs to React
    const syncState = useCallback(() => {
        if (!yMap || !enabled) return;
        
        setItems(readValidItems(yMap as unknown as Y.Map<string, unknown>, 'collection sync'));
    }, [enabled, readValidItems, yMap]);

    // Initial load and subscribe to changes
    // Uses observeDeep to detect field-level changes in nested Y.Maps
    useEffect(() => {
        if (!enabled) {
            setItems([]);
            setIsLoading(false);
            return;
        }
        if (!yMap) return;

        // Initial sync
        syncState();
        setIsLoading(false);

        // Subscribe to changes (observeDeep catches nested Y.Map field updates)
        const handler = () => syncState();
        yMap.observeDeep(handler);

        return () => yMap.unobserveDeep(handler);
    }, [enabled, yMap, syncState]);

    // CRUD operations
    const get = useCallback((id: string): T | undefined => {
        if (!yMap) return undefined;
        const entity = readEntity<unknown>(yMap.get(id));

        if (entity == null || !options.collectionName) {
            return entity as T | undefined;
        }

        return safeValidateCollectionEntity<T>(options.collectionName, entity, `read ${options.collectionName}.${id}`);
    }, [options.collectionName, yMap]);

    const create = useCallback((data: Omit<T, 'id'> & { id?: string }): T => {
        if (!yMap) {
            throw new Error('Collection not ready');
        }
        const id = (data as { id?: string }).id || generateId();
        const now = Date.now();
        const createdAt = typeof (data as { createdAt?: number }).createdAt === 'number'
            ? (data as { createdAt?: number }).createdAt as number
            : now;
        const updatedAt = typeof (data as { updatedAt?: number }).updatedAt === 'number'
            ? (data as { updatedAt?: number }).updatedAt as number
            : now;
        const item = { 
            ...data, 
            id,
            createdAt,
            updatedAt,
        } as unknown as Record<string, unknown>;

        const validatedItem = options.collectionName
            ? validateCollectionEntity<T>(options.collectionName, item, `create ${options.collectionName}.${id}`)
            : item as unknown as T;

        assertEntityIdentityAvailable({
            id,
            existingIds: yMap.keys(),
            label: options.collectionName || 'Entity',
        });

        const entityMap = objectToYMap(validatedItem as unknown as Record<string, unknown>);
        (yMap as unknown as Y.Map<string, unknown>).set(id, entityMap);
        markMeaningfulActivity(getCollectionAction(options.collectionName, 'create'));

        return validatedItem;
    }, [options.collectionName, yMap]);

    const update = useCallback((id: string, updates: Partial<T>, updateOptions?: { origin?: unknown }): T | undefined => {
        if (!yMap) return undefined;
        
        const rawMap = yMap as unknown as Y.Map<string, unknown>;
        const existing = rawMap.get(id);
        if (existing == null) return undefined;

        const updatesWithTimestamp = { ...updates, updatedAt: Date.now() } as Record<string, unknown>;

        const existingEntity = existing instanceof Y.Map
            ? yMapToObject<Record<string, unknown>>(existing)
            : existing as Record<string, unknown>;

        const mergedEntity = { ...existingEntity, ...updatesWithTimestamp };
        const validatedEntity = options.collectionName
            ? validateCollectionEntity<T>(options.collectionName, mergedEntity, `update ${options.collectionName}.${id}`)
            : mergedEntity as unknown as T;

        const applyUpdate = () => {
            if (existing instanceof Y.Map) {
                // New format: field-level CRDT update
                for (const key of Object.keys(updatesWithTimestamp)) {
                    const value = (validatedEntity as Record<string, unknown>)[key];

                    if (value === undefined) {
                        existing.delete(key);
                    } else {
                        existing.set(key, value);
                    }
                }

                return;
            }

            // Old format: merge and convert to nested Y.Map
            const entityMap = objectToYMap(validatedEntity as unknown as Record<string, unknown>);
            rawMap.set(id, entityMap);
        };

        const parentDoc = (yMap as unknown as { doc?: Y.Doc }).doc;

        if (parentDoc) {
            parentDoc.transact(applyUpdate, updateOptions?.origin);
        } else {
            applyUpdate();
        }

        markMeaningfulActivity(getCollectionAction(options.collectionName, 'update'));

        return validatedEntity;
    }, [options.collectionName, yMap]);

    const remove = useCallback((id: string): boolean => {
        if (!yMap?.has(id)) return false;
        yMap.delete(id);
        markMeaningfulActivity(getCollectionAction(options.collectionName, 'delete'));
        return true;
    }, [options.collectionName, yMap]);

    return {
        items,
        isLoading,
        get,
        create,
        update,
        remove,
    };
}
