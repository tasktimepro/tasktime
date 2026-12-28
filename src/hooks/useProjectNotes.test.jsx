// @ts-nocheck
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useProjectNotes } from './useProjectNotes';
import { useProjects } from './useProjects';
import { useYjs } from '@/contexts/YjsContext';
import { PROJECT_NOTES_LOCAL_SAVE_ORIGIN } from '@/constants/syncOrigins';

vi.mock('./useProjects', () => ({ useProjects: vi.fn() }));
vi.mock('@/contexts/YjsContext', () => ({ useYjs: vi.fn() }));

const mockUseProjects = useProjects;
const mockUseYjs = useYjs;

const createDocument = (text) => ({
    type: 'doc',
    content: [
        {
            type: 'paragraph',
            content: [{ type: 'text', text }],
        },
    ],
});

describe('useProjectNotes', () => {
    beforeEach(() => {
        vi.clearAllMocks();

        mockUseProjects.mockReturnValue({
            updateProject: vi.fn(() => ({ id: 'project-1' })),
        });

        mockUseYjs.mockReturnValue({
            isDriveConnected: true,
            isSyncing: false,
            manualSyncInProgress: false,
            pendingSyncChanges: false,
            lastSyncedAt: 1_700_000_000_000,
            forceSyncDrive: vi.fn().mockResolvedValue(undefined),
        });
    });

    it('exposes the shared Drive sync state for the notes cloud action', () => {
        mockUseYjs.mockReturnValue({
            isDriveConnected: true,
            isSyncing: true,
            manualSyncInProgress: false,
            pendingSyncChanges: true,
            lastSyncedAt: 1_700_000_000_000,
            forceSyncDrive: vi.fn().mockResolvedValue(undefined),
        });

        const { result } = renderHook(() => useProjectNotes('project-1', null));

        expect(result.current.isDriveSyncing).toBe(true);
    });

    it('keeps the notes cloud action busy while a manual sync is starting', () => {
        mockUseYjs.mockReturnValue({
            isDriveConnected: true,
            isSyncing: false,
            manualSyncInProgress: true,
            pendingSyncChanges: true,
            lastSyncedAt: 1_700_000_000_000,
            forceSyncDrive: vi.fn().mockResolvedValue(undefined),
        });

        const { result } = renderHook(() => useProjectNotes('project-1', null));

        expect(result.current.isDriveSyncing).toBe(true);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('saves project note edits on the next task without waiting for blur', () => {
        vi.useFakeTimers();

        const updateProject = vi.fn(() => ({ id: 'project-1' }));
        mockUseProjects.mockReturnValue({ updateProject });

        const { result } = renderHook(() => useProjectNotes('project-1', null));

        act(() => {
            result.current.updateDraft(createDocument('Project kickoff notes'));
        });

        expect(updateProject).not.toHaveBeenCalled();

        act(() => {
            vi.runOnlyPendingTimers();
        });

        expect(updateProject).toHaveBeenCalledWith('project-1', expect.objectContaining({
            notes: expect.objectContaining({
                type: 'tiptap-json',
                plainTextPreview: 'Project kickoff notes',
            }),
        }), { origin: PROJECT_NOTES_LOCAL_SAVE_ORIGIN });
        expect(result.current.isDirty).toBe(false);
        expect(result.current.lastLocalSavedAt).not.toBeNull();

    });

    it('flushes notes before forcing a push-only cloud save', async () => {
        const updateProject = vi.fn(() => ({ id: 'project-1' }));
        const forceSyncDrive = vi.fn().mockResolvedValue(undefined);

        mockUseProjects.mockReturnValue({ updateProject });
        mockUseYjs.mockReturnValue({
            isDriveConnected: true,
            manualSyncInProgress: false,
            pendingSyncChanges: false,
            lastSyncedAt: null,
            forceSyncDrive,
        });

        const { result } = renderHook(() => useProjectNotes('project-1', null));

        act(() => {
            result.current.updateDraft(createDocument('Send summary to client'));
        });

        await act(async () => {
            await result.current.saveNotesToCloud();
        });

        expect(updateProject).toHaveBeenCalledTimes(1);
        expect(forceSyncDrive).toHaveBeenCalledWith({ allowPull: false });
    });

    it('flushes pending note edits on pagehide', () => {
        const updateProject = vi.fn(() => ({ id: 'project-1' }));
        mockUseProjects.mockReturnValue({ updateProject });

        const { result } = renderHook(() => useProjectNotes('project-1', null));

        act(() => {
            result.current.updateDraft(createDocument('Pagehide flush'));
        });

        act(() => {
            window.dispatchEvent(new Event('pagehide'));
        });

        expect(updateProject).toHaveBeenCalledWith('project-1', expect.objectContaining({
            notes: expect.objectContaining({
                plainTextPreview: 'Pagehide flush',
            }),
        }), { origin: PROJECT_NOTES_LOCAL_SAVE_ORIGIN });
    });

    it('uses the active cloud provider when Dropbox owns storage', async () => {
        const updateProject = vi.fn(() => ({ id: 'project-1' }));
        const forceSyncCloud = vi.fn().mockResolvedValue(undefined);
        const forceSyncDrive = vi.fn().mockResolvedValue(undefined);

        mockUseProjects.mockReturnValue({ updateProject });
        mockUseYjs.mockReturnValue({
            isDriveConnected: false,
            isCloudConnected: true,
            isSyncing: false,
            manualSyncInProgress: false,
            pendingSyncChanges: false,
            lastSyncedAt: null,
            forceSyncCloud,
            forceSyncDrive,
        });

        const { result } = renderHook(() => useProjectNotes('project-1', null));

        act(() => {
            result.current.updateDraft(createDocument('Dropbox note'));
        });
        await act(async () => result.current.saveNotesToCloud());

        expect(result.current.isDriveConnected).toBe(true);
        expect(forceSyncCloud).toHaveBeenCalledWith({ allowPull: false });
        expect(forceSyncDrive).not.toHaveBeenCalled();
    });

    it('reuses the pending commit timer and saves only the latest draft', () => {
        vi.useFakeTimers();

        const updateProject = vi.fn(() => ({ id: 'project-1' }));
        mockUseProjects.mockReturnValue({ updateProject });

        const { result } = renderHook(() => useProjectNotes('project-1', null));

        act(() => {
            result.current.updateDraft(createDocument('First draft'));
            result.current.updateDraft(createDocument('Latest draft'));
        });

        act(() => {
            vi.runOnlyPendingTimers();
        });

        expect(updateProject).toHaveBeenCalledTimes(1);
        expect(updateProject).toHaveBeenCalledWith('project-1', expect.objectContaining({
            notes: expect.objectContaining({
                plainTextPreview: 'Latest draft',
            }),
        }), { origin: PROJECT_NOTES_LOCAL_SAVE_ORIGIN });
    });

    it('skips forceSyncDrive when the cloud is disconnected', async () => {
        const updateProject = vi.fn(() => ({ id: 'project-1' }));
        const forceSyncDrive = vi.fn().mockResolvedValue(undefined);

        mockUseProjects.mockReturnValue({ updateProject });
        mockUseYjs.mockReturnValue({
            isDriveConnected: false,
            manualSyncInProgress: false,
            pendingSyncChanges: false,
            lastSyncedAt: null,
            forceSyncDrive,
        });

        const { result } = renderHook(() => useProjectNotes('project-1', null));

        act(() => {
            result.current.updateDraft(createDocument('Offline draft'));
        });

        let savedToCloud;

        await act(async () => {
            savedToCloud = await result.current.saveNotesToCloud();
        });

        expect(savedToCloud).toBe(false);
        expect(updateProject).toHaveBeenCalledTimes(1);
        expect(forceSyncDrive).not.toHaveBeenCalled();
    });

    it('ignores visibilitychange while visible and flushes pending notes on unmount', () => {
        const updateProject = vi.fn(() => ({ id: 'project-1' }));
        const originalVisibilityState = document.visibilityState;

        mockUseProjects.mockReturnValue({ updateProject });

        const { result, unmount } = renderHook(() => useProjectNotes('project-1', null));

        act(() => {
            result.current.updateDraft(createDocument('Unmount flush'));
        });

        Object.defineProperty(document, 'visibilityState', {
            configurable: true,
            value: 'visible',
        });

        act(() => {
            document.dispatchEvent(new Event('visibilitychange'));
        });

        expect(updateProject).not.toHaveBeenCalled();

        unmount();

        expect(updateProject).toHaveBeenCalledWith('project-1', expect.objectContaining({
            notes: expect.objectContaining({
                plainTextPreview: 'Unmount flush',
            }),
        }), { origin: PROJECT_NOTES_LOCAL_SAVE_ORIGIN });

        Object.defineProperty(document, 'visibilityState', {
            configurable: true,
            value: originalVisibilityState,
        });
    });

    it('returns false when flushing unchanged notes or when a project update fails', () => {
        const updateProject = vi.fn(() => null);
        mockUseProjects.mockReturnValue({ updateProject });

        const { result } = renderHook(() => useProjectNotes('project-1', null));

        let unchangedResult;

        act(() => {
            unchangedResult = result.current.flushPendingNotes();
        });

        expect(unchangedResult).toBe(false);

        act(() => {
            result.current.updateDraft(createDocument('Failed save'));
        });

        let failedSaveResult;

        act(() => {
            failedSaveResult = result.current.flushPendingNotes();
        });

        expect(failedSaveResult).toBe(false);
        expect(result.current.isSavingLocal).toBe(false);
        expect(updateProject).toHaveBeenCalledTimes(1);
    });

    it('debounces rapid keystrokes before committing locally and applies incoming remote updates safely', () => {
        vi.useFakeTimers();

        const updateProject = vi.fn(() => ({ id: 'project-1' }));
        mockUseProjects.mockReturnValue({ updateProject });

        const { result, rerender } = renderHook(
            ({ notes }) => useProjectNotes('project-1', notes),
            { initialProps: { notes: { type: 'tiptap-json', content: createDocument('Initial'), updatedAt: 100 } } },
        );

        act(() => {
            result.current.updateDraft(createDocument('Typing 1'));
        });
        act(() => {
            vi.advanceTimersByTime(150);
            result.current.updateDraft(createDocument('Typing 2'));
        });
        act(() => {
            vi.advanceTimersByTime(200);
        });
        expect(updateProject).not.toHaveBeenCalled();

        act(() => {
            vi.advanceTimersByTime(200);
        });
        expect(updateProject).toHaveBeenCalledTimes(1);
        expect(updateProject).toHaveBeenCalledWith('project-1', expect.objectContaining({
            notes: expect.objectContaining({ plainTextPreview: 'Typing 2' }),
        }), { origin: PROJECT_NOTES_LOCAL_SAVE_ORIGIN });

        // Clean editor receives a remote update -> propagates immediately without conflict
        rerender({
            notes: { type: 'tiptap-json', content: createDocument('From other device'), updatedAt: 200 },
        });
        expect(result.current.remoteUpdatePending).toBe(false);
        expect(result.current.remoteDocumentUpdate?.document).toEqual(createDocument('From other device'));

        // Unsaved local edit + incoming remote update -> cancels debounce and pauses blur flush
        act(() => {
            result.current.updateDraft(createDocument('Unsaved local edit'));
        });
        rerender({
            notes: { type: 'tiptap-json', content: createDocument('Newer remote edit'), updatedAt: 300 },
        });
        expect(result.current.remoteUpdatePending).toBe(true);

        // Advancing past debounce and firing non-forced blur flush must NOT overwrite remote notes
        act(() => {
            vi.advanceTimersByTime(1000);
            result.current.flushPendingNotes();
        });
        expect(updateProject).toHaveBeenCalledTimes(1);
        expect(result.current.remoteUpdatePending).toBe(true);

        act(() => {
            result.current.acceptRemoteNotes();
        });
        expect(result.current.remoteUpdatePending).toBe(false);
        expect(result.current.remoteDocumentUpdate?.document).toEqual(createDocument('Newer remote edit'));
        expect(result.current.isDirty).toBe(false);
    });
});
