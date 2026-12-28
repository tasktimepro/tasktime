import { markMeaningfulActivity } from '@/utils/usageMetrics';
/**
 * useProjects - React hook for projects collection
 * 
 * Provides reactive project data and CRUD operations
 */

import { useMemo, useCallback } from 'react';
import { useYjsCollection } from './useYjsCollection';
import { useYjs } from '@/contexts/YjsContext';
import { deleteWorkspaceRecords } from '@/stores/yjs/workspaceDeletion';
import { toStorageDate } from '@/utils/dateUtils';
import type { Project } from '@/stores/yjs/types';
import type { Client } from '@/stores/yjs/types';
import { collectValidatedEntities } from '@/stores/yjs/validation';
import { buildProjectEntity, buildProjectUpdates } from '@/domain/work/workEntityOperations';
import { generateId } from '@/utils/idUtils';

export interface UseProjectsOptions {
    /** When false, skips reactive collection subscriptions while keeping mutation callbacks available. */
    enabled?: boolean;
}

export function useProjects(options: UseProjectsOptions = {}) {
    const { store } = useYjs();
    const { items, isLoading, get, create, update } = useYjsCollection<Project>(
        (store) => store.projects,
        { collectionName: 'projects', enabled: options.enabled }
    );

    // Derived data
    const activeProjects = useMemo(
        () => items.filter(p => !p.archived),
        [items]
    );

    const archivedProjects = useMemo(
        () => items.filter(p => p.archived),
        [items]
    );

    const createProject = useCallback((data: Omit<Project, 'id'> & { id?: string }) => {
        const id = data.id || generateId();
        const clients = store.clients
            ? collectValidatedEntities<Client>('clients', store.clients as any, 'UI create project clients')
            : [];
        return create(buildProjectEntity({ data, id, now: Date.now(), clients }));
    }, [create, store]);

    const updateProject = useCallback((
        id: string,
        updates: Partial<Project>,
        updateOptions?: { origin?: unknown },
    ) => {
        const existing = get(id);
        if (!existing) return undefined;
        let normalizedUpdates = updates;
        if (store.clients) {
            const built = buildProjectUpdates({
                existing,
                updates,
                now: Date.now(),
                clients: collectValidatedEntities<Client>('clients', store.clients as any, 'UI update project clients'),
            });
            normalizedUpdates = Object.prototype.hasOwnProperty.call(updates, 'title')
                ? { ...updates, title: built.title }
                : updates;
        }
        const { id: _immutableId, ...persistedUpdates } = normalizedUpdates;
        return updateOptions
            ? update(id, persistedUpdates, updateOptions)
            : update(id, persistedUpdates);
    }, [get, store, update]);

    // Helper methods
    const archiveProject = useCallback((id: string) => {
        return update(id, { archived: true, archivedOnDate: toStorageDate(new Date()) });
    }, [update]);

    const unarchiveProject = useCallback((id: string) => {
        return update(id, { archived: false, archivedOnDate: null });
    }, [update]);

    const getProjectsByClient = useCallback((clientId: string) => {
        return items.filter(p => p.preferredClientId === clientId);
    }, [items]);

    const deleteProject = useCallback(async (id: string, options: { includeInvoiceDeletion?: boolean } = {}) => {
        await deleteWorkspaceRecords(store, { ...options, kind: 'project', id });
        markMeaningfulActivity('project_delete');
        return true;
    }, [store]);

    return {
        // Data
        projects: items,
        activeProjects,
        archivedProjects,
        isLoading,
        
        // CRUD
        getProject: get,
        createProject,
        updateProject,
        deleteProject,
        
        // Helpers
        archiveProject,
        unarchiveProject,
        getProjectsByClient,
    };
}
