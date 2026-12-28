import { useCallback, useEffect, useRef, useState } from 'react';
import { useProjects } from './useProjects';
import { useYjs } from '@/contexts/YjsContext';
import {
    cloneProjectNotesDocument,
    createProjectNotesPayload,
    createEmptyProjectNotesDocument,
} from '@/utils/projectNotesUtils';
import { PROJECT_NOTES_LOCAL_SAVE_ORIGIN } from '@/constants/syncOrigins';
import type { ProjectNotes, TipTapJsonNode } from '@/stores/yjs/types';

type CommitOptions = {
    updateState?: boolean;
    force?: boolean;
};

type CommitTimer = ReturnType<typeof setTimeout>;

const PROJECT_NOTES_LOCAL_COMMIT_DEBOUNCE_MS = 350;

export function useProjectNotes(projectId: string, initialNotes?: ProjectNotes | null) {
    const { updateProject } = useProjects();
    const {
        isDriveConnected,
        isCloudConnected,
        isSyncing,
        manualSyncInProgress,
        pendingSyncChanges,
        lastSyncedAt,
        forceSyncDrive,
        forceSyncCloud,
    } = useYjs();
    const cloudConnected = isCloudConnected ?? isDriveConnected;
    const syncCloud = forceSyncCloud ?? forceSyncDrive;

    const initialDocumentRef = useRef<TipTapJsonNode>(
        cloneProjectNotesDocument(initialNotes?.content ?? createEmptyProjectNotesDocument())
    );
    const latestDocumentRef = useRef<TipTapJsonNode>(cloneProjectNotesDocument(initialDocumentRef.current));
    const lastCommittedSerializedRef = useRef(JSON.stringify(initialDocumentRef.current));
    const scheduledCommitRef = useRef<CommitTimer | null>(null);
    const flushPendingNotesRef = useRef<(options?: CommitOptions) => boolean>(() => false);
    const isMountedRef = useRef(true);

    const [isDirty, setIsDirty] = useState(false);
    const [isSavingLocal, setIsSavingLocal] = useState(false);
    const [lastLocalSavedAt, setLastLocalSavedAt] = useState<number | null>(null);
    const [remoteDocumentUpdate, setRemoteDocumentUpdate] = useState<{
        document: TipTapJsonNode;
        version: number;
    } | null>(null);
    const [remoteUpdatePending, setRemoteUpdatePending] = useState(false);
    const pendingRemoteDocumentRef = useRef<TipTapJsonNode | null>(null);
    const remoteUpdateVersionRef = useRef(0);

    const commitNotes = useCallback((options: CommitOptions = {}) => {
        const { updateState = true } = options;

        const document = cloneProjectNotesDocument(latestDocumentRef.current);
        const serialized = JSON.stringify(document);

        if (serialized === lastCommittedSerializedRef.current) {
            if (updateState && isMountedRef.current) {
                setIsDirty(false);
            }

            return false;
        }

        if (updateState && isMountedRef.current) {
            setIsSavingLocal(true);
        }

        const payload = createProjectNotesPayload(document);
        const updatedProject = updateProject(projectId, { notes: payload }, {
            origin: PROJECT_NOTES_LOCAL_SAVE_ORIGIN,
        });

        if (!updatedProject) {
            if (updateState && isMountedRef.current) {
                setIsSavingLocal(false);
            }

            return false;
        }

        latestDocumentRef.current = cloneProjectNotesDocument(payload.content);
        lastCommittedSerializedRef.current = JSON.stringify(payload.content);

        if (isMountedRef.current) {
            setLastLocalSavedAt(payload.updatedAt);

            if (updateState) {
                setIsDirty(false);
                setIsSavingLocal(false);
            }
        }

        return true;
    }, [projectId, updateProject]);

    const clearScheduledCommit = useCallback(() => {
        if (!scheduledCommitRef.current) {
            return;
        }

        clearTimeout(scheduledCommitRef.current);
        scheduledCommitRef.current = null;
    }, []);

    const flushPendingNotes = useCallback((options: CommitOptions = {}) => {
        clearScheduledCommit();

        // Do not overwrite incoming remote notes on blur/visibilitychange while
        // the user is deciding whether to load synced notes; explicit force saves proceed.
        if (pendingRemoteDocumentRef.current && !options.force) {
            return false;
        }

        return commitNotes(options);
    }, [clearScheduledCommit, commitNotes]);

    useEffect(() => {
        flushPendingNotesRef.current = flushPendingNotes;
    }, [flushPendingNotes]);

    const scheduleLocalCommit = useCallback(() => {
        clearScheduledCommit();

        scheduledCommitRef.current = setTimeout(() => {
            scheduledCommitRef.current = null;
            commitNotes();
        }, PROJECT_NOTES_LOCAL_COMMIT_DEBOUNCE_MS);
    }, [clearScheduledCommit, commitNotes]);

    const applyRemoteNotes = useCallback((remoteDoc: TipTapJsonNode) => {
        clearScheduledCommit();
        const cloned = cloneProjectNotesDocument(remoteDoc);
        latestDocumentRef.current = cloned;
        lastCommittedSerializedRef.current = JSON.stringify(cloned);
        pendingRemoteDocumentRef.current = null;
        remoteUpdateVersionRef.current += 1;

        if (isMountedRef.current) {
            setIsDirty(false);
            setIsSavingLocal(false);
            setRemoteUpdatePending(false);
            setRemoteDocumentUpdate({
                document: cloned,
                version: remoteUpdateVersionRef.current,
            });
        }
    }, [clearScheduledCommit]);

    const acceptRemoteNotes = useCallback(() => {
        if (!pendingRemoteDocumentRef.current) {
            return false;
        }

        applyRemoteNotes(pendingRemoteDocumentRef.current);
        return true;
    }, [applyRemoteNotes]);

    // Observe incoming remote/external note updates while the editor stays mounted.
    useEffect(() => {
        if (!initialNotes?.content) {
            return;
        }

        const incomingDoc = cloneProjectNotesDocument(initialNotes.content);
        const incomingSerialized = JSON.stringify(incomingDoc);

        if (incomingSerialized === lastCommittedSerializedRef.current) {
            pendingRemoteDocumentRef.current = null;
            setRemoteUpdatePending(false);
            return;
        }

        const hasUnsavedLocalDiff = scheduledCommitRef.current !== null
            || JSON.stringify(latestDocumentRef.current) !== lastCommittedSerializedRef.current;

        if (hasUnsavedLocalDiff) {
            // Pause any pending debounce commit so remote notes are not
            // overwritten before the user can click "Load synced notes".
            clearScheduledCommit();
            pendingRemoteDocumentRef.current = incomingDoc;
            setRemoteUpdatePending(true);
            return;
        }

        applyRemoteNotes(incomingDoc);
    }, [applyRemoteNotes, clearScheduledCommit, initialNotes?.content, initialNotes?.updatedAt]);

    const updateDraft = useCallback((document: TipTapJsonNode) => {
        latestDocumentRef.current = document;

        if (pendingRemoteDocumentRef.current) {
            pendingRemoteDocumentRef.current = null;
            if (isMountedRef.current) {
                setRemoteUpdatePending(false);
            }
        }

        if (isMountedRef.current) {
            setIsDirty(true);
        }

        scheduleLocalCommit();
    }, [scheduleLocalCommit]);

    const saveNotesToCloud = useCallback(async () => {
        flushPendingNotes({ force: true });

        if (!cloudConnected) {
            return false;
        }

        await syncCloud({ allowPull: false });
        return true;
    }, [cloudConnected, flushPendingNotes, syncCloud]);

    useEffect(() => {
        const handleVisibilityChange = () => {
            if (document.visibilityState !== 'hidden') {
                return;
            }

            flushPendingNotes({ updateState: false });
        };

        const handlePageHide = () => {
            flushPendingNotes({ updateState: false });
        };

        document.addEventListener('visibilitychange', handleVisibilityChange);
        window.addEventListener('pagehide', handlePageHide);

        return () => {
            document.removeEventListener('visibilitychange', handleVisibilityChange);
            window.removeEventListener('pagehide', handlePageHide);
        };
    }, [flushPendingNotes]);

    useEffect(() => {
        return () => {
            isMountedRef.current = false;
            flushPendingNotesRef.current({ updateState: false });
        };
    }, []);

    return {
        initialDocument: initialDocumentRef.current,
        isDirty,
        isSavingLocal,
        // Retain the public hook names while using the active provider.
        isDriveConnected: cloudConnected,
        isDriveSyncing: isSyncing || manualSyncInProgress,
        manualSyncInProgress,
        pendingSyncChanges,
        lastLocalSavedAt,
        lastSyncedAt,
        remoteDocumentUpdate,
        remoteUpdatePending,
        acceptRemoteNotes,
        updateDraft,
        flushPendingNotes,
        saveNotesToCloud,
    };
}
