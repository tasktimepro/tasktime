/**
 * YjsCloudSyncProvider - shared Google Drive and Dropbox sync engine
 *
 * Sync contract source of truth: ../../../components/sync/README.md
 *
 * Handles:
 * - Delta-based sync (only changes, not full state)
 * - Multi-document sync (core, entries, archives)
 * - Automatic compaction when deltas accumulate
 * - Offline resilience with pending delta queue
 * - Debounced sync to batch rapid changes
 */

import * as Y from 'yjs';
import { encodeStateAsUpdate, applyUpdate, mergeUpdates } from 'yjs';
import { YjsDocManager } from '../YjsDocManager';
import {
    CloudManifestManager,
    CLOUD_BINDING_FILE_NAME,
    ManifestManager,
    AuthorizationError,
    DriveTransportDisabledError,
    isCloudFileNotFoundError,
    type DocManifest,
    type DriveTokenProvider,
    type DriveTransport,
} from './ManifestManager';
import { CloudFileStoreError, type CloudProviderId } from './CloudFileStore';
import { DriveAccessTokenError } from './DriveAccessTokenProvider';
import { DropboxAccessTokenError } from './DropboxAccessTokenProvider';
import type { CloudSyncMode, DocName, SyncState, SyncPhase } from '../types';
import { validateDocManagerState } from '../validation';
import {
    markPendingChanges,
    markPendingDocsSynced,
    markSyncStarted,
    markSyncCompleted,
    markSyncFailed,
    hasPersistedPendingChanges,
    clearSyncPersistence,
    getSyncPersistenceState,
    getPersistedPendingDocNames,
    shouldSyncOnLoad,
    type SyncPersistenceScope,
} from '@/utils/syncPersistence';
import { captureDebugBundleIncident, captureDebugBundleRecovery } from '@/utils/debugbundle';
import { PROJECT_NOTES_LOCAL_SAVE_ORIGIN } from '@/constants/syncOrigins';

export { AuthorizationError };

const COMPACTION_THRESHOLD = 10; // Compact after 10 deltas
const VISIBLE_SYNC_INTERVAL_MS = 300_000; // Check every 5 minutes while Sync mode is visible
const SYNC_DEBOUNCE_MS = 100; // Small debounce to batch rapid changes
const PROJECT_NOTES_SYNC_DEBOUNCE_MS = 1_500; // Wait for a pause before uploading rich-text edits
const SYNC_RETRY_BASE_DELAY_MS = 250;
const SYNC_RETRY_MAX_DELAY_MS = 5_000;
const SYNC_RETRY_MAX_ATTEMPT = 5;
const PULL_THROTTLE_MS = 30_000; // Skip pull if no local changes and last pull was < 30s ago
const CROSS_TAB_SYNC_RECENCY_MS = 60_000; // Skip periodic sync if another tab synced in last 60s
const SYNC_LOCK_NAME = 'tasktime-drive-sync';
const WIPE_VERIFY_ATTEMPTS = 3;
const CLOUD_INCIDENT_THROTTLE_MS = 15 * 60 * 1000;
const CLOUD_VALIDATION_INCIDENT_THROTTLE_MS = 30 * 60 * 1000;

interface CloudProviderDetails {
    provider: CloudProviderId;
    displayName: string;
    shortName: string;
    logPrefix: string;
    incidentPrefix: string;
    incidentName: string;
}

function getCloudProviderDetails(provider: CloudProviderId): CloudProviderDetails {
    if (provider === 'google-drive') {
        return {
            provider,
            displayName: 'Google Drive',
            shortName: 'Drive',
            logPrefix: 'DriveSync',
            incidentPrefix: 'drive',
            incidentName: 'TaskTimeDriveSyncError',
        };
    }

    return {
        provider,
        displayName: 'Dropbox',
        shortName: 'Dropbox',
        logPrefix: 'CloudSync:dropbox',
        incidentPrefix: 'dropbox',
        incidentName: 'TaskTimeCloudSyncError',
    };
}

function isCloudAuthorizationError(error: unknown): boolean {
    return error instanceof AuthorizationError
        || (error instanceof CloudFileStoreError
            && (error.code === 'unauthenticated' || error.code === 'missing-scope'));
}

function isCloudTransportDisabledError(error: unknown): boolean {
    return error instanceof DriveTransportDisabledError
        || (error instanceof CloudFileStoreError && error.code === 'policy-disabled');
}

function syncFailureCategory(error: unknown): string {
    // These codes are fixed, sanitized adapter outcomes. Never put response
    // bodies, URLs, account identifiers, or raw error messages in the title.
    if (error instanceof CloudFileStoreError) {
        return error.code === 'transient-unavailable' ? 'connectivity' : error.code;
    }
    if (error instanceof DriveAccessTokenError || error instanceof DropboxAccessTokenError) {
        switch (error.code) {
            case 'RATE_LIMITED': return 'rate-limited';
            case 'TOKEN_SERVICE_UNAVAILABLE': return 'token-service-unavailable';
            case 'INVALID_TOKEN_RESPONSE': return 'token-response-invalid';
            case 'STALE_TOKEN_RESPONSE': return 'token-request-superseded';
            default: return 'token-service';
        }
    }
    return 'unexpected';
}

function isKnownSyncDocName(docName: string): docName is DocName {
    return docName === 'core'
        || docName === 'entries-active'
        || docName === 'tasks-archived'
        || docName === 'invoices-archived'
        || docName === 'expenses-archived'
        || /^entries-\d+$/.test(docName);
}

/** The document writer already captured this failure with its operation and stage. */
class ReportedUploadError extends Error {
    constructor(message: string, readonly cause: unknown) {
        super(message);
        this.name = 'ReportedUploadError';
    }
}

class BackupModeRemoteChangedError extends Error {

    constructor(providerShortName: string) {
        super(`Remote ${providerShortName} data changed. Run Sync Now before backup mode can upload local changes.`);
        this.name = 'BackupModeRemoteChangedError';
    }
}

/**
 * Acquire a Web Lock to coordinate sync across browser tabs.
 * - ifAvailable=true: return immediately if lock not available (for periodic/debounced syncs)
 * - ifAvailable=false: wait for lock (for force/manual syncs)
 * Falls back to no-op on browsers without Web Locks API.
 */
export type CloudSyncLockResult<T> =
    | { acquired: true; value: T }
    | { acquired: false };

declare const CLOUD_SYNC_LOCK_PERMIT_BRAND: unique symbol;

/**
 * Capability passed only while this tab owns the cross-tab sync Web Lock.
 * It lets the transfer coordinator call the normal sync implementation without
 * attempting to acquire the same non-reentrant browser lock a second time.
 */
export type CloudSyncLockPermit = {
    readonly [CLOUD_SYNC_LOCK_PERMIT_BRAND]: true;
};

const CLOUD_SYNC_LOCK_PERMIT = Object.freeze({}) as CloudSyncLockPermit;

async function withSyncLock<T>(fn: () => Promise<T>, wait: boolean = false): Promise<CloudSyncLockResult<T>> {
    if (typeof navigator === 'undefined' || !navigator.locks) {
        return { acquired: true, value: await fn() };
    }

    return navigator.locks.request(
        SYNC_LOCK_NAME,
        { ifAvailable: !wait },
        async (lock) => {
            if (!lock) {
                return { acquired: false } as const;
            }

            return { acquired: true, value: await fn() } as const;
        },
    );
}

/** Acquire the established compatibility lock for a multi-step cloud operation. */
export function withCloudSyncExclusiveLock<T>(
    operation: (permit: CloudSyncLockPermit) => Promise<T>,
): Promise<CloudSyncLockResult<T>> {
    return withSyncLock(() => operation(CLOUD_SYNC_LOCK_PERMIT), false);
}

function hasCloudSyncLockPermit(permit: CloudSyncLockPermit | undefined): boolean {
    return permit === CLOUD_SYNC_LOCK_PERMIT;
}

type DocUpdateHandler = (...args: unknown[]) => void;

type ConnectOptions = {
    bootstrapPullIfPristine?: boolean;
};

type SyncOptions = {
    allowPull?: boolean;
    forceFullState?: boolean;
};

export interface DriveConnectionOptions {
    transport: DriveTransport;
    sessionId: string | null;
    /** Provider lifecycle generation; omitted legacy Google sessions remain generation zero. */
    generation?: number;
    tokenProvider?: DriveTokenProvider | null;
    /** Legacy direct-auth compatibility for non-Worker consumers. */
    accessToken?: string | null;
}

export interface CloudSyncConnectionOptions {
    provider: CloudProviderId;
    generation: number;
    manifest: CloudManifestManager;
}

export class CloudProviderMovedError extends Error {
    readonly targetProvider: CloudProviderId;
    readonly generation: number;

    constructor(targetProvider: CloudProviderId, generation: number) {
        super('This workspace moved to another cloud provider. Reconnect it before editing on this device.');
        this.name = 'CloudProviderMovedError';
        this.targetProvider = targetProvider;
        this.generation = generation;
    }
}

export class YjsCloudSyncProvider {

    private docManager: YjsDocManager;
    private manifest: CloudManifestManager;
    private accessToken: string;
    private sessionId: string | null;
    private readonly transport: DriveTransport;
    private readonly persistenceScope: SyncPersistenceScope;
    private readonly providerDetails: CloudProviderDetails;

    private connected: boolean = false;
    private connecting: boolean = false;
    private remoteValidationPending: boolean = false;
    private lastRemoteValidationWarning: string | null = null;
    private syncState: SyncState = 'idle';
    private stateListeners: Set<(state: SyncState) => void> = new Set();
    private syncPhase: SyncPhase = 'idle';
    private phaseListeners: Set<(phase: SyncPhase) => void> = new Set();
    private syncMode: CloudSyncMode = 'sync';
    private pendingChanges: boolean = false;
    private pendingChangeListeners: Set<(hasPending: boolean) => void> = new Set();
    private onSyncCompleteCallback: (() => void | Promise<void>) | null = null;

    private uploadFailures = new Map<string, string>();
    private pendingDeltas: Map<DocName, Uint8Array[]> = new Map();
    private docUpdateHandlers: Map<DocName, DocUpdateHandler> = new Map();
    private syncInterval: ReturnType<typeof setInterval> | null = null;
    private syncDebounceTimer: ReturnType<typeof setTimeout> | null = null;
    private syncRetryTimer: ReturnType<typeof setTimeout> | null = null;
    private syncRetryAttempt: number = 0;
    private isSyncing: boolean = false;
    private syncCompleteCallbackActive: boolean = false;
    private syncWorkTail: Promise<void> = Promise.resolve();
    private callbackDocTail: Promise<void> = Promise.resolve();
    private callbackDocError: unknown = null;
    private forceFullStateDocs: Set<DocName> = new Set();
    private verifyFullStateDocs: Set<DocName> = new Set();
    private lifecycleListenersAttached: boolean = false;
    private initialRemoteReconciliationPending: boolean = false;
    private pageExitFlushInFlight: boolean = false;
    private autoSyncPausedAfterWipe: boolean = false;

    // Track which state versions and deltas we've already applied locally
    private appliedStateVersions: Map<DocName, number> = new Map();
    private appliedDeltaIds: Map<DocName, Set<string>> = new Map();

    // Track last pull time and manifest modifiedTime for throttling
    private lastPullAt: number = 0;
    private lastManifestModifiedTime: string | null = null;

    markDocsForFullStateUpload(docNames: DocName[]): void {
        let added = false;

        for (const docName of docNames) {
            // Keep exact recovery identity durable before connection work starts.
            // This lets the common sync core reload lazy IndexedDB documents
            // instead of repeatedly promoting only the documents that happened
            // to be mounted when the page refreshed.
            markPendingChanges(docName, this.persistenceScope);

            if (!this.forceFullStateDocs.has(docName)) {
                this.forceFullStateDocs.add(docName);
                added = true;
            }
        }

        if (added) {
            this.log('sync: queued full-state upload for reconnect docs', { docs: docNames });
            this.updatePendingState();
        }
    }

    getPendingDocNames(): DocName[] {
        const pendingDocs = new Set<DocName>();

        for (const docName of this.docManager.getLoadedDocs()) {
            if (
                this.forceFullStateDocs.has(docName)
                || this.verifyFullStateDocs.has(docName)
                || (this.pendingDeltas.get(docName)?.length ?? 0) > 0
            ) {
                pendingDocs.add(docName);
            }
        }

        this.getPersistedLocalChangeDocNames(this.docManager.getLoadedDocs())
            .forEach((docName) => pendingDocs.add(docName));

        return Array.from(pendingDocs);
    }

    private markDocsForFullStateVerification(docNames: DocName[]): void {
        const queuedDocNames: DocName[] = [];

        // Persist the forced verification boundary for every document before
        // provider work begins. An existing recovery upload is already the
        // stronger full-state operation, so it must not also occupy the
        // verification queue and cause a second provider write in this pass.
        docNames.forEach((docName) => markPendingChanges(docName, this.persistenceScope));

        for (const docName of docNames) {
            if (this.forceFullStateDocs.has(docName)) {
                continue;
            }

            if (!this.verifyFullStateDocs.has(docName)) {
                this.verifyFullStateDocs.add(docName);
                queuedDocNames.push(docName);
            }
        }

        if (queuedDocNames.length > 0) {
            this.log('sync: queued full-state verification upload', { docs: queuedDocNames });
        }

        this.updatePendingState();
    }

    private isOnline(): boolean {
        if (typeof navigator === 'undefined') {
            return true;
        }

        return navigator.onLine;
    }

    private initializeOfflineConnection(reason: string): void {
        for (const docName of this.docManager.getLoadedDocs()) {
            this.subscribeToDoc(docName);
        }

        // Completing a first connection while offline must not turn every local
        // document into an upload candidate. Backup mode may already have remote
        // state that must be pulled before any genuine local work is uploaded.
        // Keep explicitly queued dirty docs and live deltas intact, and expose a
        // separate pending-reconciliation signal so the online handler runs.
        this.initialRemoteReconciliationPending = true;
        this.connected = true;
        this.updateSyncInterval();
        this.setState('offline');
        this.setPhase('idle');
        this.updatePendingState();
        this.log(`connect: offline (${reason})`);
    }

    private log(message: string, extra?: unknown): void {
        const ts = new Date().toISOString();
        if (extra !== undefined) {
            console.log(`[${this.providerDetails.logPrefix}] ${ts} ${message}`, extra);
        } else {
            console.log(`[${this.providerDetails.logPrefix}] ${ts} ${message}`);
        }
    }

    private captureIncident({
        incidentKey,
        message,
        error,
        context,
        trackRecovery,
        throttleMs = CLOUD_INCIDENT_THROTTLE_MS,
    }: {
        incidentKey: string;
        message: string;
        error?: unknown;
        context?: Record<string, unknown>;
        trackRecovery?: (failureRef: string) => void;
        throttleMs?: number;
    }): void {
        captureDebugBundleIncident({
            incidentKey: `${this.providerDetails.incidentPrefix}.${incidentKey}`,
            name: this.providerDetails.incidentName,
            message,
            error,
            context,
            trackRecovery,
            throttleMs,
        });
    }

    private handleDocumentVisibilityChange = (): void => {
        if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
            return;
        }

        this.flushPendingChangesForPageExit('visibilitychange');
    };

    private handlePageHide = (): void => {
        this.flushPendingChangesForPageExit('pagehide');
    };

    private attachLifecycleListeners(): void {
        if (this.lifecycleListenersAttached || typeof document === 'undefined' || typeof window === 'undefined') {
            return;
        }

        document.addEventListener('visibilitychange', this.handleDocumentVisibilityChange);
        window.addEventListener('pagehide', this.handlePageHide);
        this.lifecycleListenersAttached = true;
    }

    private detachLifecycleListeners(): void {
        if (!this.lifecycleListenersAttached || typeof document === 'undefined' || typeof window === 'undefined') {
            return;
        }

        document.removeEventListener('visibilitychange', this.handleDocumentVisibilityChange);
        window.removeEventListener('pagehide', this.handlePageHide);
        this.lifecycleListenersAttached = false;
    }

    private flushPendingChangesForPageExit(trigger: 'pagehide' | 'visibilitychange'): void {
        if (!this.connected || this.syncMode === 'manual' || this.autoSyncPausedAfterWipe) {
            return;
        }

        // The active pass preserves updates that arrive while it is running and
        // leaves durable interrupted/dirty evidence if the page actually exits.
        // Starting another forced pass here creates a visibility feedback loop.
        if (this.isSyncing || this.pageExitFlushInFlight) {
            this.log('page exit: active sync already owns pending changes', { trigger, mode: this.syncMode });
            return;
        }

        if (!this.hasLocalChangesToPush()) {
            return;
        }

        this.pageExitFlushInFlight = true;
        this.log('page exit: flushing pending local changes', { trigger, mode: this.syncMode });
        this.sync(true, { allowPull: false }).catch((error) => {
            console.error(`[${this.providerDetails.logPrefix}] Page-exit sync failed:`, error);
            this.captureIncident({
                incidentKey: 'page_exit_sync_failed',
                message: `TaskTime Pro could not flush pending ${this.providerDetails.shortName} sync changes during page exit`,
                error,
                context: { trigger, mode: this.syncMode },
                throttleMs: 10 * 60 * 1000,
            });
        }).finally(() => {
            this.pageExitFlushInFlight = false;
        });
    }

    private clearUploadedPendingPrefix(docName: DocName, uploadedBatch: Uint8Array[]): void {
        if (uploadedBatch.length === 0) {
            return;
        }

        const latestPending = this.pendingDeltas.get(docName) ?? [];

        if (uploadedBatch.every((update, index) => latestPending[index] === update)) {
            this.pendingDeltas.set(docName, latestPending.slice(uploadedBatch.length));
        }
    }

    private async downloadFileWithRecovery(fileName: string, fileId: string): Promise<ArrayBuffer | null> {
        try {
            return await this.manifest.downloadFileAsArrayBuffer(fileId);
        } catch (error) {
            if (!isCloudFileNotFoundError(error)) {
                throw error;
            }

            this.log('pull: cached file id missing, refreshing file cache', { fileName, fileId });
            this.manifest.deleteFileId(fileName);
            await this.manifest.refreshFileCache();

            const recoveredFileId = await this.manifest.getFileIdWithFallback(fileName);
            if (!recoveredFileId) {
                this.captureIncident({
                    incidentKey: 'remote_file_missing_after_recovery',
                    message: `TaskTime Pro could not recover a ${this.providerDetails.shortName} sync file after refreshing the file cache`,
                    error,
                    context: { fileName, fileId },
                    throttleMs: 30 * 60 * 1000,
                });
                return null;
            }

            try {
                return await this.manifest.downloadFileAsArrayBuffer(recoveredFileId);
            } catch (retryError) {
                if (isCloudFileNotFoundError(retryError)) {
                    this.captureIncident({
                        incidentKey: 'remote_file_missing_after_recovery',
                        message: `TaskTime Pro could not recover a ${this.providerDetails.shortName} sync file after refreshing the file cache`,
                        error: retryError,
                        context: { fileName, fileId: recoveredFileId, originalFileId: fileId },
                        throttleMs: 30 * 60 * 1000,
                    });
                    return null;
                }

                throw retryError;
            }
        }
    }

    private async uploadFileWithRecovery(fileName: string, blob: Blob): Promise<string | undefined> {
        const existingFileId = this.manifest.getFileId(fileName);

        if (!existingFileId) {
            const fileId = await this.manifest.createFile(fileName, blob);
            this.manifest.setFileId(fileName, fileId);
            return this.manifest.getCachedModifiedTime?.(fileName);
        }

        try {
            return await this.manifest.updateFile(existingFileId, fileName, blob);
        } catch (error) {
            if (!isCloudFileNotFoundError(error)) {
                throw error;
            }

            this.log('push: cached file id missing, refreshing file cache', { fileName, fileId: existingFileId });
            this.manifest.deleteFileId(fileName);
            await this.manifest.refreshFileCache();

            const recoveredFileId = await this.manifest.getFileIdWithFallback(fileName);
            if (recoveredFileId) {
                try {
                    const modifiedTime = await this.manifest.updateFile(recoveredFileId, fileName, blob);
                    this.manifest.setFileId(fileName, recoveredFileId);
                    return modifiedTime;
                } catch (retryError) {
                    if (!isCloudFileNotFoundError(retryError)) {
                        throw retryError;
                    }

                    this.log('push: recovered file id also missing, creating replacement file', { fileName, fileId: recoveredFileId });
                    this.manifest.deleteFileId(fileName);
                }
            }

            const replacementFileId = await this.manifest.createFile(fileName, blob);
            this.manifest.setFileId(fileName, replacementFileId);
            return this.manifest.getCachedModifiedTime?.(fileName);
        }
    }

    private updatePendingState(): void {
        const hasPendingInMemory = this.hasLocalChangesToPush();
        // Pull/consistency retries remain visible without pretending they are
        // unsynced local documents.
        const hasPersisted = shouldSyncOnLoad(this.persistenceScope);
        const hasPending = hasPendingInMemory || hasPersisted;

        if (hasPending === this.pendingChanges) {
            return;
        }

        this.pendingChanges = hasPending;
        for (const callback of this.pendingChangeListeners) {
            callback(hasPending);
        }
    }

    private promotePersistedLocalChangesToFullState(loadedDocs: DocName[]): void {
        const persistedDocNames = this.getPersistedLocalChangeDocNames(loadedDocs);

        if (persistedDocNames.length === 0) {
            return;
        }

        let added = false;

        for (const docName of persistedDocNames) {
            // A live delta queue already contains every update from this
            // in-memory session. Full state is only needed when that queue was
            // lost across reload/reconnect.
            if ((this.pendingDeltas.get(docName)?.length ?? 0) > 0) {
                continue;
            }

            if (!this.forceFullStateDocs.has(docName)) {
                this.forceFullStateDocs.add(docName);
                added = true;
            }
        }

        if (added) {
            this.log('sync: promoting persisted local changes to full-state upload', { docs: persistedDocNames });
        }
    }

    private getPersistedLocalChangeDocNames(loadedDocs: DocName[]): DocName[] {
        if (!hasPersistedPendingChanges(this.persistenceScope)) {
            return [];
        }

        const loadedDocSet = new Set(loadedDocs);
        const persistedDocNames = getPersistedPendingDocNames(this.persistenceScope);
        const loadedPersistedDocNames = persistedDocNames
            .filter((docName): docName is DocName => loadedDocSet.has(docName as DocName));

        if (persistedDocNames.length > 0) {
            // Exact identity may currently point only to lazy, unloaded docs.
            // Keep those names persisted without promoting unrelated loaded docs.
            return Array.from(new Set(loadedPersistedDocNames));
        }

        // Backwards compatibility for the previous boolean-only recovery
        // record. Upgrade it conservatively once, then future writes retain
        // exact document identity.
        return [...loadedDocs];
    }

    /**
     * Rehydrate exact recovery documents that were unloaded by a page refresh.
     * Their IndexedDB state must join the same provider sync before durable
     * pending evidence can be cleared.
     */
    private async loadPersistedPendingDocs(): Promise<DocName[]> {
        const loadedDocNames = new Set(this.docManager.getLoadedDocs());
        const unloadedDocNames = getPersistedPendingDocNames(this.persistenceScope)
            .filter(isKnownSyncDocName)
            .filter((docName) => !loadedDocNames.has(docName));

        for (const docName of unloadedDocNames) {
            await this.docManager.getDoc(docName);
            this.subscribeToDoc(docName);
        }

        if (unloadedDocNames.length > 0) {
            this.log('sync: loaded persisted recovery documents', { docs: unloadedDocNames });
        }

        return this.docManager.getLoadedDocs();
    }

    /**
     * Reject corrupt binary updates before touching the live document. Semantic
     * validation waits for the complete base/delta and cross-document pass.
     */
    applyValidatedRemoteUpdate(docName: DocName, doc: Y.Doc, update: Uint8Array, source: string): boolean {
        const projectedDoc = new Y.Doc();

        try {
            applyUpdate(projectedDoc, encodeStateAsUpdate(doc));
            applyUpdate(projectedDoc, update, 'remote');
        } catch (error) {
            console.warn(`[${this.providerDetails.logPrefix}] Rejected corrupt remote ${source} for ${docName}:`, error);
            return false;
        } finally {
            projectedDoc.destroy();
        }

        // Keep CRDT convergence even when references are temporarily incomplete.
        applyUpdate(doc, update, 'remote');
        this.remoteValidationPending = true;
        return true;
    }

    /** Whether the current manifest's complete remote revision is present locally. */
    isRemoteDocumentReady(docName: DocName): boolean {
        const hasGetManifest = typeof this.manifest.getManifest === 'function';
        const manifest = hasGetManifest ? this.manifest.getManifest() : undefined;
        if (this.connected && hasGetManifest && !manifest) return false;
        const remote = manifest?.documents[docName];
        if (!remote) return true;
        if (!this.docManager.getDocSync(docName)) return false;
        if ((this.appliedStateVersions.get(docName) ?? 0) < remote.stateVersion) return false;
        const applied = this.appliedDeltaIds.get(docName);
        return remote.deltas.every(delta => applied?.has(delta.id));
    }

    /** Whether a loaded document is already subscribed to local change tracking. */
    isSubscribedToDoc(docName: DocName): boolean {
        return this.docUpdateHandlers.has(docName);
    }

    /** Read-only safety check; never changes manual/backup pull behavior. */
    isWorkspaceHistoryReady(): boolean {
        const manifest = this.manifest.getManifest();
        return Boolean(manifest) && Object.keys(manifest!.documents)
            .every(name => this.isRemoteDocumentReady(name as DocName));
    }

    /** Diagnose settled data without mistaking unloaded dependencies for deleted records. */
    private validateSettledRemoteState(): void {
        if (!this.remoteValidationPending && !this.lastRemoteValidationWarning) return;
        const coreDoc = this.docManager.getDocSync('core');
        if (!coreDoc || this.docManager.getLoadedDocs().some(name => !this.isRemoteDocumentReady(name))) return;

        // Cloud absence does not imply local absence: disconnected history
        // can still live in an unloaded IndexedDB archive.
        const taskReferencesReady = Boolean(this.docManager.getDocSync('tasks-archived'))
            && this.isRemoteDocumentReady('tasks-archived');
        const invoiceReferencesReady = Boolean(this.docManager.getDocSync('invoices-archived'))
            && this.isRemoteDocumentReady('invoices-archived');
        try {
            validateDocManagerState(this.docManager, 'core', coreDoc, {
                taskReferencesReady,
                invoiceReferencesReady,
            });
            this.lastRemoteValidationWarning = null;
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            if (message !== this.lastRemoteValidationWarning) {
                console.warn(`[${this.providerDetails.logPrefix}] Validation warning after completed sync (updates retained):`, error);
                this.captureIncident({
                    incidentKey: 'remote_validation_warning',
                    message: `TaskTime Pro applied a remote ${this.providerDetails.shortName} update that failed validation`,
                    error,
                    context: { source: 'completed sync', docs: this.docManager.getLoadedDocs() },
                    throttleMs: CLOUD_VALIDATION_INCIDENT_THROTTLE_MS,
                });
                this.lastRemoteValidationWarning = message;
            }
        }
        // A later lazy archive load must finish the checks skipped above.
        this.remoteValidationPending = !taskReferencesReady || !invoiceReferencesReady;
    }

    /** Include documents opened by navigation while the initial connection is running. */
    private async syncLoadedDocumentsOnConnect(shouldPull: boolean, remoteOnly: boolean = false): Promise<void> {
        const processed = new Set<DocName>();
        while (true) {
            const next = this.docManager.getLoadedDocs().find(name => !processed.has(name));
            if (!next) {
                if (!remoteOnly && this.manifest.isDirty()) {
                    await this.manifest.save();
                    // Navigation may have loaded another document while the
                    // final manifest write was in flight. Finish it before ready.
                    if (this.docManager.getLoadedDocs().some(name => !processed.has(name))) continue;
                }
                return;
            }
            processed.add(next);
            // Subscribe before awaiting I/O so edits to the first document are retained too.
            this.subscribeToDoc(next);
            if (remoteOnly) {
                if (this.manifest.getManifest()?.documents[next]) {
                    const doc = this.docManager.getDocSync(next);
                    if (doc) await this.pullDoc(next, doc);
                }
            } else {
                await this.syncDoc(next, shouldPull);
            }
        }
    }

    constructor(
        docManager: YjsDocManager,
        connection: CloudSyncConnectionOptions | DriveConnectionOptions | string,
        legacySessionId?: string | null,
    ) {
        this.docManager = docManager;
        if (typeof connection !== 'string' && 'manifest' in connection) {
            if (!Number.isSafeInteger(connection.generation) || connection.generation < 0) {
                throw new Error('Cloud provider generation must be a non-negative safe integer.');
            }

            const manifestProvider = connection.manifest.getProviderId();
            if (manifestProvider !== connection.provider) {
                throw new Error(
                    `Cloud provider scope ${connection.provider} does not match manifest store ${manifestProvider}.`,
                );
            }
        }

        const provider = typeof connection === 'string' || !('manifest' in connection)
            ? 'google-drive'
            : connection.provider;
        this.providerDetails = getCloudProviderDetails(provider);
        if (typeof connection === 'string') {
            this.accessToken = connection;
            this.sessionId = legacySessionId ?? null;
            this.transport = legacySessionId ? 'proxy' : 'direct';
            this.persistenceScope = { provider: 'google-drive', generation: 0 };
            this.manifest = new ManifestManager(connection, legacySessionId);
            return;
        }

        if ('manifest' in connection) {
            this.accessToken = '';
            this.sessionId = null;
            this.transport = 'direct';
            this.persistenceScope = {
                provider: connection.provider,
                generation: connection.generation,
            };
            this.manifest = connection.manifest;
            return;
        }

        this.accessToken = connection.accessToken ?? '';
        this.sessionId = connection.sessionId;
        this.transport = connection.transport;
        const generation = connection.generation ?? 0;
        if (!Number.isSafeInteger(generation) || generation < 0) {
            throw new Error('Google storage generation must be a non-negative safe integer.');
        }
        this.persistenceScope = { provider: 'google-drive', generation };
        this.manifest = new ManifestManager({
            transport: connection.transport,
            sessionId: connection.sessionId,
            tokenProvider: connection.tokenProvider,
            accessToken: connection.accessToken,
        });
    }

    /**
     * Register a callback to run after each successful sync
     */
    onSyncComplete(callback: () => void | Promise<void>): void {
        this.onSyncCompleteCallback = callback;
    }

    /**
     * Get the manifest manager (for BackupManager access)
     */
    getManifest(): CloudManifestManager {
        return this.manifest;
    }

    private async assertWorkspaceBindingAllowsSync(): Promise<void> {
        if (typeof this.manifest.readCachedCloudBindingMarker !== 'function') return;
        const marker = await this.manifest.readCachedCloudBindingMarker();
        if (marker?.state === 'moved'
            && marker.activeProvider !== this.persistenceScope.provider
            && marker.generation >= this.persistenceScope.generation) {
            throw new CloudProviderMovedError(marker.activeProvider, marker.generation);
        }
    }

    // =========================================================================
    // Connection Management
    // =========================================================================

    /** Serialize this provider's manifest writers, including without Web Locks. */
    private queueSyncWork(operation: () => Promise<void>): Promise<void> {
        const pending = this.syncWorkTail.then(operation);
        this.syncWorkTail = pending.catch(() => {});
        return pending;
    }

    /**
     * Connect to the selected cloud provider and start syncing
     * @param syncMode - Optional sync mode to determine connect behavior.
     *   'sync' = pull + push; 'backup' = initial reconciliation then push-only;
     *   'manual' = connect-only, except the optional pristine bootstrap pull
     */
    async connect(
        syncMode?: CloudSyncMode,
        options: ConnectOptions = {},
        lockPermit?: CloudSyncLockPermit,
    ): Promise<void> {
        if (this.connected) return;

        const lockResult = hasCloudSyncLockPermit(lockPermit)
            ? { acquired: true as const, value: await this.queueSyncWork(() => this.connectInner(syncMode, options)) }
            : await withSyncLock(
                () => this.queueSyncWork(() => this.connectInner(syncMode, options)),
                true,
            );

        if (!lockResult.acquired) {
            throw new Error(`Unable to acquire the ${this.providerDetails.displayName} connection lock.`);
        }
    }

    private async connectInner(syncMode?: CloudSyncMode, options: ConnectOptions = {}): Promise<void> {
        if (this.connected) return;

        this.connecting = true;
        const mode = syncMode ?? this.syncMode;
        const bootstrapPullIfPristine = options.bootstrapPullIfPristine === true;
        let connectRecoveryDocNames: DocName[] = [];
        this.syncMode = mode;

        try {
            for (const docName of this.docManager.getLoadedDocs()) {
                this.subscribeToDoc(docName);
            }
            if (!this.isOnline()) {
                this.initializeOfflineConnection('navigator.offline');
                return;
            }

            this.log('connect: starting', { mode });

            if (mode === 'sync') {
                // Sync mode: load manifest and pull remote changes.
                // No need to force-push full state — IndexedDB has everything
                // and any pending changes from interrupted syncs are handled
                // separately by the persisted state recovery in YjsContext.
                this.setState('syncing');
                this.setPhase('checking');

                await this.manifest.load();
                await this.assertWorkspaceBindingAllowsSync();
                this.lastPullAt = Date.now();
                this.log('connect: manifest loaded');

                const loadedDocs = await this.loadPersistedPendingDocs();
                connectRecoveryDocNames = this.getPersistedLocalChangeDocNames(loadedDocs);
                this.promotePersistedLocalChangesToFullState(loadedDocs);

                await this.syncLoadedDocumentsOnConnect(true);

            } else if (mode === 'backup') {
                // Backup mode avoids background pulls after connect, but still
                // performs a one-time remote check on connect so a fresh device
                // doesn't overwrite existing cloud state with an empty local doc.
                this.setState('syncing');
                this.setPhase('checking');

                await this.manifest.load();
                await this.assertWorkspaceBindingAllowsSync();
                this.lastPullAt = Date.now();

                const remoteManifest = this.manifest.getManifest();
                const hasRemoteData = remoteManifest && Object.keys(remoteManifest.documents).length > 0;

                const loadedDocs = await this.loadPersistedPendingDocs();
                connectRecoveryDocNames = this.getPersistedLocalChangeDocNames(loadedDocs);
                this.promotePersistedLocalChangesToFullState(loadedDocs);

                const shouldPushLocalChanges = this.hasLocalChangesToPush();

                if (hasRemoteData) {
                    // The initial Backup connection reconciles remote data once.
                    this.log('connect: first-sync pull for backup mode');
                    this.setPhase('downloading');

                    await this.syncLoadedDocumentsOnConnect(true);

                } else if (shouldPushLocalChanges) {
                    this.log('connect: first-sync push for local reconnect changes', { mode });

                    await this.syncLoadedDocumentsOnConnect(false);

                } else {
                    // No remote data — just subscribe to doc updates
                    for (const docName of loadedDocs) {
                        this.subscribeToDoc(docName);
                    }
                }
            } else {
                // Manual mode only establishes the connection and verifies
                // provider access. Pulling and pushing stay explicit so manual
                // mode remains fully user-controlled even after reloads or
                // reconnects.
                this.setState('syncing');
                this.setPhase('checking');

                await this.manifest.load();
                await this.assertWorkspaceBindingAllowsSync();

                this.promotePersistedLocalChangesToFullState(this.docManager.getLoadedDocs());

                const remoteManifest = this.manifest.getManifest();
                const hasRemoteData = remoteManifest && Object.keys(remoteManifest.documents).length > 0;
                const shouldBootstrapPull = bootstrapPullIfPristine && hasRemoteData && !this.hasLocalChangesToPush();

                if (shouldBootstrapPull) {
                    this.log('connect: bootstrap pull for pristine manual-mode device');
                    this.setPhase('downloading');

                    await this.syncLoadedDocumentsOnConnect(true, true);

                    // A pristine manual-mode bootstrap is pull-only. Manifest
                    // recovery may enrich the in-memory snapshot while loading,
                    // but persisting that housekeeping would violate Manual
                    // mode's zero-write connect contract. The next explicit
                    // Sync Now safely persists it.
                } else {
                    for (const docName of this.docManager.getLoadedDocs()) {
                        this.subscribeToDoc(docName);
                    }
                }
            }

            // A successful non-manual connect is also a completed recovery pass
            // for the exact loaded documents it uploaded. Clear those durable
            // identities only after every document and manifest write above has
            // succeeded, while preserving any document that gained new pending
            // work during the pass. Manual mode intentionally keeps recovery
            // evidence until the user explicitly chooses Sync Now.
            if (mode !== 'manual' && connectRecoveryDocNames.length > 0) {
                const remainingPendingDocNames = new Set(this.getInMemoryPendingDocNames());
                const completedRecoveryDocNames = connectRecoveryDocNames.filter(
                    (docName) => !remainingPendingDocNames.has(docName),
                );

                markPendingDocsSynced(completedRecoveryDocNames, this.persistenceScope);
            }

            this.validateSettledRemoteState();
            this.connected = true;
            this.attachLifecycleListeners();
            this.updateSyncInterval();
            this.setState('idle');
            this.setPhase('idle');
            this.updatePendingState();
            this.log('connect: connected');

        } catch (error) {
            if (!this.isOnline()) {
                this.initializeOfflineConnection('connect error while offline');
                return;
            }

            if (error instanceof CloudProviderMovedError) {
                // A verified transfer fence is an expected recovery state, not
                // an operational sync failure. Keep the source disconnected and
                // let the account UI offer the target provider or an explicit
                // destructive fresh start on this source.
                this.setState('idle');
                this.setPhase('idle');
                throw error;
            }

            console.error(`[${this.providerDetails.logPrefix}] Connection failed:`, error);
            if (!(error instanceof ReportedUploadError) && !isCloudAuthorizationError(error) && !isCloudTransportDisabledError(error)) {
                this.captureIncident({
                    incidentKey: 'connect_failed',
                    message: `TaskTime Pro could not connect to ${this.providerDetails.displayName} sync`,
                    error,
                    context: { mode },
                });
            }
            this.setState('error');
            this.setPhase('error');
            throw error;
        } finally {
            this.connecting = false;
            // Late edits may target a document already uploaded by this pass.
            // Retry only real local work, after the connection lock is released.
            if (this.connected && this.syncState !== 'error') {
                this.schedulePendingSyncRetry({ allowPull: this.syncMode === 'sync' });
            }
        }
    }

    /**
     * Permanently retire the retained data in a source provider that has a
     * verified moved marker. Backups are deleted and verified first, sync
     * objects next, and the binding marker last so an interrupted operation
     * stays fenced until every earlier destructive step has completed.
     */
    async replaceMovedCloudWorkspace(
        expectedTargetProvider: CloudProviderId,
        deleteBackups: () => Promise<void>,
    ): Promise<void> {
        if (this.connected) {
            throw new Error(`Disconnect ${this.providerDetails.displayName} before replacing its moved workspace.`);
        }
        if (!this.isOnline()) {
            throw new Error(`Cannot replace ${this.providerDetails.displayName} data while offline.`);
        }
        if (expectedTargetProvider === this.persistenceScope.provider) {
            throw new Error('The moved workspace target must be a different cloud provider.');
        }

        const targetName = getCloudProviderDetails(expectedTargetProvider).displayName;
        const validateMovedMarker = async (): Promise<void> => {
            const marker = await this.manifest.readCloudBindingMarker();
            if (marker?.state !== 'moved'
                || marker.activeProvider !== expectedTargetProvider
                || marker.generation < this.persistenceScope.generation) {
                throw new Error(
                    `${this.providerDetails.displayName} is no longer marked as moved to ${targetName}. Nothing was deleted.`,
                );
            }
        };

        const initialMarker = await this.manifest.readCloudBindingMarker();
        if (!initialMarker) {
            const existingSyncFiles = await this.manifest.listSyncFiles();
            if (existingSyncFiles.length > 0) {
                throw new Error(
                    `${this.providerDetails.displayName} is no longer marked as moved to ${targetName}. Nothing was deleted.`,
                );
            }

            // Recovery after the previous attempt deleted the marker but the
            // browser stopped before reconnecting. An empty sync namespace is
            // the only marker-free state that is safe to continue from.
            await deleteBackups();
            this.manifest.reset();
            this.pendingDeltas.clear();
            this.verifyFullStateDocs.clear();
            this.appliedStateVersions.clear();
            this.appliedDeltaIds.clear();
            this.markDocsForFullStateUpload(this.docManager.getLoadedDocs());
            this.setState('idle');
            this.setPhase('idle');
            this.log('resuming cleared moved workspace replacement');
            return;
        }

        if (initialMarker.state !== 'moved'
            || initialMarker.activeProvider !== expectedTargetProvider
            || initialMarker.generation < this.persistenceScope.generation) {
            throw new Error(
                `${this.providerDetails.displayName} is no longer marked as moved to ${targetName}. Nothing was deleted.`,
            );
        }

        await deleteBackups();
        await validateMovedMarker();

        let syncFiles = await this.manifest.listSyncFiles();
        const bindingFile = syncFiles.find((file) => file.name === CLOUD_BINDING_FILE_NAME);
        if (!bindingFile) {
            throw new Error(
                `${this.providerDetails.displayName} no longer contains the expected moved-workspace marker. Nothing was deleted.`,
            );
        }

        for (const file of syncFiles) {
            if (file.name === CLOUD_BINDING_FILE_NAME) continue;
            await this.manifest.deleteFileById(file.id);
        }

        for (let attempt = 1; attempt <= WIPE_VERIFY_ATTEMPTS; attempt++) {
            syncFiles = await this.manifest.listSyncFiles();
            const remainingDataFiles = syncFiles.filter((file) => file.name !== CLOUD_BINDING_FILE_NAME);
            if (remainingDataFiles.length === 0) break;
            if (attempt === WIPE_VERIFY_ATTEMPTS) {
                throw new Error(
                    `${this.providerDetails.displayName} replacement stopped safely because ${remainingDataFiles.length} TaskTime sync file(s) remain.`,
                );
            }
        }

        // Revalidate immediately before removing the final safety fence. A
        // concurrent transfer or provider change must never be mistaken for
        // the marker the user explicitly approved replacing.
        await validateMovedMarker();
        const verifiedBinding = (await this.manifest.listSyncFiles())
            .find((file) => file.name === CLOUD_BINDING_FILE_NAME);
        if (!verifiedBinding) {
            throw new Error(
                `${this.providerDetails.displayName} no longer contains the expected moved-workspace marker.`,
            );
        }
        await this.manifest.deleteFileById(verifiedBinding.id);

        for (let attempt = 1; attempt <= WIPE_VERIFY_ATTEMPTS; attempt++) {
            const remainingSyncFiles = await this.manifest.listSyncFiles();
            if (remainingSyncFiles.length === 0) break;
            if (attempt === WIPE_VERIFY_ATTEMPTS) {
                throw new Error(
                    `${this.providerDetails.displayName} replacement is incomplete. ${remainingSyncFiles.length} TaskTime sync file(s) remain.`,
                );
            }
        }

        this.manifest.reset();
        this.pendingDeltas.clear();
        this.verifyFullStateDocs.clear();
        this.appliedStateVersions.clear();
        this.appliedDeltaIds.clear();
        this.markDocsForFullStateUpload(this.docManager.getLoadedDocs());
        this.setState('idle');
        this.setPhase('idle');
        this.log('moved workspace cleared for a new local workspace');
    }

    /**
     * Disconnect from the selected cloud provider
     */
    disconnect(): void {
        this.detachLifecycleListeners();
        this.uploadFailures = new Map();

        // Stop listening to doc updates
        for (const [docName, handler] of this.docUpdateHandlers) {
            const doc = this.docManager.getDocSync(docName);
            if (doc) {
                doc.off('update', handler);
            }
        }
        this.docUpdateHandlers.clear();

        // Stop periodic sync
        if (this.syncInterval) {
            clearInterval(this.syncInterval);
            this.syncInterval = null;
        }

        // Clear debounce timer
        if (this.syncDebounceTimer) {
            clearTimeout(this.syncDebounceTimer);
            this.syncDebounceTimer = null;
        }

        this.clearPendingSyncRetry();

        this.connected = false;
        this.autoSyncPausedAfterWipe = false;
        this.pageExitFlushInFlight = false;
        this.pendingDeltas.clear();
        this.forceFullStateDocs.clear();
        this.verifyFullStateDocs.clear();
        this.initialRemoteReconciliationPending = false;
        this.appliedStateVersions.clear();
        this.appliedDeltaIds.clear();
        this.remoteValidationPending = false;
        this.lastRemoteValidationWarning = null;
        this.setState('idle');
        this.setPhase('idle');
        this.updatePendingState();
        // Clear persisted sync state on disconnect
        clearSyncPersistence(this.persistenceScope);
        console.log(`[${this.providerDetails.logPrefix}] Disconnected from ${this.providerDetails.displayName}`);
    }

    /**
     * Wipe all TaskTime Pro sync files from the selected provider namespace
     * This deletes the manifest and all document/delta files.
     */
    async wipeCloudData(): Promise<void> {
        if (!this.connected) {
            throw new Error(`${this.providerDetails.shortName} not connected`);
        }

        if (!this.isOnline()) {
            throw new Error(`Cannot wipe ${this.providerDetails.shortName} while offline`);
        }

        // Stop timers and pause background auto-sync immediately so a transient
        // failure during follow-up backup deletion or token revocation cannot
        // silently re-upload wiped local data.
        this.autoSyncPausedAfterWipe = true;
        if (this.syncInterval) {
            clearInterval(this.syncInterval);
            this.syncInterval = null;
        }
        if (this.syncDebounceTimer) {
            clearTimeout(this.syncDebounceTimer);
            this.syncDebounceTimer = null;
        }
        this.clearPendingSyncRetry();

        const runWipe = async () => {
            this.setState('syncing');
            this.setPhase('uploading');
            this.log('wipe: started');

            try {
                for (let attempt = 1; attempt <= WIPE_VERIFY_ATTEMPTS; attempt++) {
                    const syncFiles = await this.manifest.listSyncFiles();

                    if (syncFiles.length === 0) {
                        break;
                    }

                    for (const file of syncFiles) {
                        await this.manifest.deleteFileById(file.id);
                    }

                    if (attempt === WIPE_VERIFY_ATTEMPTS) {
                        const remainingSyncFiles = await this.manifest.listSyncFiles();

                        if (remainingSyncFiles.length > 0) {
                            throw new Error(`${this.providerDetails.shortName} wipe incomplete. ${remainingSyncFiles.length} sync file(s) remain.`);
                        }
                    }
                }

                // Reset local manifest caches
                this.manifest.reset();

                // Reset local sync tracking without re-arming automatic re-uploads
                this.pendingDeltas.clear();
                this.forceFullStateDocs.clear();
                this.verifyFullStateDocs.clear();
                this.appliedStateVersions.clear();
                this.appliedDeltaIds.clear();
                this.updatePendingState();
                // Clear persisted sync state on wipe
                clearSyncPersistence(this.persistenceScope);

                this.setState('idle');
                this.setPhase('idle');
                this.log('wipe: complete');
            } catch (error) {
                this.setState('error');
                this.setPhase('error');
                throw error;
            }
        };

        await withSyncLock(() => this.queueSyncWork(runWipe), true);
    }

    /** Google-compatible destructive-action facade retained for existing consumers. */
    async wipeDriveData(): Promise<void> {
        await this.wipeCloudData();
    }

    /**
     * Check if connected to the selected cloud provider
     */
    isConnected(): boolean {
        return this.connected;
    }

    /**
     * Update sync mode (manual, backup, or sync)
     */
    setSyncMode(mode: CloudSyncMode): void {
        this.syncMode = mode;

        if (mode === 'manual') {
            this.clearPendingSyncRetry();
        }

        this.updateSyncInterval();
        this.log('sync mode updated', { mode });
    }

    private updateSyncInterval(): void {
        if (this.syncInterval) {
            clearInterval(this.syncInterval);
            this.syncInterval = null;
        }

        if (!this.connected || this.syncMode !== 'sync') {
            return;
        }

        this.syncInterval = setInterval(() => {
            if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
                return;
            }

            this.sync(false, { allowPull: true }).catch(console.error);
        }, VISIBLE_SYNC_INTERVAL_MS);
    }

    private clearPendingSyncRetry(): void {
        if (this.syncRetryTimer) {
            clearTimeout(this.syncRetryTimer);
            this.syncRetryTimer = null;
        }

        this.syncRetryAttempt = 0;
    }

    private schedulePendingSyncRetry(options: SyncOptions): void {
        if (
            this.syncRetryTimer
            || !this.connected
            || this.syncMode === 'manual'
            || !this.hasActualLocalChangesToPush()
        ) {
            return;
        }

        const delayMs = Math.min(
            SYNC_RETRY_BASE_DELAY_MS * (2 ** this.syncRetryAttempt),
            SYNC_RETRY_MAX_DELAY_MS,
        );

        this.syncRetryAttempt = Math.min(this.syncRetryAttempt + 1, SYNC_RETRY_MAX_ATTEMPT);
        this.syncRetryTimer = setTimeout(() => {
            this.syncRetryTimer = null;
            const retryOptions = {
                ...options,
                allowPull: this.syncMode === 'sync' && options.allowPull !== false,
            };

            this.sync(false, retryOptions).catch(console.error);
        }, delayMs);

        this.log('sync: pending local retry scheduled', { delayMs, allowPull: options.allowPull ?? true });
    }

    /** Get the latest successful local check or manifest write timestamp. */
    getLastSyncedAt(): number | null {
        const lastSync = this.manifest.getLastSync();
        const parsedManifestTime = lastSync ? Date.parse(lastSync) : Number.NaN;
        const manifestTime = Number.isNaN(parsedManifestTime) ? null : parsedManifestTime;
        const localCompletedAt = getSyncPersistenceState(this.persistenceScope).lastSyncCompletedAt;

        if (manifestTime == null) return localCompletedAt;
        if (localCompletedAt == null) return manifestTime;
        return Math.max(manifestTime, localCompletedAt);
    }

    // =========================================================================
    // Sync Operations
    // =========================================================================

    /**
     * Perform a full sync of all loaded documents
     * @param force - If true, bypasses the isSyncing guard and throttle (for manual Sync Now / visibility change)
     */
    async sync(
        force: boolean = false,
        options: SyncOptions = {},
        lockPermit?: CloudSyncLockPermit,
    ): Promise<void> {
        // Force sync supersedes any pending debounced sync
        if (force && this.syncDebounceTimer) {
            clearTimeout(this.syncDebounceTimer);
            this.syncDebounceTimer = null;
        }

        if (force) {
            this.clearPendingSyncRetry();
        }

        if (!this.connected) {
            console.warn(`[${this.providerDetails.logPrefix}] Cannot sync: not connected`);
            return;
        }

        if (!this.isOnline()) {
            this.log('sync: offline, skipping');
            this.setState('offline');
            this.setPhase('idle');
            return;
        }

        if (!force && (this.syncMode === 'manual' || this.autoSyncPausedAfterWipe)) {
            this.log('sync: manual mode or paused after wipe, skipping');
            return;
        }

        if (this.isSyncing && !force) {
            this.log('sync: already in progress, skipping');
            this.schedulePendingSyncRetry(options);
            return;
        }

        // Cross-tab recency check: if another tab completed a sync recently, skip periodic syncs
        if (!force) {
            const { lastSyncCompletedAt } = getSyncPersistenceState(this.persistenceScope);

            if (lastSyncCompletedAt && (Date.now() - lastSyncCompletedAt) < CROSS_TAB_SYNC_RECENCY_MS) {
                const hasPendingLocal = this.hasLocalChangesToPush();

                if (!hasPendingLocal) {
                    this.log('sync: skipped, another tab synced recently', { msSince: Date.now() - lastSyncCompletedAt });
                    return;
                }
            }
        }

        // Acquire cross-tab lock (skip if another tab is syncing, unless force)
        const lockResult = hasCloudSyncLockPermit(lockPermit)
            ? { acquired: true as const, value: await this.queueSyncWork(() => this.syncInner(force, options)) }
            : await withSyncLock(() => this.queueSyncWork(() => this.syncInner(force, options)), force);

        if (!lockResult.acquired && !force) {
            this.log('sync: skipped, sync lock is currently held');
            this.schedulePendingSyncRetry(options);
        }
    }

    /**
     * Inner sync implementation (runs under the Web Lock)
     */
    private async syncInner(force: boolean, options: SyncOptions): Promise<void> {
        // A queued pass may outlive a disconnect or network transition.
        if (!this.connected || !this.isOnline()) return;

        const allowPull = options.allowPull ?? true;

        this.updatePendingState();

        const hasPendingLocal = this.hasLocalChangesToPush();
        const hasActualLocalChanges = this.hasActualLocalChangesToPush();
        const timeSinceLastPull = Date.now() - this.lastPullAt;

        if (!allowPull && !hasPendingLocal && !force) {
            this.log('sync: no local changes to push (push-only mode)');
            this.setPhase('idle');
            return;
        }

        // Pull throttle: skip manifest reload if no local changes and last pull was recent
        // Unless force=true (manual sync, visibility change, online event)
        const shouldThrottlePull = allowPull && !force && !hasPendingLocal && timeSinceLastPull < PULL_THROTTLE_MS;

        if (shouldThrottlePull) {
            this.log('sync: throttled (no local changes, recent pull)', { timeSinceLastPull });
            this.setPhase('idle');
            return;
        }

        this.isSyncing = true;
        this.setState('syncing');
        let loadedDocs = this.docManager.getLoadedDocs();
        markSyncStarted(this.persistenceScope);

        try {
            // A refresh unloads lazy Yjs documents but intentionally preserves
            // their exact recovery names. Bring only those documents back from
            // local IndexedDB so the common Google/Dropbox sync core can upload
            // and verify them instead of leaving the UI permanently pending.
            loadedDocs = await this.loadPersistedPendingDocs();
            this.promotePersistedLocalChangesToFullState(loadedDocs);
            this.log('sync: started', { docs: loadedDocs, force, hasPendingLocal, allowPull });

            // An offline first connection has not inspected the provider yet. Complete
            // the same one-time reconciliation an online connect would perform
            // before honoring Backup mode's normal push-only trigger behavior.
            const completingInitialRemoteReconciliation = this.initialRemoteReconciliationPending;
            let initialRemoteDataAvailable = false;

            // Check if manifest has changed before doing full reload
            let manifestChanged = false;
            if (completingInitialRemoteReconciliation) {
                this.setPhase('checking');
                await this.manifest.load();
                await this.assertWorkspaceBindingAllowsSync();
                this.lastPullAt = Date.now();
                const remoteManifest = this.manifest.getManifest();
                initialRemoteDataAvailable = Boolean(remoteManifest && Object.keys(remoteManifest.documents).length > 0);
                manifestChanged = initialRemoteDataAvailable;
                this.log('sync: completed deferred initial manifest load', { hasRemoteData: initialRemoteDataAvailable });
            } else if (allowPull) {
                this.setPhase('checking');
                manifestChanged = await this.manifest.hasManifestChanged();

                if (manifestChanged || force) {
                    // Reload manifest from the provider to get latest changes and recover
                    // any sync files that were uploaded but lost from the manifest.
                    this.setPhase('downloading');
                    await this.manifest.reload();
                    await this.assertWorkspaceBindingAllowsSync();
                    this.lastPullAt = Date.now();
                    this.log('sync: manifest reloaded (changed or forced)');
                } else {
                    this.log('sync: manifest unchanged, skipping pull');
                }
            }

            if (!completingInitialRemoteReconciliation && !allowPull && !this.manifest.getManifest()) {
                await this.manifest.load();
                await this.assertWorkspaceBindingAllowsSync();
                this.log('sync: manifest loaded (push-only)');
            }

            if (!completingInitialRemoteReconciliation && !allowPull && this.syncMode === 'backup' && hasPendingLocal && this.manifest.canCheckRemoteManifestChanges()) {
                this.setPhase('checking');
                const remoteManifestChanged = await this.manifest.hasManifestChanged();

                if (remoteManifestChanged) {
                    throw new BackupModeRemoteChangedError(this.providerDetails.shortName);
                }
            }

            const shouldPull = completingInitialRemoteReconciliation
                ? initialRemoteDataAvailable
                : allowPull && (manifestChanged || force);

            if (force && options.forceFullState === true) {
                this.markDocsForFullStateVerification(loadedDocs);
            }

            // Sync each loaded document when the provider has something to reconcile or
            // genuine local work exists. Avoid creating empty remote documents
            // merely to clear the deferred-connect marker.
            if (!completingInitialRemoteReconciliation || initialRemoteDataAvailable || hasActualLocalChanges) {
                for (const docName of loadedDocs) {
                    const docShouldPull = shouldPull || (allowPull && !this.isRemoteDocumentReady(docName));
                    await this.syncDoc(docName, docShouldPull);
                }
            }

            // Only save manifest if it was modified during this sync
            if (this.manifest.isDirty()) {
                await this.manifest.save();
                this.log('sync: manifest saved, lastSync', this.manifest.getLastSync());
            } else {
                this.log('sync: no manifest changes, skipping save');
            }

            // Reconciliation may span several Yjs documents and automatic
            // backup creation may load lazy documents. Await both so a forced
            // Sync Now never reports completion while that work is still
            // generating local deltas.
            this.syncCompleteCallbackActive = true;
            this.callbackDocError = null;
            try {
                await this.onSyncCompleteCallback?.();
            } finally {
                // Callback-owned archive loads share the existing Web Lock.
                // Drain even independently mounted consumers that joined this
                // window before the outer pass can write its manifest again.
                let tail: Promise<void>;
                do {
                    tail = this.callbackDocTail;
                    await tail;
                } while (tail !== this.callbackDocTail);
                this.syncCompleteCallbackActive = false;
            }
            if (this.callbackDocError) throw this.callbackDocError;

            // A pulled operation journal can require deterministic writes to
            // already-synced documents. Flush those callback-generated deltas
            // in the same user-visible sync instead of leaving a surprise
            // second "Sync changes" action.
            const postSyncPendingDocs = this.getInMemoryPendingDocNames();
            for (const docName of postSyncPendingDocs) {
                await this.syncDoc(docName, false);
            }

            if (this.manifest.isDirty()) {
                await this.manifest.save();
                this.log('sync: post-reconciliation manifest saved', this.manifest.getLastSync());
            }

            this.validateSettledRemoteState();
            this.initialRemoteReconciliationPending = false;
            this.setState('idle');
            const remainingInMemoryDocs = this.getInMemoryPendingDocNames();
            const loadedDocSet = new Set(loadedDocs);
            const unloadedPersistedDocs = getPersistedPendingDocNames(this.persistenceScope)
                .filter((docName) => !loadedDocSet.has(docName as DocName));
            markSyncCompleted(
                [...remainingInMemoryDocs, ...unloadedPersistedDocs],
                this.persistenceScope,
            );

        } catch (error) {
            console.error(`[${this.providerDetails.logPrefix}] Sync failed:`, error);
            markSyncFailed(this.persistenceScope); // Persist that sync failed (pending changes remain)
            if (!isCloudAuthorizationError(error)
                && !isCloudTransportDisabledError(error)
                && !(error instanceof BackupModeRemoteChangedError)
                && !(error instanceof ReportedUploadError)) {
                const failureCategory = syncFailureCategory(error);
                this.captureIncident({
                    incidentKey: 'sync_failed',
                    message: `TaskTime Pro ${this.providerDetails.shortName} sync failed (${failureCategory})`,
                    error,
                    context: {
                        allowPull,
                        force,
                        mode: this.syncMode,
                        failureCategory,
                    },
                });
            }
            if (isCloudAuthorizationError(error) || isCloudTransportDisabledError(error)) {
                this.setState('error');
                this.setPhase('error');
                throw error; // Auth errors should propagate
            } else {
                // For network errors, stay connected but mark as error temporarily
                this.setState('error');
                this.setPhase('error');
                // Don't throw - pending deltas are preserved and will retry on next interval
                // Throwing here could cause the app to lose track of the sync state
            }
        } finally {
            this.isSyncing = false;
            const hasPending = this.hasPendingDeltas();
            this.log('sync: finished', { pending: hasPending });

            if (this.syncState !== 'error') {
                this.setPhase('idle');
            }

            this.updatePendingState();

            // If changes arrived during the active pass, retry after this Web
            // Lock callback has returned. Calling sync immediately from here can
            // lose the retry because the current pass still owns the lock.
            if (this.syncState !== 'error' && this.hasActualLocalChangesToPush()) {
                const followUpAllowPull = this.syncMode === 'sync';
                this.schedulePendingSyncRetry({ allowPull: followUpAllowPull });
            } else {
                this.clearPendingSyncRetry();
            }
        }
    }

    /**
     * Check if any pending deltas exist
     */
    private hasPendingDeltas(): boolean {
        for (const updates of this.pendingDeltas.values()) {
            if (updates.length > 0) return true;
        }
        return false;
    }

    private hasInMemoryLocalChangesToPush(): boolean {
        return this.forceFullStateDocs.size > 0
            || this.verifyFullStateDocs.size > 0
            || this.hasPendingDeltas();
    }

    private getInMemoryPendingDocNames(): DocName[] {
        return this.docManager.getLoadedDocs().filter((docName) => {
            return this.forceFullStateDocs.has(docName)
                || this.verifyFullStateDocs.has(docName)
                || (this.pendingDeltas.get(docName)?.length ?? 0) > 0;
        });
    }

    private hasActualLocalChangesToPush(): boolean {
        if (this.hasInMemoryLocalChangesToPush()) {
            return true;
        }

        return hasPersistedPendingChanges(this.persistenceScope);
    }

    /**
     * Check if there are local changes that need to be pushed
     * This includes in-memory pending deltas and persisted state from previous sessions
     */
    hasLocalChangesToPush(): boolean {
        return this.initialRemoteReconciliationPending || this.hasActualLocalChangesToPush();
    }

    /**
     * Sync a single document
     * @param shouldPull - Whether to pull remote changes (false if manifest unchanged)
     * @param silent - If true, don't update global sync phase (for on-demand doc loads)
     */
    private async syncDoc(docName: DocName, shouldPull: boolean = true, silent: boolean = false): Promise<void> {
        const doc = this.docManager.getDocSync(docName);
        if (!doc) return;

        // Ensure doc has a manifest entry
        const docManifest = this.manifest.ensureDocManifest(docName);
        this.log('syncDoc: start', { docName, stateVersion: docManifest.stateVersion, deltas: docManifest.deltas.length, shouldPull, silent });

        // 1. Pull remote state and deltas (only if manifest changed)
        if (shouldPull) {
            if (!silent) this.setPhase('downloading');
            await this.pullDoc(docName, doc);
        }

        // 2. Push local changes
        const pendingCount = this.pendingDeltas.get(docName)?.length ?? 0;
        const needsInitialState = docManifest.stateVersion === 0;
        const shouldUpload = this.forceFullStateDocs.has(docName)
            || this.verifyFullStateDocs.has(docName)
            || pendingCount > 0
            || needsInitialState;

        if (shouldUpload) {
            if (!silent) this.setPhase('uploading');
        }

        const reconnectUpload = this.forceFullStateDocs.has(docName);
        if (reconnectUpload || this.verifyFullStateDocs.has(docName)) {
            const queue = reconnectUpload ? this.forceFullStateDocs : this.verifyFullStateDocs;
            const uploadedBatch = [...(this.pendingDeltas.get(docName) ?? [])];
            queue.delete(docName);
            try {
                await this.pushFullState(docName, doc, reconnectUpload);
            } catch (error) {
                queue.add(docName);
                throw error;
            }

            // New edits can arrive during an upload. Clear only the included prefix.
            this.clearUploadedPendingPrefix(docName, uploadedBatch);
        } else {
            await this.pushDeltas(docName, doc);
        }

        // 3. Compact if needed (re-read manifest after pushDeltas in case
        // mergeConcurrentManifests replaced this.manifest)
        const latestDocManifest = this.manifest.getDocManifest?.(docName) ?? docManifest;
        if (latestDocManifest.deltas.length >= COMPACTION_THRESHOLD) {
            await this.compactDoc(docName, doc);
        }

        this.log('syncDoc: done', { docName, pending: this.pendingDeltas.get(docName)?.length ?? 0, appliedVersion: this.appliedStateVersions.get(docName) });
    }

    // =========================================================================
    // Pull (Download from cloud)
    // =========================================================================

    /**
     * Pull remote state and deltas for a document
     * Only applies state/deltas that haven't been applied yet
     */
    private async pullDoc(docName: DocName, doc: Y.Doc): Promise<void> {
        const docManifest = this.manifest.getDocManifest(docName);
        if (!docManifest) return;

        const appliedVersion = this.appliedStateVersions.get(docName) ?? 0;
        const appliedDeltas = this.appliedDeltaIds.get(docName) ?? new Set<string>();

        // Pull base state only if version changed
        if (docManifest.stateVersion > appliedVersion) {
            let stateFileId = await this.manifest.getFileIdWithFallback(docManifest.stateFile);
            if (!stateFileId) {
                await this.manifest.refreshFileCache();
                stateFileId = await this.manifest.getFileIdWithFallback(docManifest.stateFile);
            }

            if (stateFileId) {
                try {
                    const stateBuffer = await this.downloadFileWithRecovery(docManifest.stateFile, stateFileId);
                    if (!stateBuffer) {
                        throw new Error(`Remote base state is missing for ${docName}: ${docManifest.stateFile}`);
                    }

                    const stateArray = new Uint8Array(stateBuffer);
                    if (stateArray.length === 0) {
                        throw new Error(`Remote base state is empty for ${docName}: ${docManifest.stateFile}`);
                    }

                    const applied = this.applyValidatedRemoteUpdate(docName, doc, stateArray, `base state v${docManifest.stateVersion}`);
                    if (!applied) {
                        throw new Error(`Remote base state is corrupt for ${docName}: ${docManifest.stateFile}`);
                    }

                    this.log(`pull: applied base state v${docManifest.stateVersion} for ${docName}`, { bytes: stateArray.length });
                    // Mark as applied and clear old deltas (they're included in the new state)
                    this.appliedStateVersions.set(docName, docManifest.stateVersion);
                    appliedDeltas.clear();
                    this.appliedDeltaIds.set(docName, appliedDeltas);
                } catch (error) {
                    console.warn(`[${this.providerDetails.logPrefix}] Could not pull base state for ${docName}:`, error);
                    throw error;
                }
            } else {
                throw new Error(`Remote base state file is unavailable for ${docName}: ${docManifest.stateFile}`);
            }
        }

        // Pull only new deltas (not already applied)
        for (const delta of docManifest.deltas) {
            if (appliedDeltas.has(delta.id)) {
                continue; // Already applied
            }

            const deltaFileName = `tasktime-yjs-${docName}-delta-${delta.id}.bin`;
            let deltaFileId = await this.manifest.getFileIdWithFallback(deltaFileName);

            if (!deltaFileId) {
                await this.manifest.refreshFileCache();
                deltaFileId = await this.manifest.getFileIdWithFallback(deltaFileName);
            }

            if (deltaFileId) {
                try {
                    const deltaBuffer = await this.downloadFileWithRecovery(deltaFileName, deltaFileId);
                    if (!deltaBuffer) {
                        throw new Error(`Remote delta is missing for ${docName}: ${deltaFileName}`);
                    }

                    const deltaArray = new Uint8Array(deltaBuffer);
                    if (deltaArray.length === 0) {
                        throw new Error(`Remote delta is empty for ${docName}: ${deltaFileName}`);
                    }

                    const applied = this.applyValidatedRemoteUpdate(docName, doc, deltaArray, `delta ${delta.id}`);
                    if (!applied) {
                        throw new Error(`Remote delta is corrupt for ${docName}: ${deltaFileName}`);
                    }

                    this.log(`pull: applied delta ${delta.id} for ${docName}`);
                    // Mark as applied
                    appliedDeltas.add(delta.id);
                    this.appliedDeltaIds.set(docName, appliedDeltas);
                } catch (error) {
                    console.warn(`[${this.providerDetails.logPrefix}] Could not pull delta ${delta.id}:`, error);
                    throw error;
                }
            } else {
                throw new Error(`Remote delta file is unavailable for ${docName}: ${deltaFileName}`);
            }
        }
    }

    // =========================================================================
    // Push (Upload to cloud)
    // =========================================================================

    /** Only a committed upload for this document and connection proves recovery. */
    private confirmUploadRecovery(scope: Map<string, string>, docName: DocName, kind: 'delta' | 'full_state'): void {
        const key = `${kind}:${docName}`;
        const failureRef = scope.get(key);
        if (!failureRef || scope !== this.uploadFailures) return;
        scope.delete(key);
        captureDebugBundleRecovery(failureRef, `${kind}_upload`);
    }

    /** Push pending local deltas for a document. */
    private async pushDeltas(docName: DocName, doc: Y.Doc): Promise<void> {
        const pending = this.pendingDeltas.get(docName);
        if (!pending || pending.length === 0) {
            // No pending deltas - but we might need to push initial state
            const docManifest = this.manifest.getDocManifest(docName);
            if (!docManifest || docManifest.stateVersion === 0) {
                // First time syncing this doc - push full state
                return this.pushFullState(docName, doc);
            }
            return;
        }

        const uploadedBatch = [...pending];

        // Merge all pending deltas into one
        const mergedDelta = mergeUpdates(uploadedBatch);

        // Upload as delta file
        const deltaId = crypto.randomUUID().slice(0, 8);
        const deltaFileName = `tasktime-yjs-${docName}-delta-${deltaId}.bin`;

        const blob = new Blob([mergedDelta.slice().buffer], { type: 'application/octet-stream' });

        const scope = this.uploadFailures;
        let stage = 'file';
        try {
            const fileId = await this.manifest.createFile(deltaFileName, blob);
            this.manifest.setFileId(deltaFileName, fileId);

            stage = 'manifest';
            // Update manifest
            this.manifest.addDelta(docName, deltaId);

            // CRITICAL: Save manifest immediately after adding delta
            // This ensures the delta is recorded even if subsequent operations fail
            await this.manifest.save();

            this.confirmUploadRecovery(scope, docName, 'delta');

            // Our uploaded delta is already present locally; any concurrently
            // discovered remote delta still requires a later pull.
            const applied = this.appliedDeltaIds.get(docName) ?? new Set<string>();
            applied.add(deltaId);
            this.appliedDeltaIds.set(docName, applied);

            // Only clear the exact batch we uploaded after the manifest is persisted.
            // New updates can arrive while the upload is in flight and must stay queued.
            this.clearUploadedPendingPrefix(docName, uploadedBatch);

            this.updatePendingState();

            this.log(`push: delta ${deltaId} for ${docName}`, { bytes: mergedDelta.length });
            return;
        } catch (error) {
            // Preserve pending deltas so they retry on next sync
            console.error(`[${this.providerDetails.logPrefix}] Failed to push delta for ${docName}, will retry on next sync`, error);
            if (isCloudAuthorizationError(error) || isCloudTransportDisabledError(error)) throw error;
            const message = `TaskTime Pro could not upload a ${this.providerDetails.shortName} delta update (${stage}, ${syncFailureCategory(error)})`;
            this.captureIncident({
                incidentKey: 'delta_upload_failed',
                trackRecovery: ref => scope.set(`delta:${docName}`, ref),
                message,
                error,
                context: {
                    stage,
                    docName,
                    queuedUpdates: uploadedBatch.length,
                },
            });
            throw new ReportedUploadError(message, error);
        }
    }

    /**
     * Push full state for initial sync
     */
    private async pushFullState(docName: DocName, doc: Y.Doc, clearDeltas: boolean = false): Promise<void> {
        // Refresh stale in-memory manifest before replacing base state so lazy
        // docs created/updated by another device are always discovered and merged.
        if (
            typeof this.manifest.hasManifestChanged === 'function'
            && typeof this.manifest.reload === 'function'
            && await this.manifest.hasManifestChanged()
        ) {
            await this.manifest.reload();
        }

        // Never overwrite an existing remote base state or delete remote deltas
        // without first merging the remote document into local CRDT state.
        const initialManifest = this.manifest.getManifest?.()?.documents[docName];
        if (
            initialManifest
            && (initialManifest.stateVersion > 0 || initialManifest.deltas.length > 0)
            && !this.isRemoteDocumentReady(docName)
        ) {
            this.log(`push: merging unpulled remote state before full-state upload for ${docName}`);
            await this.pullDoc(docName, doc);
        }

        const fullState = encodeStateAsUpdate(doc);
        if (fullState.length === 0) return; // Empty doc

        const docManifest = this.manifest.ensureDocManifest(docName);
        const stateFileName = docManifest.stateFile;

        const blob = new Blob([fullState.slice().buffer], { type: 'application/octet-stream' });

        const scope = this.uploadFailures;
        let stage = 'file';
        try {
            const uploadedModifiedTime = await this.uploadFileWithRecovery(stateFileName, blob);

            stage = 'manifest';
            const nextStateVersion = docManifest.stateVersion + 1;
            const deltaFileNamesToDelete = clearDeltas
                ? docManifest.deltas.map((delta) => `tasktime-yjs-${docName}-delta-${delta.id}.bin`)
                : [];

            const manifestPatch: Partial<DocManifest> = {
                stateVersion: nextStateVersion,
                lastCompaction: new Date().toISOString(),
                ...(uploadedModifiedTime ? { stateModifiedTime: uploadedModifiedTime } : {}),
                ...(clearDeltas && docManifest.deltas.length > 0 ? { deltas: [] } : {}),
            };
            this.manifest.updateDocManifest(docName, manifestPatch);

            // CRITICAL: Always save manifest after state upload succeeds
            await this.manifest.save();

            this.confirmUploadRecovery(scope, docName, 'full_state');
            this.confirmUploadRecovery(scope, docName, 'delta');

            const postSaveDoc = this.manifest.getDocManifest?.(docName);
            const postSaveMatchesUpload = !uploadedModifiedTime
                || !postSaveDoc?.stateModifiedTime
                || postSaveDoc.stateModifiedTime === uploadedModifiedTime;

            if (postSaveMatchesUpload) {
                for (const deltaFileName of deltaFileNamesToDelete) {
                    try {
                        await this.manifest.deleteFileByName(deltaFileName);
                    } catch (deleteError) {
                        console.warn(`[${this.providerDetails.logPrefix}] Could not delete compacted delta ${deltaFileName}:`, deleteError);
                    }
                }
            }

            const appliedVersion = postSaveMatchesUpload
                ? (postSaveDoc?.stateVersion ?? nextStateVersion)
                : nextStateVersion;
            this.appliedStateVersions.set(docName, appliedVersion);
            if (clearDeltas && postSaveMatchesUpload) this.appliedDeltaIds.set(docName, new Set());
            this.log(`push: full state for ${docName}`, { bytes: fullState.length, version: appliedVersion });

            this.updatePendingState();
            return;
        } catch (error) {
            console.error(`[${this.providerDetails.logPrefix}] Failed to push full state for ${docName}, will retry`, error);
            if (isCloudAuthorizationError(error) || isCloudTransportDisabledError(error)) throw error;
            const message = `TaskTime Pro could not upload a full ${this.providerDetails.shortName} document state (${stage}, ${syncFailureCategory(error)})`;
            this.captureIncident({
                incidentKey: 'full_state_upload_failed',
                trackRecovery: ref => scope.set(`full_state:${docName}`, ref),
                message,
                error,
                context: {
                    stage,
                    clearDeltas,
                    docName,
                    bytes: fullState.length,
                },
            });
            throw new ReportedUploadError(message, error);
        }
    }

    // =========================================================================
    // Compaction
    // =========================================================================

    /**
     * Compact deltas into base state
     */
    private async compactDoc(docName: DocName, doc: Y.Doc): Promise<void> {
        console.log(`[${this.providerDetails.logPrefix}] Compacting ${docName}...`);

        if (
            typeof this.manifest.hasManifestChanged === 'function'
            && typeof this.manifest.reload === 'function'
            && await this.manifest.hasManifestChanged()
        ) {
            await this.manifest.reload();
        }

        const initialManifest = this.manifest.getManifest?.()?.documents[docName];
        if (
            initialManifest
            && (initialManifest.stateVersion > 0 || initialManifest.deltas.length > 0)
            && !this.isRemoteDocumentReady(docName)
        ) {
            this.log(`compact: merging unpulled remote state before compacting ${docName}`);
            await this.pullDoc(docName, doc);
        }

        const docManifest = this.manifest.getDocManifest(docName);
        if (!docManifest) return;

        const deltasToRemove = docManifest.deltas.length;
        const deltaFileNamesToDelete = docManifest.deltas.map((delta) => `tasktime-yjs-${docName}-delta-${delta.id}.bin`);

        // Get full current state
        const fullState = encodeStateAsUpdate(doc);

        // Upload new base state
        const stateFileName = docManifest.stateFile;
        const blob = new Blob([fullState.slice().buffer], { type: 'application/octet-stream' });

        const previousStateVersion = docManifest.stateVersion;
        const uploadedModifiedTime = await this.uploadFileWithRecovery(stateFileName, blob);

        // Save the manifest before deleting old files so remote readers never see references to deleted deltas.
        this.manifest.clearDeltas(docName, uploadedModifiedTime);
        await this.manifest.save();

        const postSaveDoc = this.manifest.getDocManifest?.(docName);
        const postSaveMatchesUpload = !uploadedModifiedTime
            || !postSaveDoc?.stateModifiedTime
            || postSaveDoc.stateModifiedTime === uploadedModifiedTime;

        if (postSaveMatchesUpload) {
            for (const deltaFileName of deltaFileNamesToDelete) {
                try {
                    await this.manifest.deleteFileByName(deltaFileName);
                } catch (deleteError) {
                    console.warn(`[${this.providerDetails.logPrefix}] Could not delete compacted delta ${deltaFileName}:`, deleteError);
                }
            }
        }

        // Update local tracking - only advance to postSaveDoc.stateVersion if
        // another writer did not concurrently replace the base state file.
        const nextVersion = previousStateVersion + 1;
        const newVersion = postSaveMatchesUpload
            ? (postSaveDoc?.stateVersion ?? nextVersion)
            : nextVersion;
        this.appliedStateVersions.set(docName, newVersion);
        if (postSaveMatchesUpload) {
            this.appliedDeltaIds.set(docName, new Set());
        }
        this.log(`compact: ${docName}`, { bytes: fullState.length, deltasRemoved: deltasToRemove, version: newVersion });
    }

    // =========================================================================
    // Document Subscriptions
    // =========================================================================

    /**
     * Subscribe to document updates for automatic sync
     */
    subscribeToDoc(docName: DocName): void {
        const doc = this.docManager.getDocSync(docName);
        if (!doc || this.docUpdateHandlers.has(docName)) return;

        const handler: DocUpdateHandler = (...args) => {
            const [update, origin] = args;

            if (!(update instanceof Uint8Array)) {
                return;
            }

            if (origin === 'remote') return; // Don't re-sync remote updates

            // Queue delta for upload
            if (!this.pendingDeltas.has(docName)) {
                this.pendingDeltas.set(docName, []);
            }
            this.pendingDeltas.get(docName)!.push(update);

            this.log('doc update queued', { docName, pending: this.pendingDeltas.get(docName)?.length });

            // Persist that we have pending changes (survives page refresh)
            markPendingChanges(docName, this.persistenceScope);

            this.updatePendingState();

            if (origin === PROJECT_NOTES_LOCAL_SAVE_ORIGIN) {
                // Notes are committed locally on every editor update. In automatic
                // modes, wait for a natural typing pause before using the normal
                // sync pipeline so they reach other devices without one request
                // per keystroke. Manual mode still remains fully user-controlled.
                this.log('scheduleSync: project notes queued for debounced automatic sync', { docName });
                this.scheduleSync(PROJECT_NOTES_SYNC_DEBOUNCE_MS);
                return;
            }

            // Debounce sync
            this.scheduleSync();
        };

        doc.on('update', handler);
        this.docUpdateHandlers.set(docName, handler);
        this.log(`subscribe: ${docName}`);
    }

    /**
     * Unsubscribe from a document
     */
    unsubscribeFromDoc(docName: DocName): void {
        const handler = this.docUpdateHandlers.get(docName);
        if (!handler) return;

        const doc = this.docManager.getDocSync(docName);
        if (doc) {
            doc.off('update', handler);
        }
        this.docUpdateHandlers.delete(docName);
    }

    /**
     * Schedule a debounced sync
     */
    private scheduleSync(debounceMs: number = SYNC_DEBOUNCE_MS): void {
        if (!this.connected || this.connecting) return;

        if (this.syncMode === 'manual') {
            this.log('scheduleSync: manual mode, skipping');
            return;
        }

        if (this.syncDebounceTimer) {
            clearTimeout(this.syncDebounceTimer);
        }

        const allowPull = this.syncMode === 'sync';

        this.syncDebounceTimer = setTimeout(() => {
            this.syncDebounceTimer = null;
            this.sync(false, { allowPull }).catch(console.error);
        }, debounceMs);

        this.log('scheduleSync: debounced', { allowPull, debounceMs });
    }

    // =========================================================================
    // State Management
    // =========================================================================

    /**
     * Get current sync state
     */
    getState(): SyncState {
        return this.syncState;
    }

    /**
     * Get current sync phase
     */
    getPhase(): SyncPhase {
        return this.syncPhase;
    }

    /**
     * Set sync state and notify listeners
     */
    private setState(state: SyncState): void {
        this.syncState = state;
        if (state === 'error') {
            this.setPhase('error');
        }
        for (const callback of this.stateListeners) {
            callback(state);
        }
    }

    /**
     * Set sync phase and notify listeners
     */
    private setPhase(phase: SyncPhase): void {
        this.syncPhase = phase;
        for (const callback of this.phaseListeners) {
            callback(phase);
        }
    }

    /**
     * Subscribe to sync state changes
     */
    onStateChange(callback: (state: SyncState) => void): () => void {
        this.stateListeners.add(callback);
        return () => this.stateListeners.delete(callback);
    }

    /**
     * Subscribe to sync phase changes
     */
    onPhaseChange(callback: (phase: SyncPhase) => void): () => void {
        this.phaseListeners.add(callback);
        return () => this.phaseListeners.delete(callback);
    }

    /**
     * Subscribe to pending change updates
     */
    onPendingChange(callback: (hasPending: boolean) => void): () => void {
        this.pendingChangeListeners.add(callback);
        return () => this.pendingChangeListeners.delete(callback);
    }

    /**
     * Update access token (for token refresh)
     */
    updateAccessToken(token: string): void {
        this.accessToken = token;
        this.manifest.updateAccessToken(token);
        this.log('token updated');
    }

    /**
     * Update session ID (for Worker mode)
     */
    updateSessionId(sessionId: string | null): void {
        if (this.sessionId !== sessionId) this.uploadFailures = new Map();
        this.sessionId = sessionId;
        this.manifest.updateSessionId(sessionId);
        this.log('session updated');
    }

    // =========================================================================
    // On-demand Document Sync
    // =========================================================================

    /**
     * Subscribe a newly loaded document to sync
     * Call this when loading an on-demand document (archived tasks, year entries)
     */
    async syncAndSubscribeDoc(
        docName: DocName,
        options: { allowPull?: boolean; ignoreCallbackFailure?: boolean } = {},
    ): Promise<void> {
        if (!this.connected || this.autoSyncPausedAfterWipe) return;

        // Capture edits even when the initial pull/upload fails or waits for a
        // different writer. Failed cloud work must not detach local tracking.
        this.subscribeToDoc(docName);
        if (!this.isOnline() || (this.syncMode === 'manual' && options.allowPull !== true)) return;

        if (this.syncCompleteCallbackActive) {
            const pending = this.callbackDocTail.then(() => this.syncAndSubscribeDocInner(docName, options));
            this.callbackDocTail = pending.catch(error => {
                if (!options.ignoreCallbackFailure) {
                    this.callbackDocError ??= error;
                }
            });
            return pending;
        }

        await withSyncLock(
            () => this.queueSyncWork(() => this.syncAndSubscribeDocInner(docName, options)),
            true,
        );
    }

    private async syncAndSubscribeDocInner(docName: DocName, options: { allowPull?: boolean }): Promise<void> {
        if (!this.connected || this.autoSyncPausedAfterWipe) return;

        // Lazy document loads can be triggered by navigation while offline. They
        // must remain available locally without attempting manifest, pull, or
        // push work; the normal online/reconnect flow will reconcile later.
        if (!this.isOnline()) {
            this.subscribeToDoc(docName);
            return;
        }

        if (this.syncMode === 'manual' && options.allowPull !== true) {
            this.subscribeToDoc(docName);
            return;
        }

        if (!this.manifest.getManifest()) {
            if (!this.isOnline()) {
                this.subscribeToDoc(docName);
                return;
            }

            await this.manifest.load();
            await this.assertWorkspaceBindingAllowsSync();
            this.log('syncAndSubscribeDoc: manifest loaded');
        }

        // Sync the document silently (don't show global "Fetching updates" for on-demand loads)
        const shouldPull = options.allowPull ?? (this.syncMode === 'sync');
        // Exact recovery evidence for a document loaded after the main pass
        // began still requires a full-state upload. Do not let the initial
        // loaded-document snapshot strand that local work.
        this.promotePersistedLocalChangesToFullState([docName]);
        await this.syncDoc(docName, shouldPull, true);

        // Subscribe to future updates
        this.subscribeToDoc(docName);

        // Save manifest only if it was modified
        if (this.manifest.isDirty() && !this.syncCompleteCallbackActive) {
            await this.manifest.save();
        }

        // Remove only this document's durable recovery marker after both its
        // data and any manifest update succeeded. A newly queued in-memory
        // update keeps the marker intact for the next pass.
        if (!this.getInMemoryPendingDocNames().includes(docName)) {
            markPendingDocsSynced([docName], this.persistenceScope);
        }
        if (!this.isSyncing) this.validateSettledRemoteState();
        this.updatePendingState();
    }

    /**
     * Get available entry years from manifest
     */
    getEntryYears(): number[] {
        return this.manifest.getEntryYears();
    }
}

/** Google-compatible facade retained for existing imports and consumers. */
export class YjsDriveProvider extends YjsCloudSyncProvider {}
