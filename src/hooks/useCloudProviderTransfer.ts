import { useCallback, useEffect, useState } from 'react';

import { useYjs } from '@/contexts/YjsContext';
import { useCloudStorageLifecycle } from '@/hooks/useCloudStorageLifecycle';
import { useDropboxAuth } from '@/hooks/useDropboxAuth';
import { useGoogleAuth } from '@/hooks/useGoogleAuth';
import { SYNC_WORKER_CONFIG } from '@/config/google';
import {
    CloudManifestManager,
    CloudProviderTransferCoordinator,
    DropboxFileStore,
    GoogleDriveFileStore,
    type CloudProviderId,
} from '@/stores/yjs';
import {
    dropboxAccessTokenProvider,
} from '@/stores/yjs/providers/DropboxAccessTokenProvider';
import {
    driveAccessTokenProvider,
} from '@/stores/yjs/providers/DriveAccessTokenProvider';
import {
    clearStagedCloudStorageSession,
    getCloudStorageLifecycle,
} from '@/stores/yjs/cloudStorageLifecycle';
import {
    clearCloudTransferJournal,
    readCloudTransferJournal,
    type CloudTransferStage,
} from '@/stores/yjs/cloudTransferJournal';

const POST_SOURCE_MARKED_STAGES: ReadonlySet<CloudTransferStage> = new Set([
    'source-marked',
    'activated',
    'finalizing',
]);

const POST_ACTIVATION_STAGES: ReadonlySet<CloudTransferStage> = new Set([
    'activated',
    'finalizing',
]);

function isPostSourceMarkedStage(stage: CloudTransferStage | null | undefined): boolean {
    return Boolean(stage && POST_SOURCE_MARKED_STAGES.has(stage));
}

function isPostActivationStage(stage: CloudTransferStage | null | undefined): boolean {
    return Boolean(stage && POST_ACTIVATION_STAGES.has(stage));
}

export type CloudProviderTransferStatus =
    | 'idle'
    | 'authorizing'
    | 'transferring'
    | 'complete'
    | 'error';

interface CloudProviderTransferState {
    status: CloudProviderTransferStatus;
    stage: CloudTransferStage | null;
    targetProvider: CloudProviderId | null;
    error: string | null;
    canResume: boolean;
    canCancel: boolean;
}

const INITIAL_STATE: CloudProviderTransferState = {
    status: 'idle',
    stage: null,
    targetProvider: null,
    error: null,
    canResume: false,
    canCancel: false,
};

const UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const MAX_HOSTED_IDENTITY_TRANSFER_RESPONSE_BYTES = 4 * 1024;
const HOSTED_IDENTITY_TRANSFER_TIMEOUT_MS = 15_000;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function readBoundedJson(response: Response): Promise<unknown> {
    const declared = response.headers.get('Content-Length');
    if (declared && (!/^\d+$/.test(declared)
        || Number(declared) > MAX_HOSTED_IDENTITY_TRANSFER_RESPONSE_BYTES)) {
        void response.body?.cancel().catch(() => undefined);
        throw new Error('Hosted-service transfer returned an oversized response.');
    }
    if (!response.body) throw new Error('Hosted-service transfer returned an empty response.');
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;

    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            length += value.byteLength;
            if (length > MAX_HOSTED_IDENTITY_TRANSFER_RESPONSE_BYTES) {
                void reader.cancel().catch(() => undefined);
                throw new Error('Hosted-service transfer returned an oversized response.');
            }
            chunks.push(value);
        }
    } finally {
        reader.releaseLock();
    }

    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}

function providerLabel(provider: CloudProviderId): string {
    return provider === 'dropbox' ? 'Dropbox' : 'Google Drive';
}

function transferErrorMessage(error: unknown): string {
    if (error instanceof Error && error.message.trim()) return error.message;
    return 'The provider transfer stopped safely. Your source provider remains unchanged.';
}

async function linkHostedServiceIdentity(
    sourceSessionId: string,
    targetSessionId: string,
    operationId: string,
): Promise<void> {
    if (!SYNC_WORKER_CONFIG.isEnabled) {
        throw new Error(
            'Hosted-service transfer is unavailable. Your source provider remains active.',
        );
    }
    if (!UUID_V4_PATTERN.test(operationId)) {
        throw new Error(
            'The saved provider transfer identity is invalid. Your source provider remains active.',
        );
    }

    const controller = new AbortController();
    const timeout = window.setTimeout(
        () => controller.abort(),
        HOSTED_IDENTITY_TRANSFER_TIMEOUT_MS,
    );
    try {
        let response: Response;
        try {
            response = await fetch(SYNC_WORKER_CONFIG.endpoints.hostedIdentityTransfer, {
                method: 'POST',
                headers: {
                    Accept: 'application/json',
                    'X-Session-Id': sourceSessionId,
                    'X-Target-Session-Id': targetSessionId,
                    'X-TaskTime-Transfer-Id': operationId,
                },
                cache: 'no-store',
                credentials: 'omit',
                referrerPolicy: 'no-referrer',
                signal: controller.signal,
            });
        } catch {
            throw new Error(
                'Hosted-service transfer could not be reached. Your source provider remains active.',
            );
        }

        if (!response.ok) {
            void response.body?.cancel().catch(() => undefined);
            throw new Error(
                'Hosted-service transfer could not be completed. Your source provider remains active.',
            );
        }

        let confirmation: unknown;
        try {
            confirmation = await readBoundedJson(response);
        } catch {
            throw new Error(
                'Hosted-service transfer could not be confirmed. Your source provider remains active.',
            );
        }
        if (!isRecord(confirmation)
            || confirmation.success !== true
            || confirmation.version !== 1
            || confirmation.transferred !== true
            || confirmation.transferOperationId !== operationId) {
            throw new Error(
                'Hosted-service transfer could not be confirmed. Your source provider remains active.',
            );
        }
    } finally {
        window.clearTimeout(timeout);
    }
}

export function useCloudProviderTransfer() {
    const { store, activeStorageProvider, isCloudConnected } = useYjs();
    const googleAuth = useGoogleAuth();
    const {
        signIn: signInDropbox,
        disconnect: disconnectDropbox,
        assertTransferEnabled: assertDropboxTransferEnabled,
    } = useDropboxAuth();
    const lifecycle = useCloudStorageLifecycle();
    const [state, setState] = useState<CloudProviderTransferState>(INITIAL_STATE);

    const refreshRecoveryState = useCallback(async () => {
        const [journal, currentLifecycle] = await Promise.all([
            readCloudTransferJournal(),
            getCloudStorageLifecycle(),
        ]);
        const stagedTarget = currentLifecycle.stagedTarget;
        const canResume = Boolean(journal || stagedTarget);
        const canCancel = canResume && !isPostSourceMarkedStage(journal?.stage);
        setState(current => ({
            ...current,
            stage: journal?.stage ?? (current.status === 'complete' ? current.stage : null),
            targetProvider: journal?.targetProvider ?? stagedTarget?.provider ?? (
                current.status === 'complete' ? current.targetProvider : null
            ),
            canResume,
            canCancel,
        }));
        return journal;
    }, []);

    useEffect(() => {
        void refreshRecoveryState().catch(() => {
            setState(current => ({
                ...current,
                status: 'error',
                error: 'The saved provider transfer state could not be read. Cloud sync remains unchanged.',
            }));
        });
    }, [refreshRecoveryState]);

    const createProviderManifest = useCallback(async (
        provider: CloudProviderId,
        providerSessionId: string,
        roleLabel: 'source' | 'target',
    ): Promise<CloudManifestManager> => {
        if (provider === 'dropbox') {
            dropboxAccessTokenProvider.setSession(providerSessionId);
            return new CloudManifestManager({
                fileStore: new DropboxFileStore({
                    tokenProvider: dropboxAccessTokenProvider,
                }),
            });
        }

        const googleSession = await googleAuth.getValidatedDriveStorageSession();
        if (googleSession.sessionId !== providerSessionId) {
            throw new Error(
                roleLabel === 'target'
                    ? 'The staged Google Drive account changed. Restart the transfer.'
                    : 'Reconnect Google Drive before continuing the transfer.',
            );
        }
        return new CloudManifestManager({
            fileStore: new GoogleDriveFileStore({
                transport: 'direct',
                sessionId: providerSessionId,
                tokenProvider: driveAccessTokenProvider,
            }),
        });
    }, [googleAuth]);

    const runStagedTransfer = useCallback(async (ownerId: string): Promise<void> => {
        const [journal, currentLifecycle] = await Promise.all([
            readCloudTransferJournal(),
            getCloudStorageLifecycle(),
        ]);
        const isMatchingJournal = journal?.ownerId === ownerId;
        const alreadyActivatedAtSourceMarked = Boolean(
            isMatchingJournal
            && journal.stage === 'source-marked'
            && !currentLifecycle.stagedTarget
            && currentLifecycle.active?.provider === journal.targetProvider
            && currentLifecycle.active?.generation === journal.targetGeneration,
        );
        const postActivation = (isMatchingJournal && isPostActivationStage(journal.stage))
            || alreadyActivatedAtSourceMarked;
        const postSourceMarked = isMatchingJournal && isPostSourceMarkedStage(journal.stage);

        let sourceProvider: CloudProviderId;
        let targetProvider: CloudProviderId;
        let targetSessionId: string;
        let sourceManifest: CloudManifestManager;

        const createPlaceholderSourceManifest = (provider: CloudProviderId) => new CloudManifestManager({
            fileStore: provider === 'dropbox'
                ? new DropboxFileStore({ tokenProvider: dropboxAccessTokenProvider })
                : new GoogleDriveFileStore({
                    transport: 'direct',
                    sessionId: null,
                    tokenProvider: driveAccessTokenProvider,
                }),
        });

        if (postActivation) {
            // After lifecycle.activate(), stagedTarget is null and lifecycle.active
            // is already the target provider. Resume finishes active-marker write,
            // source cleanup, target connect/sync, and journal cleanup.
            const activeTarget = currentLifecycle.active;
            if (!activeTarget
                || activeTarget.provider !== journal.targetProvider
                || activeTarget.generation !== journal.targetGeneration) {
                throw new Error('The staged provider transfer changed. Start again from Cloud Sync settings.');
            }
            sourceProvider = journal.sourceProvider;
            targetProvider = journal.targetProvider;
            targetSessionId = activeTarget.sessionId;
            // Coordinator never accesses sourceManifest after activation; build a
            // minimal provider-tagged manifest to satisfy coordinator identity checks.
            sourceManifest = createPlaceholderSourceManifest(journal.sourceProvider);
        } else {
            const source = currentLifecycle.active;
            const target = currentLifecycle.stagedTarget;
            if (!source || !target || target.ownerId !== ownerId) {
                throw new Error('The staged provider transfer changed. Start again from Cloud Sync settings.');
            }
            sourceProvider = source.provider;
            targetProvider = target.provider;
            targetSessionId = target.sessionId;

            if (postSourceMarked) {
                // Source is already marked moved and finishAfterSourceMarker never
                // contacts sourceManifest; only validate target Dropbox readiness.
                if (target.provider === 'dropbox') {
                    await assertDropboxTransferEnabled(target.sessionId);
                }
                sourceManifest = createPlaceholderSourceManifest(source.provider);
            } else {
                const dropboxSessionId = source.provider === 'dropbox'
                    ? source.sessionId
                    : target.sessionId;
                await assertDropboxTransferEnabled(dropboxSessionId);

                const isSourceConnected = store.isCloudConnected()
                    && store.getActiveCloudProviderId() === source.provider
                    && store.getActiveCloudStorageScope().generation === source.generation;

                if (isSourceConnected) {
                    const activeManifest = store.getActiveCloudManifest();
                    if (!activeManifest) {
                        throw new Error(`Reconnect ${providerLabel(source.provider)} before continuing the transfer.`);
                    }
                    sourceManifest = activeManifest;
                } else if (isMatchingJournal) {
                    // After writing the moved marker on source (before setStage('source-marked')),
                    // source is intentionally fenced and cannot connect through YjsContext.
                    sourceManifest = await createProviderManifest(source.provider, source.sessionId, 'source');
                    const marker = await sourceManifest.readCloudBindingMarker().catch(() => null);
                    if (marker?.state !== 'moved') {
                        throw new Error(`Reconnect ${providerLabel(source.provider)} before continuing the transfer.`);
                    }
                } else {
                    throw new Error(`Reconnect ${providerLabel(source.provider)} before continuing the transfer.`);
                }
            }
        }

        const targetManifest = await createProviderManifest(
            targetProvider,
            targetSessionId,
            'target',
        );
        const coordinator = new CloudProviderTransferCoordinator(store);
        setState(current => ({
            ...current,
            status: 'transferring',
            targetProvider,
            error: null,
            canResume: true,
            canCancel: !postSourceMarked,
        }));
        await coordinator.run({
            ownerId,
            sourceManifest,
            targetManifest,
            linkHostedServiceIdentity: async ({
                source: sourceRef,
                target: targetRef,
                operationId,
            }) => {
                await linkHostedServiceIdentity(
                    sourceRef.sessionId,
                    targetRef.sessionId,
                    operationId,
                );
            },
            clearSourceSession: async () => {
                if (sourceProvider === 'dropbox') {
                    await disconnectDropbox();
                } else {
                    await googleAuth.signOut();
                }
            },
            onStage: stage => setState(current => ({
                ...current,
                stage,
                canCancel: !isPostSourceMarkedStage(stage),
            })),
        });
        await lifecycle.refresh();
        setState({
            status: 'complete',
            stage: 'finalizing',
            targetProvider,
            error: null,
            canResume: false,
            canCancel: false,
        });
    }, [assertDropboxTransferEnabled, createProviderManifest, disconnectDropbox, googleAuth, lifecycle, store]);

    const startTransfer = useCallback(async (targetProvider: CloudProviderId): Promise<void> => {
        if (!activeStorageProvider || !isCloudConnected) {
            throw new Error('Connect and finish syncing the current provider before transferring.');
        }
        if (targetProvider === activeStorageProvider) {
            throw new Error(`${providerLabel(targetProvider)} is already the active provider.`);
        }
        if (await readCloudTransferJournal()) {
            throw new Error('Resume the saved provider transfer before starting another one.');
        }
        const currentLifecycle = await getCloudStorageLifecycle();
        if (currentLifecycle.stagedTarget) {
            throw new Error('Resume the staged provider transfer before starting another one.');
        }

        const ownerId = crypto.randomUUID();
        setState({
            status: 'authorizing',
            stage: null,
            targetProvider,
            error: null,
            canResume: false,
            canCancel: false,
        });
        try {
            if (targetProvider === 'dropbox') {
                await signInDropbox({ transferOwnerId: ownerId });
            } else {
                if (!googleAuth.isSignedIn) await googleAuth.signIn();
                const googleSession = await googleAuth.getValidatedDriveStorageSession();
                await lifecycle.stage('google-drive', googleSession.sessionId, ownerId);
            }
            await runStagedTransfer(ownerId);
        } catch (error) {
            const [journal, currentLifecycle] = await Promise.all([
                readCloudTransferJournal().catch(() => null),
                getCloudStorageLifecycle().catch(() => null),
            ]);
            const canResume = Boolean(journal || currentLifecycle?.stagedTarget);
            setState({
                status: 'error',
                stage: journal?.stage ?? null,
                targetProvider,
                error: transferErrorMessage(error),
                canResume,
                canCancel: canResume && !isPostSourceMarkedStage(journal?.stage),
            });
            throw error;
        }
    }, [
        activeStorageProvider,
        googleAuth,
        isCloudConnected,
        lifecycle,
        runStagedTransfer,
        signInDropbox,
    ]);

    const resumeTransfer = useCallback(async (): Promise<void> => {
        const [journal, currentLifecycle] = await Promise.all([
            readCloudTransferJournal(),
            getCloudStorageLifecycle(),
        ]);
        const stagedTarget = currentLifecycle.stagedTarget;
        if (!journal && !stagedTarget) {
            setState(INITIAL_STATE);
            throw new Error('There is no saved provider transfer to resume.');
        }
        const ownerId = journal?.ownerId ?? stagedTarget?.ownerId;
        if (!ownerId) {
            setState(INITIAL_STATE);
            throw new Error('There is no saved provider transfer to resume.');
        }
        try {
            await runStagedTransfer(ownerId);
        } catch (error) {
            const latestJournal = await readCloudTransferJournal().catch(() => journal);
            setState(current => ({
                ...current,
                status: 'error',
                stage: latestJournal?.stage ?? null,
                targetProvider: latestJournal?.targetProvider ?? stagedTarget?.provider ?? null,
                error: transferErrorMessage(error),
                canResume: true,
                canCancel: !isPostSourceMarkedStage(latestJournal?.stage),
            }));
            throw error;
        }
    }, [runStagedTransfer]);

    const cancelTransfer = useCallback(async (): Promise<void> => {
        const [journal, currentLifecycle] = await Promise.all([
            readCloudTransferJournal(),
            getCloudStorageLifecycle(),
        ]);
        if (isPostSourceMarkedStage(journal?.stage)) {
            throw new Error('The transfer already switched providers and cannot be canceled. Resume it to finish.');
        }
        const stagedTarget = currentLifecycle.stagedTarget;
        const ownerId = journal?.ownerId ?? stagedTarget?.ownerId;
        if (!journal && !stagedTarget) {
            setState(INITIAL_STATE);
            return;
        }

        if (journal) {
            const activeManifest = store.getActiveCloudManifest();
            const mustVerifySourceNotMoved = journal.stage === 'target-verified';
            if (activeManifest && activeManifest.getProviderId() === journal.sourceProvider) {
                let marker;
                try {
                    marker = await activeManifest.readCloudBindingMarker();
                } catch {
                    if (mustVerifySourceNotMoved) {
                        throw new Error(`Could not verify ${providerLabel(journal.sourceProvider)} transfer status. Reconnect or resume the transfer instead.`);
                    }
                    marker = null;
                }
                if (marker?.state === 'moved') {
                    throw new Error('The source provider is already marked moved. Resume the transfer to finish.');
                }
            } else if (mustVerifySourceNotMoved) {
                throw new Error(`Reconnect ${providerLabel(journal.sourceProvider)} to verify the transfer status before canceling, or resume the transfer.`);
            }
            await clearCloudTransferJournal(journal.operationId);
        }

        if (stagedTarget && ownerId) {
            await clearStagedCloudStorageSession(ownerId);
            if (stagedTarget.provider === 'dropbox') {
                await disconnectDropbox().catch(() => undefined);
            } else {
                await googleAuth.signOut().catch(() => undefined);
            }
        }

        await lifecycle.refresh();
        setState(INITIAL_STATE);
    }, [disconnectDropbox, googleAuth, lifecycle, store]);

    return {
        ...state,
        isTransferInProgress: state.status === 'authorizing' || state.status === 'transferring',
        startTransfer,
        resumeTransfer,
        cancelTransfer,
        refreshRecoveryState,
    };
}
