/**
 * useTimeEntries - React hook for time entries (multi-doc aware)
 * 
 * Handles active entries and on-demand loading of historical entries by year
 */

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import type * as Y from 'yjs';
import { useYjs } from '@/contexts/YjsContext';
import type { MultiTimerState, Task, TimeEntry } from '@/stores/yjs/types';
import { generateId } from '@/utils/idUtils';
import { markMeaningfulActivity } from '@/utils/usageMetrics';
import { objectToYMap, updateEntityFields } from '@/stores/yjs/entityUtils';
import { collectValidatedEntities, readValidatedEntity, validateCollectionEntity } from '@/stores/yjs/validation';
import {
    assertManualTimeEntryDeletion,
    buildManualTimeEntry,
    buildManualTimeEntryUpdate,
} from '@/domain/time/manualTimeEntryOperations';

export interface UseTimeEntriesOptions {
    /** Read only the always-loaded entries-active document. */
    activeOnly?: boolean;
    /** Filter to a specific task */
    taskId?: string;
    /** Start date filter (timestamp) */
    startDate?: number;
    /** End date filter (timestamp) */
    endDate?: number;
    /** Project ID to filter by (via tasks) */
    projectId?: string;
    /** Load all historical entry years (e.g. for "All Time" invoice composition) */
    loadAllYears?: boolean;
    /** When false, skips reading and subscribing to entry maps while keeping mutation callbacks available. */
    enabled?: boolean;
}

export function useTimeEntries(options: UseTimeEntriesOptions = {}) {
    const { store, isReady, loadEntriesForYear, getAvailableYears } = useYjs();
    const enabled = options.enabled !== false;
    
    // State
    const [entries, setEntries] = useState<TimeEntry[]>([]);
    const [isLoading, setIsLoading] = useState(enabled);
    const [loadingYears, setLoadingYears] = useState<Set<number>>(new Set());
    const [loadedYears, setLoadedYears] = useState<Set<number>>(new Set());
    const [isEnumeratingYears, setIsEnumeratingYears] = useState(false);
    const [externalYearLoadRevision, setExternalYearLoadRevision] = useState(0);
    const loadingYearsRef = useRef(loadingYears);
    const loadedYearsRef = useRef(loadedYears);
    loadingYearsRef.current = loadingYears;
    loadedYearsRef.current = loadedYears;

    // Reset loaded-year tracking when the store resets (clearAllData / restoreBackupData)
    useEffect(() => {
        if (isReady) return;
        setEntries([]);
        setIsLoading(true);
        setLoadingYears(new Set());
        setLoadedYears(new Set());
        setIsEnumeratingYears(false);
    }, [isReady]);

    // Stay reactive to historical year documents loaded by other hooks/commands
    useEffect(() => {
        if (!enabled || !isReady || options.activeOnly) return;
        if (typeof store.onYearDocLoaded !== 'function') return;
        return store.onYearDocLoaded(() => {
            setExternalYearLoadRevision((rev) => rev + 1);
        });
    }, [enabled, isReady, options.activeOnly, store]);

    // Sync entries from store
    const syncEntries = useCallback(() => {
        if (!isReady || !enabled) return;

        const allEntries = options.activeOnly
            ? collectValidatedEntities<TimeEntry>(
                'timeEntries',
                store.activeTimeEntries as any,
                'active-only time entries',
            )
            : store.getAllTimeEntries();
        
        // Apply filters
        let filtered = allEntries;
        
        if (options.taskId) {
            filtered = filtered.filter(e => e.taskId === options.taskId);
        }
        
        if (options.startDate !== undefined) {
            filtered = filtered.filter((e) => {
                const entryEnd = typeof e.end === 'number' ? e.end : e.start;
                return entryEnd >= options.startDate!;
            });
        }
        
        if (options.endDate !== undefined) {
            filtered = filtered.filter(e => e.start <= options.endDate!);
        }
        
        // Sort by start time descending (most recent first)
        filtered.sort((a, b) => b.start - a.start);
        
        setEntries(filtered);
        setIsLoading(false);
    }, [enabled, isReady, store, options.activeOnly, options.taskId, options.startDate, options.endDate]);

    const getLoadedEntryTargets = useCallback(() => {
        if (typeof store.getLoadedTimeEntryMaps === 'function') {
            return store.getLoadedTimeEntryMaps();
        }
        return [{
            docName: 'entries-active' as const,
            doc: store.activeEntriesDoc,
            map: store.activeTimeEntries,
        }];
    }, [store]);

    const findOwningEntryTarget = useCallback((id: string) => {
        for (const target of getLoadedEntryTargets()) {
            if (target.map?.has(id)) {
                return target;
            }
        }
        return null;
    }, [getLoadedEntryTargets]);

    // Initial load and subscribe to active + loaded historical entry maps
    useEffect(() => {
        if (!enabled) {
            setEntries([]);
            setIsLoading(false);
            return;
        }
        if (!isReady) return;

        syncEntries();

        const targets = options.activeOnly
            ? [{ map: store.activeTimeEntries }]
            : getLoadedEntryTargets();
        const handler = () => syncEntries();
        targets.forEach((target) => target.map?.observeDeep(handler));

        return () => {
            targets.forEach((target) => target.map?.unobserveDeep(handler));
        };
    }, [enabled, isReady, store, syncEntries, options.activeOnly, getLoadedEntryTargets, loadedYears, externalYearLoadRevision]);

    // Load entries for a specific year
    const loadYear = useCallback(async (year: number) => {
        if (loadingYears.has(year) || loadedYears.has(year)) return;

        setLoadingYears(prev => new Set(prev).add(year));
        
        try {
            await loadEntriesForYear(year);
            setLoadedYears(prev => new Set(prev).add(year));
            syncEntries();
        } finally {
            setLoadingYears(prev => {
                const next = new Set(prev);
                next.delete(year);
                return next;
            });
        }
    }, [loadEntriesForYear, loadingYears, loadedYears, syncEntries]);

    const loadYearRef = useRef(loadYear);
    loadYearRef.current = loadYear;

    // Auto-load years for date range or all-time queries
    useEffect(() => {
        if (!isReady || !enabled) return;

        if (options.loadAllYears) {
            let cancelled = false;
            setIsEnumeratingYears(true);
            void Promise.resolve(getAvailableYears()).then((years) => {
                if (cancelled) return;
                for (const year of years) {
                    if (!store.isYearLoaded(year) && !loadingYearsRef.current.has(year) && !loadedYearsRef.current.has(year)) {
                        void loadYearRef.current(year);
                    }
                }
            }).catch((error) => {
                console.warn('[useTimeEntries] Unable to enumerate available years:', error);
            }).finally(() => {
                if (!cancelled) {
                    setIsEnumeratingYears(false);
                }
            });
            return () => {
                cancelled = true;
                setIsEnumeratingYears(false);
            };
        }

        if (options.startDate === undefined || options.endDate === undefined) return;

        const startLocalDate = new Date(options.startDate);
        // Cross-year entries (e.g., Dec 31 23:30 - Jan 1 00:30) live in startYear - 1
        const startYear = startLocalDate.getMonth() === 0 && startLocalDate.getDate() <= 2
            ? startLocalDate.getFullYear() - 1
            : startLocalDate.getFullYear();
        const endYear = new Date(options.endDate).getFullYear();

        let cancelled = false;
        setIsEnumeratingYears(true);
        void Promise.resolve(getAvailableYears()).then((availableYears) => {
            if (cancelled) return;
            const availableSet = Array.isArray(availableYears) ? new Set(availableYears) : null;
            for (let year = startYear; year <= endYear; year++) {
                if (availableSet && !availableSet.has(year)) continue;
                if (!store.isYearLoaded(year) && !loadingYearsRef.current.has(year) && !loadedYearsRef.current.has(year)) {
                    void loadYearRef.current(year);
                }
            }
        }).catch((error) => {
            console.warn('[useTimeEntries] Unable to enumerate available years:', error);
        }).finally(() => {
            if (!cancelled) {
                setIsEnumeratingYears(false);
            }
        });

        return () => {
            cancelled = true;
            setIsEnumeratingYears(false);
        };
    }, [enabled, isReady, options.loadAllYears, options.startDate, options.endDate, store, getAvailableYears]);

    // CRUD operations
    const createEntry = useCallback((data: Omit<TimeEntry, 'id'>): TimeEntry => {
        if (!isReady) throw new Error('Store not ready');
        const now = Date.now();
        const createdAt = typeof data.createdAt === 'number' ? data.createdAt : now;
        const updatedAt = typeof data.updatedAt === 'number' ? data.updatedAt : now;
        
        const entry = validateCollectionEntity<TimeEntry>('timeEntries', {
            id: generateId(),
            ...data,
            createdAt,
            updatedAt,
        }, 'create time entry');
        const entityMap = objectToYMap(entry as unknown as Record<string, unknown>);
        (store.activeTimeEntries as any).set(entry.id, entityMap);
        markMeaningfulActivity('time_entry_create');
        return entry;
    }, [isReady, store]);

    const updateEntry = useCallback((id: string, updates: Partial<TimeEntry>): TimeEntry | undefined => {
        if (!isReady) return undefined;

        const target = findOwningEntryTarget(id);
        if (!target) return undefined;

        const existingEntry = readValidatedEntity<TimeEntry>('timeEntries', target.map.get(id), `update time entry ${id}`);
        if (!existingEntry) return undefined;

        const updatesWithTimestamp = { ...updates, updatedAt: Date.now() };
        const merged = { ...existingEntry, ...updatesWithTimestamp };
        const validated = validateCollectionEntity<TimeEntry>('timeEntries', merged, `update time entry ${id}`);

        const applyUpdate = () => {
            const result = updateEntityFields(target.map as any, id, updatesWithTimestamp as Record<string, unknown>);
            if (!result) {
                const entityMap = objectToYMap(validated as unknown as Record<string, unknown>);
                (target.map as any).set(id, entityMap);
            }
        };
        if (target.doc && typeof target.doc.transact === 'function') {
            target.doc.transact(applyUpdate);
        } else {
            applyUpdate();
        }
        markMeaningfulActivity('time_entry_update');
        return validated;
    }, [isReady, findOwningEntryTarget]);

    const deleteEntry = useCallback((id: string): boolean => {
        if (!isReady) return false;
        const target = findOwningEntryTarget(id);
        if (!target) return false;

        if (target.doc && typeof target.doc.transact === 'function') {
            target.doc.transact(() => target.map.delete(id));
        } else {
            target.map.delete(id);
        }
        markMeaningfulActivity('time_entry_delete');
        return true;
    }, [isReady, findOwningEntryTarget]);

    const createManualEntry = useCallback(async (data: Omit<TimeEntry, 'id'>): Promise<TimeEntry> => {
        if (!isReady) throw new Error('Store not ready');
        const archivedTaskMap = typeof store.loadArchivedTasks === 'function'
            ? await store.loadArchivedTasks()
            : store.archivedTasks;
        const operationEntries = typeof store.loadAllTimeEntries === 'function'
            ? await store.loadAllTimeEntries()
            : store.getAllTimeEntries();
        const task = readValidatedEntity<Task>('tasks', store.tasks.get(data.taskId), `create manual entry task ${data.taskId}`)
            || (archivedTaskMap
                ? readValidatedEntity<Task>('tasks', archivedTaskMap.get(data.taskId), `create archived manual entry task ${data.taskId}`)
                : null);
        if (!task) throw new Error('Task not found');
        const operationTasks = [
            ...collectValidatedEntities<Task>('tasks', store.tasks as any, 'manual entry tasks'),
            ...(archivedTaskMap
                ? collectValidatedEntities<Task>('tasks', archivedTaskMap as any, 'manual entry archived tasks')
                : []),
        ];
        const operationTimers = store.timers
            ? collectValidatedEntities<MultiTimerState>('timers', store.timers as any, 'manual entry timers')
            : [];
        const now = Date.now();
        const entry = validateCollectionEntity<TimeEntry>('timeEntries', buildManualTimeEntry({
            id: generateId(),
            task,
            tasks: operationTasks,
            entries: operationEntries,
            timers: operationTimers,
            start: data.start,
            end: data.end,
            note: data.note,
            billingIncrementMinutes: data.billingIncrementMinutes,
            now,
        }), 'create manual time entry');

        store.activeEntriesDoc.transact(() => {
            (store.activeTimeEntries as any).set(entry.id, objectToYMap(entry as unknown as Record<string, unknown>));
        });
        markMeaningfulActivity('time_entry_create');
        return entry;
    }, [isReady, store]);

    const updateManualEntry = useCallback(async (id: string, updates: Partial<TimeEntry>): Promise<TimeEntry | undefined> => {
        if (!isReady) return undefined;
        const archivedTaskMap = typeof store.loadArchivedTasks === 'function'
            ? await store.loadArchivedTasks()
            : store.archivedTasks;
        const operationEntries = typeof store.loadAllTimeEntries === 'function'
            ? await store.loadAllTimeEntries()
            : store.getAllTimeEntries();
        const target = findOwningEntryTarget(id);
        if (!target) return undefined;
        const existing = readValidatedEntity<TimeEntry>('timeEntries', target.map.get(id), `update manual entry ${id}`);
        if (!existing) return undefined;
        const sourceTask = readValidatedEntity<Task>('tasks', store.tasks.get(existing.taskId), `update manual entry source task ${existing.taskId}`)
            || (archivedTaskMap
                ? readValidatedEntity<Task>('tasks', archivedTaskMap.get(existing.taskId), `update archived manual entry source task ${existing.taskId}`)
                : null);
        const taskId = updates.taskId ?? existing.taskId;
        const task = readValidatedEntity<Task>('tasks', store.tasks.get(taskId), `update manual entry task ${taskId}`)
            || (archivedTaskMap
                ? readValidatedEntity<Task>('tasks', archivedTaskMap.get(taskId), `update archived manual entry task ${taskId}`)
                : null);
        if (!task) throw new Error('Task not found');
        const operationTasks = [
            ...collectValidatedEntities<Task>('tasks', store.tasks as any, 'manual entry tasks'),
            ...(archivedTaskMap
                ? collectValidatedEntities<Task>('tasks', archivedTaskMap as any, 'manual entry archived tasks')
                : []),
        ];
        const operationTimers = store.timers
            ? collectValidatedEntities<MultiTimerState>('timers', store.timers as any, 'manual entry timers')
            : [];
        const built = buildManualTimeEntryUpdate({
            entry: existing,
            sourceTask,
            task,
            tasks: operationTasks,
            entries: operationEntries,
            timers: operationTimers,
            updates,
            now: Date.now(),
        });
        const validated = validateCollectionEntity<TimeEntry>('timeEntries', built, `update manual entry ${id}`);
        const persistedUpdates: Record<string, unknown> = {
            taskId: validated.taskId,
            start: validated.start,
            end: validated.end,
            note: validated.note,
            updatedAt: validated.updatedAt,
        };
        if (Object.prototype.hasOwnProperty.call(validated, 'billedDurationMs')) {
            persistedUpdates.billedDurationMs = validated.billedDurationMs;
        }
        if (Object.prototype.hasOwnProperty.call(validated, 'billingIncrementMinutes')) {
            persistedUpdates.billingIncrementMinutes = validated.billingIncrementMinutes;
        }
        const ninetyDaysAgo = Date.now() - (90 * 24 * 60 * 60 * 1000);
        const shouldLiveInYearDoc = validated.start < ninetyDaysAgo;
        const targetYear = new Date(validated.start).getFullYear();
        const desiredDocName = shouldLiveInYearDoc ? `entries-${targetYear}` : 'entries-active';

        if (target.docName !== desiredDocName) {
            let destinationMap: Y.Map<string, TimeEntry> | null = null;
            let destinationDoc: Y.Doc | null = null;
            if (desiredDocName === 'entries-active') {
                destinationMap = store.activeTimeEntries;
                destinationDoc = store.activeEntriesDoc ?? null;
            } else if (typeof store.loadEntriesForYear === 'function') {
                destinationMap = await store.loadEntriesForYear(targetYear);
                destinationDoc = store.getLoadedTimeEntryMaps?.().find((candidate) => candidate.docName === desiredDocName)?.doc ?? null;
            }

            if (destinationMap) {
                const writeDestination = () => {
                    (destinationMap as any).set(id, objectToYMap(validated as unknown as Record<string, unknown>));
                };
                if (destinationDoc && typeof destinationDoc.transact === 'function') {
                    destinationDoc.transact(writeDestination);
                } else {
                    writeDestination();
                }

                const removeSource = () => {
                    target.map.delete(id);
                };
                if (target.doc && typeof target.doc.transact === 'function') {
                    target.doc.transact(removeSource);
                } else {
                    removeSource();
                }

                markMeaningfulActivity('time_entry_update');
                return validated;
            }
        }

        const applyUpdate = () => {
            const updated = updateEntityFields(target.map as any, id, persistedUpdates);
            if (!updated) {
                (target.map as any).set(id, objectToYMap(validated as unknown as Record<string, unknown>));
            }
        };
        if (target.doc && typeof target.doc.transact === 'function') {
            target.doc.transact(applyUpdate);
        } else {
            applyUpdate();
        }
        markMeaningfulActivity('time_entry_update');
        return validated;
    }, [isReady, store, findOwningEntryTarget]);

    const deleteManualEntry = useCallback(async (id: string): Promise<boolean> => {
        if (!isReady) return false;
        const archivedTaskMap = typeof store.loadArchivedTasks === 'function'
            ? await store.loadArchivedTasks()
            : store.archivedTasks;
        if (!findOwningEntryTarget(id) && typeof store.loadAllTimeEntries === 'function') {
            await store.loadAllTimeEntries();
        }
        const target = findOwningEntryTarget(id);
        if (!target) return false;
        const existing = readValidatedEntity<TimeEntry>('timeEntries', target.map.get(id), `delete manual entry ${id}`);
        if (!existing) return false;
        const task = readValidatedEntity<Task>('tasks', store.tasks.get(existing.taskId), `delete manual entry task ${existing.taskId}`)
            || (archivedTaskMap
                ? readValidatedEntity<Task>('tasks', archivedTaskMap.get(existing.taskId), `delete archived manual entry task ${existing.taskId}`)
                : null);
        assertManualTimeEntryDeletion(existing, task);
        if (target.doc && typeof target.doc.transact === 'function') {
            target.doc.transact(() => target.map.delete(id));
        } else {
            target.map.delete(id);
        }
        markMeaningfulActivity('time_entry_delete');
        return true;
    }, [isReady, store, findOwningEntryTarget]);

    // Get entries for a specific task
    const getEntriesForTask = useCallback((taskId: string): TimeEntry[] => {
        return entries.filter(e => e.taskId === taskId);
    }, [entries]);

    // Get total time for a task
    const getTotalTimeForTask = useCallback((taskId: string): number => {
        return getEntriesForTask(taskId).reduce((sum, e) => sum + (e.end - e.start), 0);
    }, [getEntriesForTask]);

    // Stats
    const totalTime = useMemo(() => {
        return entries.reduce((sum, e) => sum + (e.end - e.start), 0);
    }, [entries]);

    return {
        // Data
        entries,
        isLoading,
        isLoadingMore: loadingYears.size > 0 || isEnumeratingYears,
        totalTime,
        
        // CRUD
        createEntry,
        updateEntry,
        deleteEntry,
        createManualEntry,
        updateManualEntry,
        deleteManualEntry,
        
        // Helpers
        getEntriesForTask,
        getTotalTimeForTask,
        loadYear,
        getAvailableYears,
    };
}
