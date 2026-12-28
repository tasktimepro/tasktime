/**
 * YjsStore - Main store class for Yjs-based state management
 *
 * Sync contract source of truth: ../../components/sync/README.md
 * 
 * This is the central store that manages all Yjs documents and provides
 * access to collections. It handles:
 * - Core document initialization
 * - On-demand document loading for archived data
 * - Automatic archival of old entries
 * - Google Drive sync integration
 */

import * as Y from 'yjs';
import { YjsDocManager } from './YjsDocManager';
import {
    YjsCloudSyncProvider,
    YjsDriveProvider,
    type CloudSyncConnectionOptions,
    type CloudSyncLockPermit,
    type DriveConnectionOptions,
    withCloudSyncExclusiveLock,
} from './providers/CloudSyncProvider';
import { BackupManager, CloudBackupManager } from './providers/BackupManager';
import type { BackupInfo } from './providers/BackupManager';
import type { CloudManifestManager } from './providers/ManifestManager';
import { normalizeInvoiceForSync, normalizeInvoiceRecord } from '@/utils/invoiceUtils';
import { createBackupPayload, validateBackupImportPayload, type BackupImportPayload, type BackupPayload } from '@/utils/backupData';
import { parseStoredDate, toStorageDate } from '@/utils/dateUtils';
import { getTaskIdsWithDescendants } from '@/utils/taskUtils';
import { generateId } from '@/utils/idUtils';
import { readEntity, objectToYMap, collectEntities, forEachEntity, updateEntityFields } from './entityUtils';
import { collectValidatedEntities, validateCollectionEntity } from './validation';
import {
    clearSyncPersistence,
    getDisconnectedDirtyDocNames,
    setDisconnectedDirtyDocNames,
    DEFAULT_GOOGLE_SYNC_SCOPE,
    type SyncPersistenceScope,
} from '@/utils/syncPersistence';
import {
    clearRestoreJournal,
    readRestoreJournal,
    writeRestoreJournal,
    type RestoreJournalRecord,
} from './restoreJournal';
import { clearCloudWorkspaceId } from './cloudTransferJournal';
import type {
    BusinessBrandAsset,
    DocName,
    SyncState,
    SyncPhase,
    DriveSyncMode,
    AutoSyncMode,
    Project,
    Task,
    TimeEntry,
    Invoice,
    Client,
    BusinessInfo,
    InvoiceTemplate,
    EmailTemplate,
    PaymentMethod,
    Expense,
    ExpenseCategory,
    ExpenseRecurrence,
    Preferences,
    MultiTimerState,
    TaxReturnPeriod,
    PlannerAttachment,
    DailyGoal,
    ArchiveTransition,
} from './types';
import type { InvoiceFinalizationApplicationPlan } from '@/domain/invoices/invoiceFinalizationApplication';
import {
    buildInvoiceSourceReleaseApplication,
    type InvoiceUndoApplicationPlan,
} from '@/domain/invoices/invoiceUndoApplication';
import {
    getInvoiceCancellationBlockReason,
    type InvoiceCancellationApplicationPlan,
} from '@/domain/invoices/invoiceCancellation';
import {
    createInvoiceCancellationOperation,
    createInvoiceFinalizationOperation,
    createInvoiceUndoOperation,
    isInvoiceBillingOperation,
    type InvoiceBillingOperation,
    type InvoiceBillingOperationPhase,
    type InvoiceCancellationOperation,
} from '@/domain/invoices/invoiceBillingOperation';

const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;

export interface CloudTransferDocumentSnapshot {
    docName: DocName;
    update: Uint8Array;
    stateVector: Uint8Array;
}

export interface CloudTransferWorkspaceSnapshot {
    documents: CloudTransferDocumentSnapshot[];
    portableBackup: BackupPayload;
}

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
    return left.byteLength === right.byteLength
        && left.every((value, index) => value === right[index]);
}

type DocUpdateHandler = (...args: unknown[]) => void;
type ArchiveEntity = Task | TimeEntry | Invoice | Expense;

function readArchiveTransition(entity: ArchiveEntity | null): ArchiveTransition | null {
    const transition = entity?._archiveTransition;

    if (
        !transition
        || typeof transition.operationId !== 'string'
        || typeof transition.targetDoc !== 'string'
        || !Number.isFinite(transition.changedAt)
    ) {
        return null;
    }

    return transition;
}

function compareArchiveTransitions(left: ArchiveTransition, right: ArchiveTransition): number {
    if (left.changedAt !== right.changedAt) {
        return left.changedAt - right.changedAt;
    }

    return left.operationId.localeCompare(right.operationId);
}

function entityFreshness(entity: ArchiveEntity | null): number {
    if (!entity) return Number.NEGATIVE_INFINITY;

    const timestamps = entity as ArchiveEntity & { updatedAt?: number; createdAt?: number };

    // Compare real content timestamps only; archive-move changedAt is used only
    // as a secondary tie-breaker when content timestamps are equal or absent.
    return Math.max(
        Number.isFinite(timestamps.updatedAt) ? timestamps.updatedAt! : Number.NEGATIVE_INFINITY,
        Number.isFinite(timestamps.createdAt) ? timestamps.createdAt! : Number.NEGATIVE_INFINITY,
    );
}

function chooseFreshestEntity<T extends ArchiveEntity>(active: T, archived: T): T {
    const activeFreshness = entityFreshness(active);
    const archivedFreshness = entityFreshness(archived);
    if (activeFreshness !== archivedFreshness) {
        return activeFreshness > archivedFreshness ? active : archived;
    }

    const activeTransitionAt = readArchiveTransition(active)?.changedAt ?? Number.NEGATIVE_INFINITY;
    const archivedTransitionAt = readArchiveTransition(archived)?.changedAt ?? Number.NEGATIVE_INFINITY;
    return activeTransitionAt > archivedTransitionAt ? active : archived;
}

function areRecordsEquivalent(
    left: Record<string, unknown> | null | undefined,
    right: Record<string, unknown> | null | undefined,
): boolean {
    if (!left || !right) return left === right;

    const leftKeys = Object.keys(left).filter((key) => left[key] !== undefined);
    const rightKeys = Object.keys(right).filter((key) => right[key] !== undefined);

    return leftKeys.length === rightKeys.length
        && leftKeys.every((key) => (
            Object.prototype.hasOwnProperty.call(right, key)
            && JSON.stringify(left[key]) === JSON.stringify(right[key])
        ));
}

export class YjsStore {

    private docManager: YjsDocManager;
    private driveProvider: YjsCloudSyncProvider | null = null;
    private activeCloudProviderId: SyncPersistenceScope['provider'] | null = null;
    private activeSyncScope: SyncPersistenceScope = { ...DEFAULT_GOOGLE_SYNC_SCOPE };
    private backupManager: CloudBackupManager | null = null;
    private _isReady: boolean = false;
    private driveSyncMode: DriveSyncMode = 'manual';

    // Core docs (always loaded after init)
    private _coreDoc: Y.Doc | null = null;
    private _activeEntriesDoc: Y.Doc | null = null;

    // On-demand docs (lazy loaded)
    private _archivedTasksDoc: Y.Doc | null = null;
    private _archivedInvoicesDoc: Y.Doc | null = null;
    private _archivedExpensesDoc: Y.Doc | null = null;
    private _lazyDocLoads: Map<DocName, Promise<Y.Doc>> = new Map();
    private _lazyDocsSynced: Set<DocName> = new Set();
    private _yearDocLoadListeners: Set<(year: number) => void> = new Set();
    private _autoArchivalPending: boolean = false;
    private externalResetListeners: Set<() => void> = new Set();
    private disconnectedDirtyDocs: Set<DocName>;
    private disconnectedDirtyDocHandlers: Map<DocName, DocUpdateHandler> = new Map();

    constructor() {
        this.docManager = new YjsDocManager();
        this.disconnectedDirtyDocs = this.readDisconnectedDirtyDocs();
        this.docManager.onExternalDatabaseDeletion?.(() => {
            this.driveProvider?.disconnect();
            this.driveProvider = null;
            this.backupManager = null;
            this.activeCloudProviderId = null;
            this._coreDoc = null;
            this._activeEntriesDoc = null;
            this._archivedTasksDoc = null;
            this._archivedInvoicesDoc = null;
            this._archivedExpensesDoc = null;
            this._lazyDocLoads.clear();
            this._lazyDocsSynced.clear();
            this.disconnectedDirtyDocHandlers.clear();
            this._isReady = false;
            for (const listener of this.externalResetListeners) {
                listener();
            }
        });
    }

    onExternalDatabaseDeletion(callback: () => void): () => void {
        this.externalResetListeners.add(callback);
        return () => this.externalResetListeners.delete(callback);
    }

    // =========================================================================
    // Initialization
    // =========================================================================

    /**
     * Initialize core documents (must be called on app start)
     */
    async initialize(options: { skipRestoreRecovery?: boolean; deferAutoArchive?: boolean } = {}): Promise<void> {
        console.log('[YjsStore] Initializing...');

        if (!options.skipRestoreRecovery) {
            const restoreJournal = await readRestoreJournal();

            if (restoreJournal) {
                await this.recoverInterruptedRestore(restoreJournal);
                return;
            }
        }

        // Load always-needed documents
        this._coreDoc = await this.docManager.getDoc('core');
        this._activeEntriesDoc = await this.docManager.getDoc('entries-active');

        this.trackDocForDisconnectedChanges('core', this._coreDoc);
        this.trackDocForDisconnectedChanges('entries-active', this._activeEntriesDoc);

        this.normalizePersistedInvoiceMap(this._coreDoc.getMap('invoices'));

        // Defer automatic archival until after initial cloud sync settles when
        // requested so local startup never deletes active records before remote
        // edits on other devices have been merged.
        if (options.deferAutoArchive) {
            this._autoArchivalPending = true;
        } else {
            this._autoArchivalPending = false;
            await this.runAutomaticArchival();
        }

        // Clean up planner attachments referencing deleted projects/clients
        this.cleanupOrphanedPlannerAttachments();

        this._isReady = true;

        try {
            await this.reconcileInvoiceBillingOperations({ includeCompleted: false });
        } catch (error) {
            console.error('[YjsStore] Pending invoice billing reconciliation error:', error);
        }

        console.log('[YjsStore] Initialized');
    }

    /** Run age-based automatic archival (safe to invoke after initial cloud sync). */
    async runAutomaticArchival(): Promise<void> {
        if (!this._coreDoc || !this._activeEntriesDoc) return;
        this._autoArchivalPending = false;
        await this.archiveOldEntries();
        await this.archiveOldInvoices();
        await this.archiveOldExpenses();
    }

    get isReady(): boolean {
        return this._isReady;
    }

    /** Loaded document placements used by complete workspace mutations. */
    getLoadedDocuments(): Y.Doc[] {
        return this.docManager.getLoadedDocs().map(name => this.docManager.getDocSync(name)!);
    }

    /** Wait for pending local document writes before acknowledging a mutation. */
    async flushPersistence(): Promise<void> {
        await this.docManager.flushPersistence();
    }

    /** Known cloud history must be present before an explicit cascade can plan it. */
    assertWorkspaceDeletionReady(): void {
        if (this.driveProvider && !this.driveProvider.isWorkspaceHistoryReady()) {
            throw new Error('Cloud history is not fully loaded. Use Sync Now, then review and retry the deletion.');
        }
    }

    // =========================================================================
    // Core Doc Accessors (Always Available After Init)
    // =========================================================================

    get projects(): Y.Map<string, Project> {
        this.assertReady();
        return this._coreDoc!.getMap('projects');
    }

    /**
     * Active (non-archived) tasks - always loaded
     */
    get tasks(): Y.Map<string, Task> {
        this.assertReady();
        return this._coreDoc!.getMap('tasks');
    }

    get clients(): Y.Map<string, Client> {
        this.assertReady();
        return this._coreDoc!.getMap('clients');
    }

    get businessInfos(): Y.Map<string, BusinessInfo> {
        this.assertReady();
        return this._coreDoc!.getMap('businessInfos');
    }

    get businessBrandAssets(): Y.Map<string, BusinessBrandAsset> {
        this.assertReady();
        return this._coreDoc!.getMap('businessBrandAssets');
    }

    get invoiceTemplates(): Y.Map<string, InvoiceTemplate> {
        this.assertReady();
        return this._coreDoc!.getMap('invoiceTemplates');
    }

    get emailTemplates(): Y.Map<string, EmailTemplate> {
        this.assertReady();
        return this._coreDoc!.getMap('emailTemplates');
    }

    get paymentMethods(): Y.Map<string, PaymentMethod> {
        this.assertReady();
        return this._coreDoc!.getMap('paymentMethods');
    }

    get expenseCategories(): Y.Map<string, ExpenseCategory> {
        this.assertReady();
        return this._coreDoc!.getMap('expenseCategories');
    }

    get taxReturnPeriods(): Y.Map<string, TaxReturnPeriod> {
        this.assertReady();
        return this._coreDoc!.getMap('taxReturnPeriods');
    }

    get expenses(): Y.Map<string, Expense> {
        this.assertReady();
        return this._coreDoc!.getMap('expenses');
    }

    get expenseRecurrences(): Y.Map<string, ExpenseRecurrence> {
        this.assertReady();
        return this._coreDoc!.getMap('expenseRecurrences');
    }

    get preferences(): Y.Map<string, Preferences[keyof Preferences]> {
        this.assertReady();
        return this._coreDoc!.getMap('preferences');
    }

    get timers(): Y.Map<string, MultiTimerState> {
        this.assertReady();
        return this._coreDoc!.getMap('timers');
    }

    get plannerAttachments(): Y.Map<string, PlannerAttachment> {
        this.assertReady();
        return this._coreDoc!.getMap('plannerAttachments');
    }

    get dailyGoals(): Y.Map<string, DailyGoal> {
        this.assertReady();
        return this._coreDoc!.getMap('dailyGoals');
    }

    /**
     * Get the core document for transactions
     */
    get coreDoc(): Y.Doc {
        this.assertReady();
        return this._coreDoc!;
    }

    /**
     * Get the active entries document for transactions
     */
    get activeEntriesDoc(): Y.Doc {
        this.assertReady();
        return this._activeEntriesDoc!;
    }

    /**
     * Active invoices (unpaid + current year paid) - always in core
     */
    get invoices(): Y.Map<string, Invoice> {
        this.assertReady();
        return this._coreDoc!.getMap('invoices');
    }

    /** Durable cross-document invoice finalization and undo journal. */
    get invoiceBillingOperations(): Y.Map<string, InvoiceBillingOperation> {
        this.assertReady();
        return this._coreDoc!.getMap('invoiceBillingOperations');
    }

    /**
     * Active time entries (last 90 days) - always loaded
     */
    get activeTimeEntries(): Y.Map<string, TimeEntry> {
        this.assertReady();
        return this._activeEntriesDoc!.getMap('timeEntries');
    }

    // =========================================================================
    // Archived Tasks (On-Demand)
    // =========================================================================

    private async loadLazyDoc(
        docName: DocName,
        options: { allowPullFromDrive?: boolean; ignoreCallbackFailure?: boolean } = {},
    ): Promise<Y.Doc> {
        const syncDocIfNeeded = async (doc: Y.Doc): Promise<void> => {
            this.trackDocForDisconnectedChanges(docName, doc);
            if (!this.driveProvider?.isConnected()) return;

            const alreadySynced = this._lazyDocsSynced.has(docName);
            const remoteNotReady = this.driveProvider.isRemoteDocumentReady?.(docName) === false;
            const needsSync = !alreadySynced || (options.allowPullFromDrive === true && remoteNotReady);
            if (!needsSync) return;

            if (this.isDisconnectedDirtyDoc(docName)) {
                this.driveProvider.markDocsForFullStateUpload([docName]);
            }

            await this.driveProvider.syncAndSubscribeDoc(
                docName,
                options.allowPullFromDrive || options.ignoreCallbackFailure
                    ? {
                        ...(options.allowPullFromDrive ? { allowPull: true } : {}),
                        ...(options.ignoreCallbackFailure ? { ignoreCallbackFailure: true } : {}),
                    }
                    : undefined,
            );

            if (this.driveProvider.isRemoteDocumentReady?.(docName) !== false) {
                this._lazyDocsSynced.add(docName);
            }
            if (this.driveSyncMode !== 'manual' && this.canClearDisconnectedDirtyDocsAfterSync()) {
                this.clearDisconnectedDirtyDocs([docName]);
            }
        };

        const existingPromise = this._lazyDocLoads.get(docName);
        if (existingPromise) {
            const doc = await existingPromise;
            if (options.allowPullFromDrive) {
                await syncDocIfNeeded(doc);
            }
            return doc;
        }

        const existingDoc = this.docManager.getDocSync(docName);
        if (existingDoc) {
            const syncPromise = (async () => {
                await syncDocIfNeeded(existingDoc);
                return existingDoc;
            })();
            this._lazyDocLoads.set(docName, syncPromise);
            try {
                return await syncPromise;
            } finally {
                if (this._lazyDocLoads.get(docName) === syncPromise) {
                    this._lazyDocLoads.delete(docName);
                }
            }
        }

        const loadPromise = (async () => {
            const doc = await this.docManager.getDoc(docName);
            await syncDocIfNeeded(doc);
            return doc;
        })();
        this._lazyDocLoads.set(docName, loadPromise);
        try {
            return await loadPromise;
        } finally {
            if (this._lazyDocLoads.get(docName) === loadPromise) {
                this._lazyDocLoads.delete(docName);
            }
        }
    }

    /**
     * Load archived tasks document (on-demand)
     * Call this when user views a project that has archived tasks
     */
    async loadArchivedTasks(
        options: { allowPullFromDrive?: boolean; ignoreCallbackFailure?: boolean } = {},
    ): Promise<Y.Map<string, Task>> {
        this._archivedTasksDoc = await this.loadLazyDoc('tasks-archived', options);

        const archivedMap = this._archivedTasksDoc.getMap<Task>('tasks');
        this.reconcileTaskArchiveTransitions(archivedMap);
        return archivedMap;
    }

    /**
     * Check if archived tasks are loaded
     */
    get archivedTasksLoaded(): boolean {
        return this._archivedTasksDoc !== null;
    }

    /**
     * Get archived tasks synchronously (only if loaded)
     */
    get archivedTasks(): Y.Map<string, Task> | null {
        return this._archivedTasksDoc?.getMap('tasks') ?? null;
    }

    /**
     * Get all tasks (active + archived) for lifetime stats
     * Loads archived doc if not already loaded
     */
    async getAllTasks(
        options: { allowPullFromDrive?: boolean; ignoreCallbackFailure?: boolean } = {},
    ): Promise<Task[]> {
        // Load and reconcile archives before reading active records so
        // resolved cross-doc duplicates are never emitted twice.
        const archivedMap = await this.loadArchivedTasks(options);
        const byId = new Map<string, Task>();

        for (const task of collectEntities<Task>(this.tasks as any)) {
            byId.set(task.id, task);
        }

        for (const task of collectEntities<Task>(archivedMap as any)) {
            if (!byId.has(task.id)) {
                byId.set(task.id, task);
            }
        }

        return Array.from(byId.values());
    }

    async getAllExpenses(
        options: { allowPullFromDrive?: boolean; ignoreCallbackFailure?: boolean } = {},
    ): Promise<Expense[]> {
        const archivedMap = await this.loadArchivedExpenses(options);
        const byId = new Map<string, Expense>();

        for (const expense of collectEntities<Expense>(this.expenses as any)) {
            byId.set(expense.id, expense);
        }

        for (const expense of collectEntities<Expense>(archivedMap as any)) {
            if (!byId.has(expense.id)) {
                byId.set(expense.id, expense);
            }
        }

        return Array.from(byId.values());
    }

    // =========================================================================
    // Archived Expenses (On-Demand)
    // =========================================================================

    /**
     * Load archived expenses document (on-demand)
     */
    async loadArchivedExpenses(
        options: { allowPullFromDrive?: boolean; ignoreCallbackFailure?: boolean } = {},
    ): Promise<Y.Map<string, Expense>> {
        this._archivedExpensesDoc = await this.loadLazyDoc('expenses-archived', options);

        const archivedMap = this._archivedExpensesDoc.getMap<Expense>('expenses');
        this.reconcileExpenseArchives(archivedMap);
        return archivedMap;
    }

    /**
     * Check if archived expenses are loaded
     */
    get archivedExpensesLoaded(): boolean {
        return this._archivedExpensesDoc !== null;
    }

    /**
     * Get archived expenses synchronously (only if loaded)
     */
    get archivedExpenses(): Y.Map<string, Expense> | null {
        return this._archivedExpensesDoc?.getMap('expenses') ?? null;
    }

    /**
     * Archive a task (move from active to archived doc)
     */
    async archiveTask(taskId: string): Promise<void> {
        const archivedMap = await this.loadArchivedTasks();
        const activeTasks = collectEntities<Task>(this.tasks as any);
        const archivedTasks = collectEntities<Task>(archivedMap as any);
        const taskIdsToArchive = getTaskIdsWithDescendants(taskId, [...activeTasks, ...archivedTasks]);

        if (taskIdsToArchive.length === 0) return;

        const archivedIdSet = new Set(taskIdsToArchive);
        const archivedOnDate = toStorageDate(new Date()) || new Date().toISOString().slice(0, 10);
        const transition: ArchiveTransition = {
            operationId: generateId(),
            targetDoc: 'tasks-archived',
            changedAt: Date.now(),
        };

        const tasksToMove: Task[] = [];
        taskIdsToArchive.forEach((candidateTaskId) => {
            const task = readEntity<Task>(this.tasks.get(candidateTaskId));
            if (task) {
                tasksToMove.push(task);
            }
        });

        const matchingTimerKeys: string[] = [];
        for (const [timerKey, rawTimer] of this.timers.entries()) {
            const timer = readEntity<MultiTimerState>(rawTimer);
            if (timer && archivedIdSet.has(timer.taskId)) {
                matchingTimerKeys.push(timerKey);
            }
        }

        if (tasksToMove.length > 0) {
            this._archivedTasksDoc!.transact(() => {
                tasksToMove.forEach((task) => {
                    const entityMap = objectToYMap({
                        ...task,
                        archived: true,
                        archivedOnDate,
                        _archiveTransition: transition,
                    } as unknown as Record<string, unknown>);
                    (archivedMap as any).set(task.id, entityMap);
                });
            });
        }

        if (tasksToMove.length > 0 || matchingTimerKeys.length > 0) {
            this._coreDoc!.transact(() => {
                matchingTimerKeys.forEach((timerKey) => {
                    this.timers.delete(timerKey);
                });
                tasksToMove.forEach((task) => {
                    this.tasks.delete(task.id);
                });
            });
        }

        console.log(`[YjsStore] Archived task subtree ${taskId} (${taskIdsToArchive.length} task(s))`);
    }

    /**
     * Unarchive a task (move from archived to active doc, or clear legacy archived flag in core)
     */
    async unarchiveTask(taskId: string): Promise<void> {
        const archivedMap = await this.loadArchivedTasks();
        const activeTasks = collectEntities<Task>(this.tasks as any);
        const archivedTasks = collectEntities<Task>(archivedMap as any);
        const taskIdsToUnarchive = getTaskIdsWithDescendants(taskId, [...activeTasks, ...archivedTasks]);

        if (taskIdsToUnarchive.length === 0) return;

        const now = Date.now();
        const transition: ArchiveTransition = {
            operationId: generateId(),
            targetDoc: 'core',
            changedAt: now,
        };

        const archivedToRestore: Task[] = [];
        const legacyCoreArchivedIds: string[] = [];
        taskIdsToUnarchive.forEach((candidateTaskId) => {
            const archivedTask = readEntity<Task>(archivedMap.get(candidateTaskId));
            if (archivedTask) {
                archivedToRestore.push(archivedTask);
                return;
            }
            const activeTask = readEntity<Task>(this.tasks.get(candidateTaskId));
            if (activeTask?.archived) {
                legacyCoreArchivedIds.push(candidateTaskId);
            }
        });

        if (archivedToRestore.length > 0 || legacyCoreArchivedIds.length > 0) {
            this._coreDoc!.transact(() => {
                archivedToRestore.forEach((task) => {
                    const entityMap = objectToYMap({
                        ...task,
                        archived: false,
                        archivedOnDate: null,
                        _archiveTransition: transition,
                    } as unknown as Record<string, unknown>);
                    (this.tasks as any).set(task.id, entityMap);
                });
                legacyCoreArchivedIds.forEach((legacyId) => {
                    updateEntityFields(this.tasks as any, legacyId, {
                        archived: false,
                        archivedOnDate: null,
                        updatedAt: now,
                        lastActive: now,
                    });
                });
            });
        }

        if (archivedToRestore.length > 0) {
            this._archivedTasksDoc!.transact(() => {
                archivedToRestore.forEach((task) => {
                    archivedMap.delete(task.id);
                });
            });
        }

        console.log(`[YjsStore] Unarchived task subtree ${taskId} (${taskIdsToUnarchive.length} task(s))`);
    }

    /**
     * Return all currently loaded time-entry documents and their maps (active + loaded year archives).
     */
    getLoadedTimeEntryMaps(): Array<{ docName: DocName; doc: Y.Doc; map: Y.Map<string, TimeEntry> }> {
        const targets: Array<{ docName: DocName; doc: Y.Doc; map: Y.Map<string, TimeEntry> }> = [];

        if (this._activeEntriesDoc) {
            targets.push({
                docName: 'entries-active',
                doc: this._activeEntriesDoc,
                map: this.activeTimeEntries,
            });
        }

        for (const docName of this.docManager.getLoadedDocs()) {
            if (docName.startsWith('entries-') && docName !== 'entries-active') {
                const doc = this.docManager.getDocSync(docName);
                if (doc) {
                    targets.push({
                        docName,
                        doc,
                        map: doc.getMap('timeEntries') as Y.Map<string, TimeEntry>,
                    });
                }
            }
        }

        return targets;
    }

    // =========================================================================
    // Time Entries (Multi-Doc)
    // =========================================================================

    /**
     * Get all time entries from currently loaded documents
     * Note: Only returns entries from loaded docs - call loadEntriesForYear() first if needed
     */
    getAllTimeEntries(): TimeEntry[] {
        const entries: TimeEntry[] = [];

        // Active entries
        entries.push(...collectValidatedEntities<TimeEntry>('timeEntries', this.activeTimeEntries as any, 'loaded active time entries'));

        // Archived entries (from loaded year docs)
        for (const docName of this.docManager.getLoadedDocs()) {
            if (docName.startsWith('entries-') && docName !== 'entries-active') {
                const doc = this.docManager.getDocSync(docName);
                if (doc) {
                    const yearEntries = doc.getMap('timeEntries');
                    entries.push(...collectValidatedEntities<TimeEntry>('timeEntries', yearEntries as any, `loaded ${docName} time entries`));
                }
            }
        }

        return entries;
    }

    /**
     * Subscribe to notifications whenever a historical year time-entry document is loaded.
     */
    onYearDocLoaded(listener: (year: number) => void): () => void {
        this._yearDocLoadListeners.add(listener);
        return () => {
            this._yearDocLoadListeners.delete(listener);
        };
    }

    /**
     * Load entries for a specific year (on-demand)
     */
    async loadEntriesForYear(
        year: number,
        options: { allowPullFromDrive?: boolean; ignoreCallbackFailure?: boolean } = {},
    ): Promise<Y.Map<string, TimeEntry>> {
        const docName = `entries-${year}` as DocName;
        const doc = await this.loadLazyDoc(docName, options);

        const yearEntries = doc.getMap<TimeEntry>('timeEntries');
        this.reconcileEntryArchives(year, yearEntries);
        this._yearDocLoadListeners.forEach((listener) => {
            try {
                listener(year);
            } catch {
                // Listener errors must not break document loading.
            }
        });
        return yearEntries;
    }

    /**
     * Check if a year's entries are loaded
     */
    isYearLoaded(year: number): boolean {
        return this.docManager.isLoaded(`entries-${year}` as DocName);
    }

    /**
     * Load ALL time entries across all years (for lifetime stats)
     */
    async loadAllTimeEntries(
        options: { allowPullFromDrive?: boolean; ignoreCallbackFailure?: boolean } = {},
    ): Promise<TimeEntry[]> {
        const years = await this.getAvailableYears();
        const yearMaps: Array<{ year: number; map: Y.Map<string, TimeEntry> }> = [];

        // Load and reconcile every historical year before collecting active +
        // archived entries so cross-doc duplicates are never emitted twice.
        for (const year of years) {
            const yearEntries = await this.loadEntriesForYear(year, options);
            yearMaps.push({ year, map: yearEntries });
        }

        const byId = new Map<string, TimeEntry>();
        for (const entry of collectValidatedEntities<TimeEntry>('timeEntries', this.activeTimeEntries as any, 'all active time entries')) {
            byId.set(entry.id, entry);
        }

        for (const { year, map } of yearMaps) {
            for (const entry of collectValidatedEntities<TimeEntry>('timeEntries', map as any, `all entries-${year} time entries`)) {
                if (!byId.has(entry.id)) {
                    byId.set(entry.id, entry);
                }
            }
        }

        return Array.from(byId.values());
    }

    /**
     * Get list of years that have time entries (from local docs)
     */
    getLocalYears(): number[] {
        const years = new Set<number>();

        // Check loaded docs
        for (const docName of this.docManager.getLoadedDocs()) {
            const match = docName.match(/^entries-(\d{4})$/);
            if (match) {
                years.add(parseInt(match[1], 10));
            }
        }

        return Array.from(years).sort((a, b) => b - a); // Descending
    }

    // =========================================================================
    // Archived Invoices (On-Demand)
    // =========================================================================

    /**
     * Load archived invoices (paid from previous years) - on-demand
     */
    async loadArchivedInvoices(
        options: { allowPullFromDrive?: boolean; ignoreCallbackFailure?: boolean } = {},
    ): Promise<Y.Map<string, Invoice>> {
        this._archivedInvoicesDoc = await this.loadLazyDoc('invoices-archived', options);

        const archivedMap = this._archivedInvoicesDoc.getMap<Invoice>('invoices');
        this.normalizePersistedInvoiceMap(archivedMap);
        this.reconcileInvoiceArchives(archivedMap);
        return archivedMap;
    }

    /**
     * Check if archived invoices are loaded
     */
    get archivedInvoicesLoaded(): boolean {
        return this._archivedInvoicesDoc !== null;
    }

    /**
     * Get archived invoices synchronously (only if loaded)
     */
    get archivedInvoicesSync(): Y.Map<string, Invoice> | null {
        return this._archivedInvoicesDoc?.getMap('invoices') ?? null;
    }

    /**
     * Get all invoices (active + archived)
     * Loads archived doc if not already loaded
     */
    async getAllInvoices(
        options: { allowPullFromDrive?: boolean; ignoreCallbackFailure?: boolean } = {},
    ): Promise<Invoice[]> {
        const archivedMap = await this.loadArchivedInvoices(options);
        const byId = new Map<string, Invoice>();

        for (const invoice of collectEntities<Invoice>(this.invoices as any)) {
            byId.set(invoice.id, invoice);
        }

        for (const invoice of collectEntities<Invoice>(archivedMap as any)) {
            if (!byId.has(invoice.id)) {
                byId.set(invoice.id, invoice);
            }
        }

        return Array.from(byId.values());
    }

    // =========================================================================
    // Orphaned Planner Attachment Cleanup
    // =========================================================================

    /**
     * Remove planner attachments whose referenced project or client no longer exists.
     * Task-type attachments are skipped because archived tasks live in a separate
     * on-demand doc that may not be loaded yet.
     */
    cleanupOrphanedPlannerAttachments(): void {

        const projectIds = new Set<string>();
        this._coreDoc!.getMap('projects').forEach((_v, key) => projectIds.add(key));

        const clientIds = new Set<string>();
        this._coreDoc!.getMap('clients').forEach((_v, key) => clientIds.add(key));

        const attachments = this._coreDoc!.getMap('plannerAttachments');
        const toDelete: string[] = [];

        attachments.forEach((value, key) => {
            const entity = readEntity<PlannerAttachment>(value);
            if (!entity) return;

            if (entity.type === 'project' && !projectIds.has(entity.referenceId)) {
                toDelete.push(key);
            } else if (entity.type === 'client' && !clientIds.has(entity.referenceId)) {
                toDelete.push(key);
            }
        });

        if (toDelete.length > 0) {
            this._coreDoc!.transact(() => {
                toDelete.forEach((key) => attachments.delete(key));
            });
            console.log(`[YjsStore] Cleaned up ${toDelete.length} orphaned planner attachment(s)`);
        }
    }

    /**
     * Finish task archive/unarchive moves after an interrupted write or stale
     * cross-device replay. A transition on either copy is authoritative; for
     * legacy duplicates without metadata, the archived copy wins because all
     * historical moves wrote the destination before deleting the source.
     */
    private reconcileTaskArchiveTransitions(archivedMap: Y.Map<string, Task>): void {
        const activeMap = this._coreDoc!.getMap('tasks') as Y.Map<string, Task>;
        const ids = new Set([...activeMap.keys(), ...archivedMap.keys()]);

        for (const id of ids) {
            const active = readEntity<Task>(activeMap.get(id));
            const archived = readEntity<Task>(archivedMap.get(id));
            const activeTransition = readArchiveTransition(active);
            const archivedTransition = readArchiveTransition(archived);

            let transition: ArchiveTransition | null = null;

            if (activeTransition && archivedTransition) {
                transition = compareArchiveTransitions(activeTransition, archivedTransition) >= 0
                    ? activeTransition
                    : archivedTransition;
            } else {
                transition = activeTransition ?? archivedTransition;
            }

            if (!transition && !(active && archived)) {
                continue;
            }

            const targetDoc = transition?.targetDoc === 'core' ? 'core' : 'tasks-archived';
            const source = transition
                ? (active && archived ? chooseFreshestEntity(active, archived) : active ?? archived)
                : archived;

            if (!source) continue;

            const reconciled = {
                ...source,
                archived: targetDoc === 'tasks-archived',
                archivedOnDate: targetDoc === 'tasks-archived'
                    ? source.archivedOnDate ?? (toStorageDate(new Date()) || new Date().toISOString().slice(0, 10))
                    : null,
                ...(transition ? { _archiveTransition: transition } : {}),
            };

            if (targetDoc === 'core') {
                if (!areRecordsEquivalent(active as unknown as Record<string, unknown>, reconciled as unknown as Record<string, unknown>)) {
                    (activeMap as any).set(id, objectToYMap(reconciled as unknown as Record<string, unknown>));
                }
                if (archived) archivedMap.delete(id);
            } else {
                if (!areRecordsEquivalent(archived as unknown as Record<string, unknown>, reconciled as unknown as Record<string, unknown>)) {
                    (archivedMap as any).set(id, objectToYMap(reconciled as unknown as Record<string, unknown>));
                }
                if (active) activeMap.delete(id);
            }
        }
    }

    /**
     * Resolve a duplicate one-way archive using the freshest complete record
     * and the current archival predicate. This preserves a later undo/edit on
     * another device instead of blindly preferring one document forever.
     */
    private reconcileOneWayArchive<T extends TimeEntry | Invoice | Expense>(
        activeMap: Y.Map<string, T>,
        archivedMap: Y.Map<string, T>,
        activeDoc: DocName,
        archivedDoc: DocName,
        shouldArchive: (entity: T) => boolean,
    ): void {
        for (const id of archivedMap.keys()) {
            const active = readEntity<T>(activeMap.get(id));
            const archived = readEntity<T>(archivedMap.get(id));

            if (!active || !archived) continue;

            const source = chooseFreshestEntity(active, archived);
            const targetDoc = shouldArchive(source) ? archivedDoc : activeDoc;
            const transition: ArchiveTransition = {
                operationId: generateId(),
                targetDoc,
                changedAt: Date.now(),
            };
            const reconciled = {
                ...source,
                _archiveTransition: transition,
            };

            if (targetDoc === archivedDoc) {
                (archivedMap as any).set(id, objectToYMap(reconciled as unknown as Record<string, unknown>));
                activeMap.delete(id);
            } else {
                (activeMap as any).set(id, objectToYMap(reconciled as unknown as Record<string, unknown>));
                archivedMap.delete(id);
            }
        }
    }

    private reconcileEntryArchives(year: number, archivedMap: Y.Map<string, TimeEntry>): void {
        const cutoff = Date.now() - NINETY_DAYS_MS;
        const activeMap = this._activeEntriesDoc!.getMap('timeEntries') as Y.Map<string, TimeEntry>;

        this.reconcileOneWayArchive(
            activeMap,
            archivedMap,
            'entries-active',
            `entries-${year}` as DocName,
            (entry) => entry.start < cutoff && new Date(entry.start).getFullYear() === year,
        );
    }

    private reconcileInvoiceArchives(archivedMap: Y.Map<string, Invoice>): void {
        const currentYear = new Date().getFullYear();
        const activeMap = this._coreDoc!.getMap('invoices') as Y.Map<string, Invoice>;
        const operationMap = this.getExistingInvoiceBillingOperations();
        const cancellationByInvoice = new Map<string, InvoiceCancellationOperation>();

        if (operationMap) {
            collectEntities<InvoiceBillingOperation>(operationMap as any)
                .filter(isInvoiceBillingOperation)
                .filter((operation): operation is InvoiceCancellationOperation => operation.kind === 'cancel')
                .sort((left, right) => (
                    left.createdAt - right.createdAt
                    || left.operationId.localeCompare(right.operationId)
                ))
                .forEach((operation) => {
                    if (!cancellationByInvoice.has(operation.invoiceId)) {
                        cancellationByInvoice.set(operation.invoiceId, operation);
                    }
                });
        }

        // A terminal cancellation journal wins over a fresher stale paid copy
        // that reappears in the archived document. Only resolve duplicates:
        // an explicitly deleted invoice must not be recreated from the journal.
        for (const [invoiceId, operation] of cancellationByInvoice) {
            if (!activeMap.has(invoiceId) || !archivedMap.has(invoiceId)) continue;

            const transition: ArchiveTransition = {
                operationId: generateId(),
                targetDoc: 'core',
                changedAt: Date.now(),
            };
            (activeMap as any).set(invoiceId, objectToYMap({
                ...operation.desiredInvoice,
                _archiveTransition: transition,
            } as unknown as Record<string, unknown>));
            archivedMap.delete(invoiceId);
        }

        this.reconcileOneWayArchive(
            activeMap,
            archivedMap,
            'core',
            'invoices-archived',
            (invoice) => Boolean(
                invoice.status === 'paid'
                && invoice.paidAt
                && new Date(invoice.paidAt).getFullYear() < currentYear
            ),
        );
    }

    private reconcileExpenseArchives(archivedMap: Y.Map<string, Expense>): void {
        const cutoff = Date.now() - NINETY_DAYS_MS;
        const activeMap = this._coreDoc!.getMap('expenses') as Y.Map<string, Expense>;

        this.reconcileOneWayArchive(
            activeMap,
            archivedMap,
            'core',
            'expenses-archived',
            (expense) => {
                const date = parseStoredDate(expense.date);

                return Boolean(
                    date
                    && date.getTime() < cutoff
                    && expense.paymentStatus === 'paid'
                    && !(expense.billable && expense.billingStatus === 'unbilled')
                );
            },
        );
    }

    private reconcileLoadedArchiveTransitions(): void {
        this.normalizePersistedInvoiceMap(this._coreDoc!.getMap('invoices'));

        if (this._archivedTasksDoc) {
            this.reconcileTaskArchiveTransitions(this._archivedTasksDoc.getMap('tasks') as Y.Map<string, Task>);
        }

        if (this._archivedInvoicesDoc) {
            const archivedInvoices = this._archivedInvoicesDoc.getMap('invoices') as Y.Map<string, Invoice>;
            this.normalizePersistedInvoiceMap(archivedInvoices);
            this.reconcileInvoiceArchives(archivedInvoices);
        }

        if (this._archivedExpensesDoc) {
            this.reconcileExpenseArchives(this._archivedExpensesDoc.getMap('expenses') as Y.Map<string, Expense>);
        }

        for (const docName of this.docManager.getLoadedDocs()) {
            const match = docName.match(/^entries-(\d{4})$/);
            const doc = match ? this.docManager.getDocSync(docName as DocName) : null;

            if (match && doc) {
                this.reconcileEntryArchives(
                    Number(match[1]),
                    doc.getMap('timeEntries') as Y.Map<string, TimeEntry>,
                );
            }
        }
    }

    /**
     * Upgrade only recognized legacy invoice shapes before validated readers
     * can hide them. Unsupported/corrupt records remain untouched for raw CRDT
     * convergence and diagnostics.
     */
    private normalizePersistedInvoiceMap(invoiceMap: Y.Map<string, Invoice>): void {
        const rawMap = invoiceMap as unknown as Y.Map<string, unknown>;
        const updatesToApply: Array<{ id: string; fields: Record<string, unknown> }> = [];

        for (const [id, value] of invoiceMap.entries()) {
            const invoice = readEntity<Invoice & Record<string, unknown>>(value);

            const normalized = normalizeInvoiceForSync(invoice);
            if (!normalized) continue;

            try {
                const validated = validateCollectionEntity<Invoice>(
                    'invoices',
                    normalized,
                    `normalize persisted invoice ${id}`,
                );
                const currentRecord = invoice as unknown as Record<string, unknown>;
                const validatedRecord = validated as unknown as Record<string, unknown>;
                if (!areRecordsEquivalent(currentRecord, validatedRecord)) {
                    const diff: Record<string, unknown> = {};
                    const allKeys = new Set([...Object.keys(currentRecord), ...Object.keys(validatedRecord)]);
                    for (const key of allKeys) {
                        if (!areRecordsEquivalent(
                            { v: currentRecord[key] },
                            { v: validatedRecord[key] },
                        )) {
                            diff[key] = validatedRecord[key];
                        }
                    }
                    if (Object.keys(diff).length > 0) {
                        updatesToApply.push({ id, fields: diff });
                    }
                }
            } catch (error) {
                console.warn(`[YjsStore] Unable to normalize legacy invoice ${id}:`, error);
            }
        }

        if (updatesToApply.length === 0) return;

        const applyAll = () => {
            for (const item of updatesToApply) {
                updateEntityFields(rawMap, item.id, item.fields);
            }
        };

        const parentDoc = (rawMap as unknown as { doc?: Y.Doc }).doc;
        if (parentDoc) {
            parentDoc.transact(applyAll);
        } else {
            applyAll();
        }
    }

    // =========================================================================
    // Automatic Archival
    // =========================================================================

    /**
     * Move old entries from active to year-based documents
     * Called automatically on app start
     */
    private async archiveOldEntries(): Promise<void> {
        const cutoff = Date.now() - NINETY_DAYS_MS;
        const toArchive: Map<number, TimeEntry[]> = new Map();

        // Access doc directly (not via getter, since we're in initialization)
        const activeEntries = this._activeEntriesDoc!.getMap('timeEntries');

        // Find entries to archive (handle both nested Y.Map and plain object formats)
        const entriesToProcess: TimeEntry[] = [];
        activeEntries.forEach((value: unknown) => {
            const entry = readEntity<TimeEntry>(value);
            if (entry) entriesToProcess.push(entry);
        });

        for (const entry of entriesToProcess) {
            if (entry.start < cutoff) {
                const year = new Date(entry.start).getFullYear();
                if (!toArchive.has(year)) {
                    toArchive.set(year, []);
                }
                toArchive.get(year)!.push(entry);
            }
        }

        // Move entries to year documents (batched per document).
        // Use loadEntriesForYear so connected cloud workspaces subscribe to
        // and pull the target year doc before deleting from entries-active.
        for (const [year, entries] of toArchive) {
            const docName = `entries-${year}` as DocName;
            const yearEntries = await this.loadEntriesForYear(year, {
                allowPullFromDrive: true,
                ignoreCallbackFailure: true,
            });
            const yearDoc = this.docManager.getDocSync(docName);
            if (!yearDoc) continue;

            if (
                this.driveProvider?.isConnected()
                && this.driveProvider.isRemoteDocumentReady?.(docName) === false
            ) {
                console.warn(`[YjsStore] Skipping automatic archival to ${docName} until remote state is ready`);
                continue;
            }

            this.trackDocForDisconnectedChanges(docName, yearDoc);
            const transition: ArchiveTransition = {
                operationId: generateId(),
                targetDoc: docName,
                changedAt: Date.now(),
            };

            yearDoc.transact(() => {
                for (const entry of entries) {
                    const entityMap = objectToYMap({
                        ...entry,
                        _archiveTransition: transition,
                    } as unknown as Record<string, unknown>);
                    (yearEntries as any).set(entry.id, entityMap);
                }
            });
            this._activeEntriesDoc!.transact(() => {
                for (const entry of entries) {
                    activeEntries.delete(entry.id);
                }
            });

            console.log(`[YjsStore] Archived ${entries.length} entries to ${year}`);
        }
    }

    /**
     * Move paid invoices from previous years to archived document
     * Called automatically on app start
     */
    private async archiveOldInvoices(): Promise<void> {
        const currentYear = new Date().getFullYear();
        const toArchive: Invoice[] = [];

        // Access doc directly (not via getter, since we're in initialization)
        const invoicesMap = this._coreDoc!.getMap('invoices');

        // Find paid invoices from previous years
        const invoicesToCheck: Array<{ id: string; invoice: Invoice }> = [];
        invoicesMap.forEach((value: unknown, id: string) => {
            const invoice = readEntity<Invoice>(value);
            if (invoice) invoicesToCheck.push({ id, invoice });
        });

        for (const { invoice } of invoicesToCheck) {
            if (invoice.status === 'paid' && invoice.paidAt) {
                const paidYear = new Date(invoice.paidAt).getFullYear();
                if (paidYear < currentYear) {
                    toArchive.push(invoice);
                }
            }
        }

        if (toArchive.length === 0) return;

        // Move to archived document (batched per document)
        const archivedMap = await this.loadArchivedInvoices({
            allowPullFromDrive: true,
            ignoreCallbackFailure: true,
        });
        if (
            this.driveProvider?.isConnected()
            && this.driveProvider.isRemoteDocumentReady?.('invoices-archived') === false
        ) {
            console.warn('[YjsStore] Skipping automatic invoice archival until remote invoices-archived is ready');
            return;
        }
        const transition: ArchiveTransition = {
            operationId: generateId(),
            targetDoc: 'invoices-archived',
            changedAt: Date.now(),
        };

        this._archivedInvoicesDoc!.transact(() => {
            for (const invoice of toArchive) {
                const entityMap = objectToYMap({
                    ...invoice,
                    _archiveTransition: transition,
                } as unknown as Record<string, unknown>);
                (archivedMap as any).set(invoice.id, entityMap);
            }
        });
        this._coreDoc!.transact(() => {
            for (const invoice of toArchive) {
                invoicesMap.delete(invoice.id);
            }
        });

        console.log(`[YjsStore] Archived ${toArchive.length} paid invoices from previous years`);
    }

    /**
     * Move old expenses from active to archived document
     * Called automatically on app start
     */
    private async archiveOldExpenses(): Promise<void> {
        const cutoff = Date.now() - NINETY_DAYS_MS;
        const toArchive: Expense[] = [];

        // Access doc directly (not via getter, since we're in initialization)
        const expensesMap = this._coreDoc!.getMap('expenses');

        const expensesToCheck: Array<{ id: string; expense: Expense }> = [];
        expensesMap.forEach((value: unknown, id: string) => {
            const expense = readEntity<Expense>(value);
            if (expense) expensesToCheck.push({ id, expense });
        });

        for (const { expense } of expensesToCheck) {
            if (!expense?.date) continue;

            const parsedDate = parseStoredDate(expense.date);
            if (!parsedDate) continue;

            if (parsedDate.getTime() >= cutoff) continue;

            const isPaid = expense.paymentStatus === 'paid';
            const isBillableUnbilled = expense.billable && expense.billingStatus === 'unbilled';

            if (!isPaid || isBillableUnbilled) continue;

            toArchive.push(expense);
        }

        if (toArchive.length === 0) return;

        const archivedMap = await this.loadArchivedExpenses({
            allowPullFromDrive: true,
            ignoreCallbackFailure: true,
        });
        if (
            this.driveProvider?.isConnected()
            && this.driveProvider.isRemoteDocumentReady?.('expenses-archived') === false
        ) {
            console.warn('[YjsStore] Skipping automatic expense archival until remote expenses-archived is ready');
            return;
        }
        const transition: ArchiveTransition = {
            operationId: generateId(),
            targetDoc: 'expenses-archived',
            changedAt: Date.now(),
        };

        this._archivedExpensesDoc!.transact(() => {
            for (const expense of toArchive) {
                const entityMap = objectToYMap({
                    ...expense,
                    _archiveTransition: transition,
                } as unknown as Record<string, unknown>);
                (archivedMap as any).set(expense.id, entityMap);
            }
        });
        this._coreDoc!.transact(() => {
            for (const expense of toArchive) {
                expensesMap.delete(expense.id);
            }
        });

        console.log(`[YjsStore] Archived ${toArchive.length} expenses older than 90 days`);
    }

    // =========================================================================
    // Google Drive Sync
    // =========================================================================

    /**
     * Connect to Google Drive and start syncing
     * The explicit transport is fixed for the lifetime of this connection.
     * The string overload remains for compatible tests/non-Worker consumers.
     */
    async connectDrive(
        connection: DriveConnectionOptions | string,
        legacySessionId?: string | null,
    ): Promise<void> {
        const generation = typeof connection === 'string' ? 0 : (connection.generation ?? 0);
        await this.connectConfiguredCloudProvider(
            new YjsDriveProvider(this.docManager, connection, legacySessionId),
            { provider: 'google-drive', generation },
        );
    }

    /** Connect the reusable sync core to a lifecycle-fenced cloud provider. */
    async connectCloud(
        connection: CloudSyncConnectionOptions,
        lockPermit?: CloudSyncLockPermit,
    ): Promise<void> {
        await this.connectConfiguredCloudProvider(
            new YjsCloudSyncProvider(this.docManager, connection),
            { provider: connection.provider, generation: connection.generation },
            lockPermit,
        );
    }

    private async connectConfiguredCloudProvider(
        provider: YjsCloudSyncProvider,
        scope: SyncPersistenceScope,
        lockPermit?: CloudSyncLockPermit,
    ): Promise<void> {
        this.disconnectCloud();
        this.setActiveCloudStorageScope(scope);
        this.driveProvider = provider;
        this.activeCloudProviderId = scope.provider;
        this.driveProvider.setSyncMode(this.driveSyncMode);

        const bootstrapPullIfPristine = this.driveSyncMode === 'manual' && this.shouldBootstrapRemotePullOnManualConnect();

        if (bootstrapPullIfPristine) {
            this.clearDisconnectedDirtyDocs();
            clearSyncPersistence(this.activeSyncScope);
        }

        const disconnectedDirtyDocs = bootstrapPullIfPristine ? [] : this.getDisconnectedDirtyDocs();
        if (disconnectedDirtyDocs.length > 0) {
            this.driveProvider.markDocsForFullStateUpload(disconnectedDirtyDocs);
        }

        // Set up backup manager with access to the provider's manifest
        this.backupManager = scope.provider === 'google-drive'
            ? new BackupManager(this.driveProvider.getManifest(), this)
            : new CloudBackupManager(
                this.driveProvider.getManifest(),
                this,
                {
                    providerLabel: 'Dropbox',
                    collisionSafeFileNames: true,
                },
            );

        // After each successful sync, reconcile cross-document operations and maybe create a backup
        this.driveProvider.onSyncComplete(async () => {
            try {
                this.reconcileLoadedArchiveTransitions();
                // Clean up timers whose stop-entry arrived from another device
                this.reconcileOrphanedTimers();
            } catch (err) {
                console.error('[YjsStore] Cross-document reconciliation error:', err);
            }

            const enabled = this.preferences.get('backupEnabled') ?? true;
            // A pulled billing journal record is part of sync consistency. If
            // replay cannot load or reconcile a required document, let the
            // provider retain its error/pending state instead of claiming that
            // the workspace is fully synchronized.
            await this.reconcileInvoiceBillingOperations({ includeCompleted: true });

            if (this._autoArchivalPending) {
                try {
                    await this.runAutomaticArchival();
                } catch (err) {
                    console.error('[YjsStore] Deferred automatic archival error:', err);
                }
            }

            if (!enabled || !this.backupManager) return;

            const frequencyHours = (this.preferences.get('backupFrequencyHours') as number) ?? 24;
            await this.backupManager.maybeCreateBackup(frequencyHours, {
                refreshLazyDocsFromCloud: this.driveSyncMode !== 'backup',
                ignoreCallbackFailure: true,
            });
        });

        const connectOptions = {
            bootstrapPullIfPristine,
        };
        if (lockPermit) {
            await this.driveProvider.connect(this.driveSyncMode, connectOptions, lockPermit);
        } else {
            await this.driveProvider.connect(this.driveSyncMode, connectOptions);
        }

        // If connect() succeeded without invoking onSyncComplete (e.g. initial
        // connect path), run deferred automatic archival once remote core &
        // active entries are settled.
        if (
            this._autoArchivalPending
            && this.driveSyncMode !== 'manual'
            && this.isRemoteDocumentReady('core')
            && this.isRemoteDocumentReady('entries-active')
        ) {
            try {
                await this.runAutomaticArchival();
            } catch (err) {
                console.error('[YjsStore] Deferred post-connect archival error:', err);
            }
        }

        // Clear disconnected dirty docs after a successful online reconnect
        // only when connect() actually reconciled them. Manual mode keeps
        // those docs queued until the user explicitly clicks Sync Now.
        if (this.driveSyncMode !== 'manual' && this.canClearDisconnectedDirtyDocsAfterSync()) {
            this.clearDisconnectedDirtyDocs(
                disconnectedDirtyDocs.filter((docName) => this.docManager.isLoaded(docName)),
            );
        }
    }

    /** Select where disconnected dirty evidence is read/written before connect. */
    setActiveCloudStorageScope(scope: SyncPersistenceScope): void {
        if (!Number.isSafeInteger(scope.generation) || scope.generation < 0) {
            throw new Error('Cloud storage generation must be a non-negative safe integer.');
        }
        const sameScope = this.activeSyncScope.provider === scope.provider
            && this.activeSyncScope.generation === scope.generation;
        if (this.driveProvider && !sameScope) {
            throw new Error('Disconnect the active cloud provider before changing its scope.');
        }
        if (sameScope) return;
        const previousScope = this.activeSyncScope;
        const previousDirtyDocs = new Set(this.disconnectedDirtyDocs);
        this.persistDisconnectedDirtyDocs();
        this.activeSyncScope = { ...scope };
        this.disconnectedDirtyDocs = this.readDisconnectedDirtyDocs();

        // Reauthentication fences the old credential generation, not the
        // local workspace. Move unsynced local document identities forward
        // when the same provider receives a replacement generation. Leaving
        // the source marker behind would let a later store initialization
        // resurrect already-synced work. Cross-provider changes stay isolated
        // and are handled only by transfer.
        if (previousScope.provider === scope.provider && previousDirtyDocs.size > 0) {
            for (const docName of previousDirtyDocs) {
                this.disconnectedDirtyDocs.add(docName);
            }
            this.persistDisconnectedDirtyDocs();

            // localStorage writes can fail (for example, quota exhaustion).
            // Clear the fenced generation only after every carried document
            // can be read back from the target generation.
            const persistedTargetDocs = new Set(getDisconnectedDirtyDocNames(scope));
            const targetOwnsPreviousWork = Array.from(previousDirtyDocs).every(
                (docName) => persistedTargetDocs.has(docName),
            );
            if (targetOwnsPreviousWork) {
                setDisconnectedDirtyDocNames([], previousScope);
            }
        }
    }

    /**
     * Disconnect from Google Drive
     */
    disconnectDrive(): void {
        if (this.activeCloudProviderId !== 'google-drive') return;
        this.disconnectCloud('google-drive');
    }

    /** Disconnect the active provider without touching another provider by mistake. */
    disconnectCloud(expectedProvider?: SyncPersistenceScope['provider']): void {
        if (expectedProvider && this.activeCloudProviderId !== expectedProvider) return;
        if (this.driveProvider) {
            // Provider disconnect clears its in-memory queue and generic sync
            // flags. Persist document identity first so authentication expiry,
            // explicit disconnect, or reconnect cannot strand IndexedDB-only
            // edits without a future full-state upload signal.
            for (const docName of this.driveProvider.getPendingDocNames()) {
                this.markDisconnectedDirtyDoc(docName);
            }

            this.driveProvider.disconnect();
        }
        this.driveProvider = null;
        this.backupManager = null;
        this.activeCloudProviderId = null;
        this._lazyDocsSynced.clear();
    }

    /**
     * Check if connected to Google Drive
     */
    isDriveConnected(): boolean {
        return this.activeCloudProviderId === 'google-drive'
            && (this.driveProvider?.isConnected() ?? false);
    }

    isCloudConnected(): boolean {
        return this.driveProvider?.isConnected() ?? false;
    }

    isRemoteDocumentReady(docName: DocName): boolean {
        if (!this.isCloudConnected()) {
            return true;
        }
        return this.driveProvider?.isRemoteDocumentReady?.(docName) ?? true;
    }

    getActiveCloudProviderId(): SyncPersistenceScope['provider'] | null {
        return this.activeCloudProviderId;
    }

    getActiveCloudStorageScope(): SyncPersistenceScope {
        return { ...this.activeSyncScope };
    }

    getActiveCloudManifest(): CloudManifestManager | null {
        return this.driveProvider?.getManifest() ?? null;
    }

    /** Materialize every managed document and capture one internally consistent handoff. */
    async createCloudTransferSnapshot(): Promise<CloudTransferWorkspaceSnapshot> {
        const portableBackup = await this.exportBackupData({
            backupType: 'manual',
            refreshLazyDocsFromCloud: true,
        });
        await this.docManager.flushPersistence();
        const documents = this.docManager.getLoadedDocs()
            .sort()
            .map((docName) => {
                const doc = this.docManager.getDocSync(docName);
                if (!doc) throw new Error(`Cloud transfer could not materialize ${docName}.`);
                return {
                    docName,
                    update: Y.encodeStateAsUpdate(doc),
                    stateVector: Y.encodeStateVector(doc),
                };
            });
        return { documents, portableBackup };
    }

    /** Merge same-lineage target CRDT updates before taking the handoff snapshot. */
    async mergeCloudTransferUpdates(
        updates: Array<{ docName: DocName; update: Uint8Array }>,
    ): Promise<void> {
        for (const { docName, update } of updates) {
            const doc = await this.docManager.getDoc(docName);
            const projected = new Y.Doc();
            try {
                Y.applyUpdate(projected, Y.encodeStateAsUpdate(doc));
                Y.applyUpdate(projected, update);
            } catch {
                throw new Error(`Cloud transfer rejected corrupt ${docName} data.`);
            } finally {
                projected.destroy();
            }
            Y.applyUpdate(doc, update, 'remote');
        }
        await this.docManager.flushPersistence();
        await this.reconcileInvoiceBillingOperations({ includeCompleted: true });
        this.reconcileLoadedArchiveTransitions();
        this.reconcileOrphanedTimers();
    }

    isCloudTransferSnapshotCurrent(snapshot: CloudTransferWorkspaceSnapshot): boolean {
        return snapshot.documents.every(({ docName, stateVector }) => {
            const doc = this.docManager.getDocSync(docName);
            return Boolean(doc && equalBytes(Y.encodeStateVector(doc), stateVector));
        });
    }

    /**
     * Trigger Drive sync with optional force control.
     */
    async syncDrive(options?: { allowPull?: boolean; force?: boolean; forceFullState?: boolean }): Promise<void> {
        if (this.activeCloudProviderId !== 'google-drive') return;
        await this.syncCloud(options);
    }

    async syncCloud(
        options?: { allowPull?: boolean; force?: boolean; forceFullState?: boolean },
        lockPermit?: CloudSyncLockPermit,
    ): Promise<void> {
        if (!this.driveProvider) {
            return;
        }

        const syncOptions = {
            allowPull: options?.allowPull,
            forceFullState: options?.forceFullState,
        };
        if (lockPermit) {
            await this.driveProvider.sync(options?.force ?? false, syncOptions, lockPermit);
        } else {
            await this.driveProvider.sync(options?.force ?? false, syncOptions);
        }

        const syncState = this.driveProvider.getState();
        if (syncState === 'offline') {
            throw new Error('Unable to sync while offline. Your local changes are still saved on this device.');
        }

        if (syncState === 'error') {
            const providerLabel = this.activeCloudProviderId === 'dropbox' ? 'Dropbox' : 'Drive';
            throw new Error(`${providerLabel} sync failed. Your local changes are still saved and will retry.`);
        }

        // After a successful sync, clear any leftover disconnected dirty docs
        // (matters for manual mode where they aren't cleared on connect)
        if (this.disconnectedDirtyDocs.size > 0 && this.canClearDisconnectedDirtyDocsAfterSync()) {
            this.clearDisconnectedDirtyDocs();
        }
    }

    /**
     * Force immediate sync with Google Drive
     * @param options - Optional sync options (e.g., allowPull: false for backup mode)
     */
    async forceDriveSync(options?: { allowPull?: boolean; forceFullState?: boolean }): Promise<void> {
        if (this.activeCloudProviderId !== 'google-drive') return;
        await this.forceCloudSync(options);
    }

    async forceCloudSync(
        options?: { allowPull?: boolean; forceFullState?: boolean },
        lockPermit?: CloudSyncLockPermit,
    ): Promise<void> {
        await this.syncCloud({
            ...options,
            force: true,
            forceFullState: options?.forceFullState ?? options?.allowPull !== false,
        }, lockPermit);
    }

    /**
     * Set Drive auto-sync preferences (manual/backup/sync)
     */
    setDriveSyncPreferences(autoSyncEnabled: boolean, autoSyncMode: AutoSyncMode): void {
        this.setCloudSyncPreferences(autoSyncEnabled, autoSyncMode);
    }

    /** Apply the existing three-mode behavior to whichever provider is active. */
    setCloudSyncPreferences(autoSyncEnabled: boolean, autoSyncMode: AutoSyncMode): void {
        const resolvedMode: DriveSyncMode = autoSyncEnabled
            ? (autoSyncMode === 'backup' ? 'backup' : 'sync')
            : 'manual';

        this.driveSyncMode = resolvedMode;
        this.driveProvider?.setSyncMode(resolvedMode);
    }

    /**
     * Get current Drive sync mode
     */
    getDriveSyncMode(): DriveSyncMode {
        return this.driveSyncMode;
    }

    /**
     * Subscribe to sync state changes
     */
    onSyncStateChange(callback: (state: SyncState) => void): () => void {
        if (!this.driveProvider) return () => {};
        return this.driveProvider.onStateChange(callback);
    }

    /**
     * Subscribe to sync phase changes
     */
    onSyncPhaseChange(callback: (phase: SyncPhase) => void): () => void {
        if (!this.driveProvider) return () => {};
        return this.driveProvider.onPhaseChange(callback);
    }

    /**
     * Subscribe to pending sync change updates
     */
    onPendingSyncChange(callback: (hasPending: boolean) => void): () => void {
        if (!this.driveProvider) return () => {};
        return this.driveProvider.onPendingChange(callback);
    }

    /**
     * Subscribe to IndexedDB persistence errors (e.g., quota exceeded)
     */
    onPersistenceError(callback: (error: Error, docName: string) => void): () => void {
        return this.docManager.onPersistenceError(callback);
    }

    /**
     * Get current sync state
     */
    getSyncState(): SyncState {
        return this.driveProvider?.getState() ?? 'idle';
    }

    /**
     * Get current sync phase
     */
    getSyncPhase(): SyncPhase {
        return this.driveProvider?.getPhase() ?? 'idle';
    }

    /**
     * Get last synced timestamp (ms since epoch) from Drive manifest
     */
    getLastSyncedAt(): number | null {
        return this.driveProvider?.getLastSyncedAt() ?? null;
    }

    /**
     * Check if there are local changes pending upload
     */
    hasPendingSyncChanges(): boolean {
        return this.driveProvider?.hasLocalChangesToPush() ?? false;
    }

    /**
     * Update access token (for token refresh)
     */
    updateDriveAccessToken(token: string): void {
        if (this.activeCloudProviderId !== 'google-drive') return;
        this.driveProvider?.updateAccessToken(token);
    }

    /**
     * Update session ID (for Worker proxy mode)
     */
    updateDriveSessionId(sessionId: string | null): void {
        if (this.activeCloudProviderId !== 'google-drive') return;
        this.driveProvider?.updateSessionId(sessionId);
    }

    /**
     * Wipe all TaskTime Pro files from Google Drive (appDataFolder)
     */
    async wipeDriveData(): Promise<void> {
        if (!this.driveProvider || this.activeCloudProviderId !== 'google-drive') {
            throw new Error('Drive not connected');
        }

        await this.wipeCloudData();
    }

    /** Remove validated TaskTime sync objects from the active cloud provider. */
    async wipeCloudData(): Promise<void> {
        if (!this.driveProvider || !this.activeCloudProviderId) {
            throw new Error('Cloud storage is not connected');
        }

        await this.driveProvider.wipeCloudData();
    }

    /**
     * Replace a provider workspace only after its binding proves that this
     * exact source was moved to the expected target. The old source is fully
     * cleared, then seeded from local IndexedDB without pulling or changing the
     * target provider.
     */
    async replaceMovedCloudWorkspace(expectedTargetProvider: SyncPersistenceScope['provider']): Promise<void> {
        const provider = this.driveProvider;
        const backupManager = this.backupManager;
        const sourceProvider = this.activeCloudProviderId;

        if (!provider || !backupManager || !sourceProvider) {
            throw new Error('Reconnect the moved cloud provider before replacing its workspace.');
        }
        if (provider.isConnected()) {
            throw new Error('The moved source must remain disconnected before it can be replaced.');
        }
        if (sourceProvider === expectedTargetProvider) {
            throw new Error('The moved workspace target must be a different cloud provider.');
        }

        // Load every locally persisted Yjs document before any remote deletion.
        // No provider refresh is allowed here: the retained source is fenced,
        // while the target provider must remain completely untouched.
        await this.exportBackupData({
            backupType: 'manual',
            refreshLazyDocsFromCloud: false,
        });
        const persistedDocs = await this.docManager.listPersistedDocs();
        for (const docName of persistedDocs) {
            await this.docManager.getDoc(docName);
        }
        await this.docManager.flushPersistence();

        const loadedDocs = this.docManager.getLoadedDocs().sort();
        provider.markDocsForFullStateUpload(loadedDocs);

        const lockResult = await withCloudSyncExclusiveLock(async (permit) => {
            if (this.driveProvider !== provider
                || this.backupManager !== backupManager
                || this.activeCloudProviderId !== sourceProvider) {
                throw new Error('The active cloud provider changed before replacement started.');
            }

            await provider.replaceMovedCloudWorkspace(
                expectedTargetProvider,
                () => backupManager.deleteAllBackups(),
            );

            // Rotate the local workspace identity after the moved source marker is
            // gone so a future transfer back to the other provider never merges this
            // independent workspace into the previously moved workspace.
            await clearCloudWorkspaceId();

            // Manual connect performs only the access/empty-namespace check.
            // One push-only full-state pass then seeds the independent source
            // workspace without ever downloading the retired source data.
            await provider.connect('manual', { bootstrapPullIfPristine: false }, permit);
            try {
                await provider.sync(true, {
                    allowPull: false,
                    forceFullState: true,
                }, permit);
            } finally {
                provider.setSyncMode(this.driveSyncMode);
            }

            if (provider.getState() === 'error') {
                throw new Error(
                    `The old ${sourceProvider === 'dropbox' ? 'Dropbox' : 'Google Drive'} data was cleared, but the new workspace could not be uploaded. Your local data remains safe and will retry.`,
                );
            }
        });

        if (!lockResult.acquired) {
            throw new Error('Another TaskTime tab is using cloud sync. Close it and try again.');
        }

        if (this.canClearDisconnectedDirtyDocsAfterSync()) {
            this.clearDisconnectedDirtyDocs();
        }
    }

    /**
     * Get available years for time entries (from Drive manifest)
     */
    async getAvailableYears(): Promise<number[]> {
        const localYears = new Set(this.getLocalYears());
        const persistedDocs = await this.docManager.listPersistedDocs();

        for (const docName of persistedDocs) {
            const match = docName.match(/^entries-(\d{4})$/);

            if (match) {
                localYears.add(parseInt(match[1], 10));
            }
        }

        const driveYears = this.driveProvider?.getEntryYears() ?? [];

        const allYears = new Set([...localYears, ...driveYears]);
        return Array.from(allYears).sort((a, b) => b - a);
    }

    /**
     * Persist and apply one deterministic invoice finalization plan. The
     * journal write happens first so startup or post-sync reconciliation can
     * finish every later phase after an interruption.
     */
    async commitInvoiceFinalization({
        operationId,
        desiredInvoice,
        application,
        createdAt = Date.now(),
        onPhase,
    }: {
        operationId: string;
        desiredInvoice: Invoice;
        application: InvoiceFinalizationApplicationPlan;
        createdAt?: number;
        onPhase?: (phase: InvoiceBillingOperationPhase) => void;
    }): Promise<Invoice> {
        const operation = createInvoiceFinalizationOperation({
            operationId,
            desiredInvoice,
            application,
            createdAt,
        });

        this.persistInvoiceBillingOperation(operation);
        onPhase?.('prepared');
        await this.applyInvoiceBillingOperation(operation, onPhase);

        const invoice = readEntity<Invoice>(this.invoices.get(desiredInvoice.id));

        if (!invoice) {
            throw new Error(`Invoice ${desiredInvoice.id} was not persisted after finalization.`);
        }

        return invoice;
    }

    /** Persist and apply one deterministic undo plan before deleting its invoice. */
    async commitInvoiceUndo({
        operationId,
        invoice,
        application,
        createdAt = Date.now(),
        onPhase,
    }: {
        operationId: string;
        invoice: Invoice;
        application: InvoiceUndoApplicationPlan;
        createdAt?: number;
        onPhase?: (phase: InvoiceBillingOperationPhase) => void;
    }): Promise<void> {
        const operation = createInvoiceUndoOperation({
            operationId,
            invoice,
            application,
            createdAt,
        });

        this.persistInvoiceBillingOperation(operation);
        onPhase?.('prepared');
        await this.applyInvoiceBillingOperation(operation, onPhase);
    }

    /** Persist and apply terminal cancellation without unlinking or rewinding. */
    async commitInvoiceCancellation({
        operationId,
        invoice,
        desiredInvoice,
        application,
        createdAt = Date.now(),
        onPhase,
    }: {
        operationId: string;
        invoice: Invoice;
        desiredInvoice: Invoice;
        application: InvoiceCancellationApplicationPlan;
        createdAt?: number;
        onPhase?: (phase: InvoiceBillingOperationPhase) => void;
    }): Promise<{
        invoice: Invoice;
        operation: InvoiceCancellationOperation;
        alreadyApplied: boolean;
    }> {
        const requestedOperation = createInvoiceCancellationOperation({
            operationId,
            invoice,
            desiredInvoice,
            application,
            createdAt,
        });

        if (!isInvoiceBillingOperation(requestedOperation)) {
            throw new Error(`Invoice cancellation operation ${operationId} has invalid persisted input.`);
        }

        const existing = readEntity<InvoiceBillingOperation>(
            this.invoiceBillingOperations.get(operationId)
        );
        let operation = requestedOperation;
        let alreadyApplied = false;

        if (existing) {
            if (!isInvoiceBillingOperation(existing)
                || existing.kind !== 'cancel'
                || existing.invoiceId !== invoice.id) {
                throw new Error(`Invoice billing operation ${operationId} has conflicting persisted input.`);
            }

            if (
                existing.desiredInvoice.canceledAt !== desiredInvoice.canceledAt
                || existing.desiredInvoice.cancellationReason !== desiredInvoice.cancellationReason
            ) {
                throw new Error(`Invoice cancellation operation ${operationId} has conflicting persisted input.`);
            }

            operation = existing;
            alreadyApplied = existing.state === 'complete';
        } else {
            const currentInvoice = readEntity<Invoice>(this.invoices.get(invoice.id));

            if (
                currentInvoice?.status === 'canceled'
                && (
                    currentInvoice.canceledAt !== desiredInvoice.canceledAt
                    || currentInvoice.cancellationReason !== desiredInvoice.cancellationReason
                )
            ) {
                throw new Error(`Invoice ${invoice.id} was canceled by a conflicting operation.`);
            }

            const blockReason = getInvoiceCancellationBlockReason(currentInvoice);

            if (blockReason) {
                throw new Error(blockReason);
            }

            if (currentInvoice?.invoiceNumber !== invoice.invoiceNumber) {
                throw new Error(`Invoice ${invoice.id} changed before cancellation could be persisted.`);
            }

            this.persistInvoiceBillingOperation(operation);
        }

        onPhase?.('prepared');
        await this.applyInvoiceBillingOperation(operation, onPhase);

        const canceledInvoice = readEntity<Invoice>(this.invoices.get(invoice.id));

        if (!canceledInvoice) {
            throw new Error(`Invoice ${invoice.id} was removed before cancellation completed.`);
        }

        if (
            canceledInvoice.status !== 'canceled'
            || canceledInvoice.canceledAt !== operation.desiredInvoice.canceledAt
            || canceledInvoice.cancellationReason !== operation.desiredInvoice.cancellationReason
        ) {
            throw new Error(`Invoice ${invoice.id} was canceled by a conflicting operation.`);
        }

        return {
            invoice: canceledInvoice,
            operation,
            alreadyApplied,
        };
    }

    /**
     * Replay journaled billing operations in deterministic order. Completed
     * records are included after cloud sync because another document's update
     * can arrive later than the core journal record.
     */
    async reconcileInvoiceBillingOperations({
        includeCompleted = true,
    }: {
        includeCompleted?: boolean;
    } = {}): Promise<void> {
        const operationMap = this.getExistingInvoiceBillingOperations();
        if (!operationMap) return;

        const operations = collectEntities<InvoiceBillingOperation>(operationMap as any)
            .filter(isInvoiceBillingOperation)
            .filter((operation) => includeCompleted || operation.state !== 'complete')
            .sort((left, right) => {
                if (left.createdAt !== right.createdAt) return left.createdAt - right.createdAt;
                return left.operationId.localeCompare(right.operationId);
            });

        for (const operation of operations) {
            await this.applyInvoiceBillingOperation(operation);
        }
    }

    private getExistingInvoiceBillingOperations(): Y.Map<string, InvoiceBillingOperation> | null {
        if (!this._coreDoc?.share.has('invoiceBillingOperations')) {
            return null;
        }

        return this._coreDoc.getMap('invoiceBillingOperations');
    }

    private persistInvoiceBillingOperation(operation: InvoiceBillingOperation): void {
        const existing = readEntity<InvoiceBillingOperation>(
            this.invoiceBillingOperations.get(operation.operationId)
        );

        if (existing) {
            if (existing.invoiceId !== operation.invoiceId || existing.kind !== operation.kind) {
                throw new Error(`Invoice billing operation ${operation.operationId} has conflicting persisted input.`);
            }

            return;
        }

        this.coreDoc.transact(() => {
            (this.invoiceBillingOperations as any).set(
                operation.operationId,
                objectToYMap(operation as unknown as Record<string, unknown>)
            );
        });
    }

    private updateInvoiceBillingOperationPhase(
        operation: InvoiceBillingOperation,
        phase: InvoiceBillingOperationPhase,
        state: 'prepared' | 'complete' = 'prepared',
    ): void {
        const current = readEntity<InvoiceBillingOperation>(
            this.invoiceBillingOperations.get(operation.operationId)
        );

        if (!current || current.state === 'complete'
            || (current.lastCompletedPhase === phase && current.state === state)) {
            return;
        }

        this.coreDoc.transact(() => {
            this.updateEntityFieldsIfChanged(
                this.invoiceBillingOperations as any,
                operation.operationId,
                {
                    lastCompletedPhase: phase,
                    state,
                    updatedAt: Date.now(),
                }
            );
        });
    }

    private updateEntityFieldsIfChanged<T extends Record<string, unknown>>(
        map: Y.Map<string, unknown>,
        id: string,
        updates: Partial<T>,
    ): T | undefined {
        const current = readEntity<T>(map.get(id));
        if (!current) return undefined;

        const changed = Object.entries(updates).some(([key, value]) => {
            return JSON.stringify(current[key]) !== JSON.stringify(value);
        });

        return changed ? updateEntityFields(map, id, updates) : current;
    }

    private async applyInvoiceBillingOperation(
        operation: InvoiceBillingOperation,
        onPhase?: (phase: InvoiceBillingOperationPhase) => void,
    ): Promise<void> {
        const loadedEntryMaps: Array<Y.Map<string, TimeEntry>> = [this.activeTimeEntries];
        for (const docName of this.docManager.getLoadedDocs()) {
            if (docName.startsWith('entries-') && docName !== 'entries-active') {
                const doc = this.docManager.getDocSync(docName);
                if (doc) loadedEntryMaps.push(doc.getMap<TimeEntry>('timeEntries'));
            }
        }

        const needsAllHistory = operation.state !== 'complete' || operation.kind === 'cancel';
        const referencedTaskIds = [
            ...(operation.application.taskCutoffUpdates ?? []).map(update => update.id),
            ...(operation.application.quotedTaskUpdates ?? []).map(update => update.id),
        ];
        const needsArchivedTasks = needsAllHistory || referencedTaskIds.some(id => !this.tasks.has(id));
        const appExpenseUpdates = 'expenseUpdates' in operation.application
            ? (operation.application.expenseUpdates ?? [])
            : [];
        const appTimeEntryUpdates = 'timeEntryUpdates' in operation.application
            ? (operation.application.timeEntryUpdates ?? [])
            : [];
        const needsArchivedExpenses = needsAllHistory
            || appExpenseUpdates.some(update => !this.expenses.has(update.id));
        const needsYearEntries = needsAllHistory
            || appTimeEntryUpdates.some(
                update => !loadedEntryMaps.some(map => map.has(update.id)),
            );

        const taskMaps = [
            this.tasks,
            needsArchivedTasks ? await this.loadArchivedTasks() : this.archivedTasks,
        ].filter(Boolean) as Array<Y.Map<string, Task>>;
        const expenseMaps = [
            this.expenses,
            needsArchivedExpenses ? await this.loadArchivedExpenses() : this.archivedExpenses,
        ].filter(Boolean) as Array<Y.Map<string, Expense>>;
        const entryMaps = [...loadedEntryMaps];

        const years = await this.getAvailableYears();
        if (needsYearEntries) {
            for (const year of years) {
                const yearMap = await this.loadEntriesForYear(year);
                if (!entryMaps.includes(yearMap)) {
                    entryMaps.push(yearMap);
                }
            }
        }

        if (operation.kind === 'finalize' && operation.state === 'complete') {
            if (!this.invoices.has(operation.invoiceId)) await this.loadArchivedInvoices();
            const currentInvoice = readEntity<Invoice>(this.invoices.get(operation.invoiceId))
                ?? readEntity<Invoice>(this.archivedInvoicesSync?.get(operation.invoiceId));
            // Check after the last await: work can be deleted while history loads.
            // Completed recovery must not undo a later delete, cancellation or
            // new draft, or reclaim sources released by that action.
            if (!currentInvoice || currentInvoice.status === 'canceled' || currentInvoice.status === 'draft') return;
        }

        const operationToApply: InvoiceBillingOperation = operation.kind === 'cancel'
            ? {
                ...operation,
                application: this.buildCancellationReplayApplication(
                    operation,
                    entryMaps,
                    expenseMaps,
                    taskMaps,
                ),
            }
            : operation;

        if (operationToApply.kind === 'finalize') {
            this.applyFinalizationEntryPhase(operationToApply, entryMaps);
        } else {
            this.applySourceReleaseEntryPhase(operationToApply, entryMaps);
        }
        this.updateInvoiceBillingOperationPhase(operation, 'entries-applied');
        onPhase?.('entries-applied');

        if (operationToApply.kind === 'finalize') {
            this.applyFinalizationExpensePhase(operationToApply, expenseMaps);
        } else {
            this.applySourceReleaseExpensePhase(operationToApply, expenseMaps);
        }
        this.updateInvoiceBillingOperationPhase(operation, 'expenses-applied');
        onPhase?.('expenses-applied');

        if (operationToApply.kind === 'finalize') {
            this.applyFinalizationTaskPhase(operationToApply, taskMaps);
        } else {
            this.applySourceReleaseTaskPhase(operationToApply, taskMaps);
        }
        this.updateInvoiceBillingOperationPhase(operation, 'tasks-applied');
        onPhase?.('tasks-applied');

        this.applyInvoiceBillingCorePhase(operationToApply);
        this.updateInvoiceBillingOperationPhase(operation, 'core-links-applied');
        onPhase?.('core-links-applied');

        this.applyInvoiceBillingInvoicePhase(operationToApply);
        this.updateInvoiceBillingOperationPhase(operation, 'invoice-applied');
        onPhase?.('invoice-applied');

        this.updateInvoiceBillingOperationPhase(operation, 'complete', 'complete');
        onPhase?.('complete');
    }

    /**
     * Extend a persisted cancellation plan with source records that became
     * visible only after preparation. Result counts remain the original,
     * stable counts, while current-owner checks keep replay conditional.
     */
    private buildCancellationReplayApplication(
        operation: InvoiceCancellationOperation,
        entryMaps: Array<Y.Map<string, TimeEntry>>,
        expenseMaps: Array<Y.Map<string, Expense>>,
        taskMaps: Array<Y.Map<string, Task>>,
    ): InvoiceCancellationApplicationPlan {
        const uniqueById = <T extends { id: string }>(items: T[]): T[] => {
            const unique = new Map<string, T>();

            items.forEach((item) => {
                if (!unique.has(item.id)) unique.set(item.id, item);
            });

            return Array.from(unique.values());
        };
        const entries = uniqueById(entryMaps.flatMap((entryMap) => (
            collectValidatedEntities<TimeEntry>(
                'timeEntries',
                entryMap as any,
                'invoice cancellation replay time entries',
            )
        )));
        const expenses = uniqueById(expenseMaps.flatMap((expenseMap) => (
            collectValidatedEntities<Expense>(
                'expenses',
                expenseMap as any,
                'invoice cancellation replay expenses',
            )
        )));
        const tasks = uniqueById(taskMaps.flatMap((taskMap) => (
            collectValidatedEntities<Task>(
                'tasks',
                taskMap as any,
                'invoice cancellation replay tasks',
            )
        )));
        const releasedAt = operation.desiredInvoice.canceledAt ?? operation.createdAt;
        const replayApplication = buildInvoiceSourceReleaseApplication({
            invoice: operation.invoice,
            invoiceId: operation.invoiceId,
            entries,
            expenses,
            tasks,
            releasedAt,
        }).application;
        const expectedFinalCutoffs = new Map<string, number>();
        const rememberFinalCutoff = (taskId: unknown, end: unknown) => {
            if (typeof taskId !== 'string' || typeof end !== 'number' || !Number.isFinite(end)) return;

            expectedFinalCutoffs.set(taskId, Math.max(expectedFinalCutoffs.get(taskId) ?? 0, end));
        };

        operation.invoice.billingSelectionSnapshot?.entries?.forEach((entry) => {
            rememberFinalCutoff(entry.taskId, entry.end);
        });
        entries.forEach((entry) => {
            if (entry.billedInvoiceId === operation.invoiceId && entry.source !== 'invoice-adjustment') {
                rememberFinalCutoff(entry.taskId, entry.end);
            }
        });

        replayApplication.taskCutoffUpdates = replayApplication.taskCutoffUpdates.filter(({ id }) => {
            const task = tasks.find((candidate) => candidate.id === id);
            const expectedFinalCutoff = expectedFinalCutoffs.get(id);

            return expectedFinalCutoff !== undefined && task?.lastBilledAt === expectedFinalCutoff;
        });

        const mergeById = <T>(
            prepared: T[],
            replay: T[],
            getId: (value: T) => string,
        ): T[] => {
            const merged = new Map<string, T>();

            prepared.forEach((value) => merged.set(getId(value), value));
            replay.forEach((value) => merged.set(getId(value), value));
            return Array.from(merged.values());
        };

        return {
            ...operation.application,
            entriesToDelete: mergeById(
                operation.application.entriesToDelete,
                replayApplication.entriesToDelete,
                (entry) => entry.id,
            ),
            entriesToClear: mergeById(
                operation.application.entriesToClear,
                replayApplication.entriesToClear,
                ({ entry }) => entry.id,
            ),
            expenseUpdatesToUnbill: mergeById(
                operation.application.expenseUpdatesToUnbill,
                replayApplication.expenseUpdatesToUnbill,
                ({ id }) => id,
            ),
            quotedTaskUpdates: mergeById(
                operation.application.quotedTaskUpdates,
                replayApplication.quotedTaskUpdates,
                ({ id }) => id,
            ),
            taskCutoffUpdates: mergeById(
                operation.application.taskCutoffUpdates,
                replayApplication.taskCutoffUpdates,
                ({ id }) => id,
            ),
        };
    }

    private applyFinalizationEntryPhase(
        operation: Extract<InvoiceBillingOperation, { kind: 'finalize' }>,
        entryMaps: Array<Y.Map<string, TimeEntry>>,
    ): void {
        const { application } = operation;
        const locate = (id: string) => entryMaps.find((entryMap) => entryMap.has(id));

        application.adjustmentEntryIdsToDelete.forEach((id) => locate(id)?.delete(id));
        application.adjustmentEntriesToUpdate.forEach(({ id, updates }) => {
            const map = locate(id);
            if (map) this.updateEntityFieldsIfChanged(map as any, id, updates);
        });
        application.adjustmentEntriesToCreate.forEach(({ id, entry }) => {
            if (operation.state === 'complete'
                && !this.tasks.has(entry.taskId)
                && !this.archivedTasks?.has(entry.taskId)) return;
            if (!locate(id)) {
                (this.activeTimeEntries as any).set(id, objectToYMap({ id, ...entry }));
            }
        });
        application.timeEntryUpdates.forEach(({ id, updates }) => {
            const map = locate(id);
            const current = map ? readEntity<TimeEntry>(map.get(id)) : null;

            if (map && (!current?.billedInvoiceId || current.billedInvoiceId === operation.invoiceId)) {
                this.updateEntityFieldsIfChanged(map as any, id, updates);
            }
        });
    }

    private applySourceReleaseEntryPhase(
        operation: Extract<InvoiceBillingOperation, { kind: 'undo' | 'cancel' }>,
        entryMaps: Array<Y.Map<string, TimeEntry>>,
    ): void {
        const locate = (id: string) => entryMaps.find((entryMap) => entryMap.has(id));

        operation.application.entriesToDelete.forEach((entry) => {
            const map = locate(entry.id);
            const current = map ? readEntity<TimeEntry>(map.get(entry.id)) : null;

            if (
                map
                && current?.billedInvoiceId === operation.invoiceId
                && current.source === 'invoice-adjustment'
            ) {
                map.delete(entry.id);
            }
        });
        operation.application.entriesToClear.forEach(({ entry, updates }) => {
            const map = locate(entry.id);
            const current = map ? readEntity<TimeEntry>(map.get(entry.id)) : null;

            if (
                map
                && current?.billedInvoiceId === operation.invoiceId
                && current.source !== 'invoice-adjustment'
            ) {
                this.updateEntityFieldsIfChanged(map as any, entry.id, updates);
            }
        });
    }

    private applyFinalizationExpensePhase(
        operation: Extract<InvoiceBillingOperation, { kind: 'finalize' }>,
        expenseMaps: Array<Y.Map<string, Expense>>,
    ): void {
        operation.application.expenseUpdates.forEach(({ id, updates }) => {
            const map = expenseMaps.find((expenseMap) => expenseMap.has(id));
            const current = map ? readEntity<Expense>(map.get(id)) : null;

            if (map && (!current?.invoiceId || current.invoiceId === operation.invoiceId)) {
                this.updateEntityFieldsIfChanged(map as any, id, updates);
            }
        });
    }

    private applySourceReleaseExpensePhase(
        operation: Extract<InvoiceBillingOperation, { kind: 'undo' | 'cancel' }>,
        expenseMaps: Array<Y.Map<string, Expense>>,
    ): void {
        operation.application.expenseUpdatesToUnbill.forEach(({ id, updates }) => {
            const map = expenseMaps.find((expenseMap) => expenseMap.has(id));
            const current = map ? readEntity<Expense>(map.get(id)) : null;

            if (map && current?.invoiceId === operation.invoiceId) {
                this.updateEntityFieldsIfChanged(map as any, id, updates);
            }
        });
    }

    private applyFinalizationTaskPhase(
        operation: Extract<InvoiceBillingOperation, { kind: 'finalize' }>,
        taskMaps: Array<Y.Map<string, Task>>,
    ): void {
        operation.application.taskCutoffUpdates.forEach(({ id, updates }) => {
            const map = taskMaps.find((taskMap) => taskMap.has(id));
            const current = map ? readEntity<Task>(map.get(id)) : null;
            const target = updates.lastBilledAt;

            if (map && typeof target === 'number'
                && (current?.lastBilledAt ?? Number.NEGATIVE_INFINITY) < target) {
                this.updateEntityFieldsIfChanged(map as any, id, updates);
            }
        });
        operation.application.quotedTaskUpdates.forEach(({ id, updates }) => {
            const map = taskMaps.find((taskMap) => taskMap.has(id));
            const current = map ? readEntity<Task>(map.get(id)) : null;

            if (map && (!current?.quotedAmountBilling?.invoiceId
                || current.quotedAmountBilling.invoiceId === operation.invoiceId)) {
                this.updateEntityFieldsIfChanged(map as any, id, updates);
            }
        });
    }

    private applySourceReleaseTaskPhase(
        operation: Extract<InvoiceBillingOperation, { kind: 'undo' | 'cancel' }>,
        taskMaps: Array<Y.Map<string, Task>>,
    ): void {
        operation.application.quotedTaskUpdates.forEach(({ id, updates }) => {
            const map = taskMaps.find((taskMap) => taskMap.has(id));
            const current = map ? readEntity<Task>(map.get(id)) : null;

            if (map && current?.quotedAmountBilling?.invoiceId === operation.invoiceId) {
                this.updateEntityFieldsIfChanged(map as any, id, updates);
            }
        });
        operation.application.taskCutoffUpdates.forEach(({ id, expectedLastBilledAt, updates }) => {
            const map = taskMaps.find((taskMap) => taskMap.has(id));
            const current = map ? readEntity<Task>(map.get(id)) : null;

            if (map && (current?.lastBilledAt ?? null) === expectedLastBilledAt) {
                this.updateEntityFieldsIfChanged(map as any, id, updates);
            }
        });
    }

    private applyInvoiceBillingCorePhase(operation: InvoiceBillingOperation): void {
        this.coreDoc.transact(() => {
            if (operation.kind === 'finalize') {
                operation.application.projectLinkUpdates.forEach(({ id, updates }) => {
                    const project = readEntity<Project>(this.projects.get(id));
                    if (!project) return;

                    this.updateEntityFieldsIfChanged(this.projects as any, id, {
                        invoiceIds: Array.from(new Set([...(project.invoiceIds ?? []), operation.invoiceId])),
                        updatedAt: Math.max(project.updatedAt ?? 0, updates.updatedAt ?? 0),
                    });
                });

                const sequenceUpdate = operation.application.invoiceTemplateSequenceUpdate;
                if (sequenceUpdate) {
                    const template = readEntity<InvoiceTemplate>(this.invoiceTemplates.get(sequenceUpdate.id));
                    const target = sequenceUpdate.updates.currentSequentialNumber;
                    const incomingYear = typeof sequenceUpdate.updates.lastSequentialYear === 'number'
                        ? sequenceUpdate.updates.lastSequentialYear
                        : null;
                    const currentYear = typeof template?.lastSequentialYear === 'number'
                        ? template.lastSequentialYear
                        : null;
                    const isYearlyAdvance = incomingYear !== null
                        && (currentYear === null || incomingYear > currentYear);
                    const isSameOrUnscopedAdvance = (incomingYear === null || currentYear === incomingYear)
                        && typeof target === 'number'
                        && (template?.currentSequentialNumber ?? 0) < target;

                    if (template && typeof target === 'number' && (isYearlyAdvance || isSameOrUnscopedAdvance)) {
                        this.updateEntityFieldsIfChanged(this.invoiceTemplates as any, sequenceUpdate.id, sequenceUpdate.updates);
                    }
                }
                return;
            }

            if (operation.kind === 'cancel') {
                return;
            }

            operation.application.projectUnlinkUpdates.forEach(({ id, updates }) => {
                const project = readEntity<Project>(this.projects.get(id));
                if (!project) return;

                this.updateEntityFieldsIfChanged(this.projects as any, id, {
                    invoiceIds: (project.invoiceIds ?? []).filter((invoiceId) => invoiceId !== operation.invoiceId),
                    updatedAt: Math.max(project.updatedAt ?? 0, updates.updatedAt ?? 0),
                });
            });

            const sequenceUpdate = operation.application.invoiceTemplateSequenceUpdate;
            if (sequenceUpdate) {
                const template = readEntity<InvoiceTemplate>(this.invoiceTemplates.get(sequenceUpdate.id));
                const target = sequenceUpdate.updates.currentSequentialNumber;

                if (template && typeof target === 'number'
                    && template.currentSequentialNumber === target + 1) {
                    this.updateEntityFieldsIfChanged(this.invoiceTemplates as any, sequenceUpdate.id, sequenceUpdate.updates);
                }
            }
        });
    }

    private applyInvoiceBillingInvoicePhase(operation: InvoiceBillingOperation): void {
        if (operation.kind === 'undo') {
            this.invoices.delete(operation.invoiceId);
            return;
        }

        const invoiceMap = this.invoices.has(operation.invoiceId)
            ? this.invoices
            : this.archivedInvoicesSync?.has(operation.invoiceId)
                ? this.archivedInvoicesSync
                : this.invoices;
        const current = readEntity<Invoice>(invoiceMap.get(operation.invoiceId));

        if (operation.kind === 'cancel') {
            if (!current) {
                return;
            }

            if (
                current.status === 'canceled'
                && (
                    current.canceledAt !== operation.desiredInvoice.canceledAt
                    || current.cancellationReason !== operation.desiredInvoice.cancellationReason
                )
            ) {
                return;
            }

            // Canceled invoices require status, timestamp, and reason together.
            // Publish the field-level CRDT updates in one transaction so React
            // observers never receive an invalid intermediate canceled record.
            (invoiceMap === this.invoices ? this.coreDoc : this._archivedInvoicesDoc!).transact(() => {
                this.updateEntityFieldsIfChanged(
                    invoiceMap as any,
                    operation.invoiceId,
                    operation.application.invoiceUpdates,
                );
            });
            return;
        }

        if (!current) {
            (this.invoices as any).set(
                operation.invoiceId,
                objectToYMap(operation.desiredInvoice as unknown as Record<string, unknown>)
            );
            return;
        }

        if (current.status === 'draft') {
            // Persist the full desiredInvoice delta (including newly allocated
            // sequential invoiceNumber and any unsaved draft edits), while
            // preserving createdAt and clearing removed optional keys.
            const desiredRecord = {
                ...(operation.desiredInvoice as unknown as Record<string, unknown>),
                ...(operation.application.invoiceUpdates as unknown as Record<string, unknown>),
                createdAt: current.createdAt ?? operation.desiredInvoice.createdAt,
            };
            const mergedUpdates: Record<string, unknown> = { ...desiredRecord };
            for (const existingKey of Object.keys(current as unknown as Record<string, unknown>)) {
                if (!Object.prototype.hasOwnProperty.call(desiredRecord, existingKey)) {
                    mergedUpdates[existingKey] = undefined;
                }
            }
            (invoiceMap === this.invoices ? this.coreDoc : this._archivedInvoicesDoc!).transact(() => {
                this.updateEntityFieldsIfChanged(
                    invoiceMap as any,
                    operation.invoiceId,
                    mergedUpdates,
                );
            });
        }
    }

    async exportBackupData(options: {
        backupType?: 'automatic' | 'manual';
        exportDate?: string;
        refreshFromCloud?: boolean;
        refreshLazyDocsFromCloud?: boolean;
        ignoreCallbackFailure?: boolean;
    } = {}): Promise<BackupPayload> {
        // Portable backups omit the internal operation journal, so pending
        // operations must first reach a consistent product-data state.
        await this.reconcileInvoiceBillingOperations({ includeCompleted: false });

        const shouldRefreshFromCloud = options.refreshFromCloud === true && this.driveProvider?.isConnected();
        const shouldRefreshLazyDocs = (shouldRefreshFromCloud || options.refreshLazyDocsFromCloud === true)
            && this.driveProvider?.isConnected();
        const loadOptions = shouldRefreshLazyDocs || options.ignoreCallbackFailure
            ? {
                ...(shouldRefreshLazyDocs ? { allowPullFromDrive: true } : {}),
                ...(options.ignoreCallbackFailure ? { ignoreCallbackFailure: true } : {}),
            }
            : undefined;

        if (shouldRefreshFromCloud) {
            try {
                await this.forceCloudSync({ allowPull: true, forceFullState: false });
            } catch {
                throw new Error('Unable to refresh cloud data before export. Please check your connection and try again.');
            }

            const syncState = this.getSyncState();
            if (syncState === 'offline' || syncState === 'error') {
                throw new Error('Unable to refresh cloud data before export. Please check your connection and try again.');
            }
        }

        let tasks: Task[];
        let timeEntries: TimeEntry[];
        let invoices: Invoice[];
        let expenses: Expense[];

        if (shouldRefreshLazyDocs) {
            // Each on-demand refresh may update the shared cloud manifest. Keep
            // those revision-sensitive writes ordered while constructing a
            // complete backup or transfer snapshot.
            tasks = await this.getAllTasks(loadOptions);
            timeEntries = await this.loadAllTimeEntries(loadOptions);
            invoices = await this.getAllInvoices(loadOptions);
            expenses = await this.getAllExpenses(loadOptions);
        } else {
            [tasks, timeEntries, invoices, expenses] = await Promise.all([
                this.getAllTasks(loadOptions),
                this.loadAllTimeEntries(loadOptions),
                this.getAllInvoices(loadOptions),
                this.getAllExpenses(loadOptions),
            ]);
        }

        return createBackupPayload({
            exportDate: options.exportDate,
            backupType: options.backupType,
            projects: collectEntities(this.projects as any),
            tasks,
            timeEntries,
            invoices,
            paymentMethods: collectEntities(this.paymentMethods as any),
            expenseCategories: collectEntities(this.expenseCategories as any),
            taxReturnPeriods: collectEntities(this.taxReturnPeriods as any),
            businessInfos: collectEntities(this.businessInfos as any),
            businessBrandAssets: collectEntities(this.businessBrandAssets as any),
            clients: collectEntities(this.clients as any),
            invoiceTemplates: collectEntities(this.invoiceTemplates as any),
            emailTemplates: collectEntities(this.emailTemplates as any),
            expenses,
            expenseRecurrences: collectEntities(this.expenseRecurrences as any),
            dailyGoals: collectEntities(this.dailyGoals as any),
            plannerAttachments: collectEntities(this.plannerAttachments as any),
            preferences: Object.fromEntries(this.preferences.entries()) as Preferences,
        });
    }

    async importBackupData(data: BackupImportPayload): Promise<void> {
        // Direct callers receive the same complete boundary validation as JSON
        // restores. All validation finishes before archive docs are loaded or any
        // collection is mutated.
        data = validateBackupImportPayload(data);
        const importNow = Date.now();

        const archivedTaskMapPromise = (data.tasks || []).some((task) => task.archived || task.archivedOnDate)
            ? this.loadArchivedTasks()
            : null;
        const archivedInvoiceMapPromise = (data.invoices || []).some((invoice) => this.shouldArchiveInvoiceOnImport(normalizeInvoiceRecord(invoice), importNow))
            ? this.loadArchivedInvoices()
            : null;
        const archivedExpenseMapPromise = (data.expenses || []).some((expense) => this.shouldArchiveExpenseOnImport(expense, importNow))
            ? this.loadArchivedExpenses()
            : null;

        const historicalEntryYears = new Set(
            (data.timeEntries || [])
                .filter((entry) => this.shouldArchiveTimeEntryOnImport(entry, importNow))
                .map((entry) => new Date(entry.start).getFullYear())
        );

        const historicalEntryMaps = new Map<number, Y.Map<string, TimeEntry>>();

        for (const year of historicalEntryYears) {
            historicalEntryMaps.set(year, await this.loadEntriesForYear(year));
        }

        const archivedTasksMap = archivedTaskMapPromise ? await archivedTaskMapPromise : null;
        const archivedInvoicesMap = archivedInvoiceMapPromise ? await archivedInvoiceMapPromise : null;
        const archivedExpensesMap = archivedExpenseMapPromise ? await archivedExpenseMapPromise : null;

        // Group validated writes by document so each Yjs document emits one
        // batched transaction instead of thousands of individual updates.
        const coreProjects = (data.projects || []).map((project) => validateCollectionEntity<Project>('projects', project, `import project ${project.id}`));
        const activeTasks: Task[] = [];
        const archivedTasksList: Task[] = [];
        for (const task of data.tasks || []) {
            const validated = validateCollectionEntity<Task>('tasks', task, `import task ${task.id}`);
            if (validated.archived || validated.archivedOnDate) archivedTasksList.push(validated);
            else activeTasks.push(validated);
        }
        const activeEntriesList: TimeEntry[] = [];
        const yearEntriesBuckets = new Map<number, TimeEntry[]>();
        for (const entry of data.timeEntries || []) {
            const validated = validateCollectionEntity<TimeEntry>('timeEntries', entry, `import time entry ${entry.id}`);
            if (this.shouldArchiveTimeEntryOnImport(validated, importNow)) {
                const year = new Date(validated.start).getFullYear();
                if (!historicalEntryMaps.has(year)) {
                    historicalEntryMaps.set(year, await this.loadEntriesForYear(year));
                }
                const bucket = yearEntriesBuckets.get(year) ?? [];
                bucket.push(validated);
                yearEntriesBuckets.set(year, bucket);
            } else {
                activeEntriesList.push(validated);
            }
        }
        const activeInvoicesList: Invoice[] = [];
        const archivedInvoicesList: Invoice[] = [];
        for (const invoice of data.invoices || []) {
            const normalizedInvoice = normalizeInvoiceRecord(invoice);
            const validated = validateCollectionEntity<Invoice>('invoices', normalizedInvoice, `import invoice ${normalizedInvoice.id}`);
            if (this.shouldArchiveInvoiceOnImport(validated, importNow)) archivedInvoicesList.push(validated);
            else activeInvoicesList.push(validated);
        }
        const activeExpensesList: Expense[] = [];
        const archivedExpensesList: Expense[] = [];
        for (const expense of data.expenses || []) {
            const validated = validateCollectionEntity<Expense>('expenses', expense, `import expense ${expense.id}`);
            if (this.shouldArchiveExpenseOnImport(validated, importNow)) archivedExpensesList.push(validated);
            else activeExpensesList.push(validated);
        }
        const validatedPreferences = validateCollectionEntity<Preferences>('preferences', data.preferences || {}, 'import preferences');

        this.coreDoc.transact(() => {
            for (const validated of coreProjects) {
                (this.projects as any).set(validated.id, objectToYMap(validated as unknown as Record<string, unknown>));
            }
            for (const validated of activeTasks) {
                (this.tasks as any).set(validated.id, objectToYMap(validated as unknown as Record<string, unknown>));
            }
            for (const validated of activeInvoicesList) {
                (this.invoices as any).set(validated.id, objectToYMap(validated as unknown as Record<string, unknown>));
            }
            for (const method of data.paymentMethods || []) {
                const validated = validateCollectionEntity<PaymentMethod>('paymentMethods', method, `import payment method ${method.id}`);
                (this.paymentMethods as any).set(validated.id, objectToYMap(validated as unknown as Record<string, unknown>));
            }
            for (const category of data.expenseCategories || []) {
                const validated = validateCollectionEntity<ExpenseCategory>('expenseCategories', category, `import expense category ${category.id}`);
                (this.expenseCategories as any).set(validated.id, objectToYMap(validated as unknown as Record<string, unknown>));
            }
            for (const taxReturnPeriod of data.taxReturnPeriods || []) {
                const validated = validateCollectionEntity<TaxReturnPeriod>('taxReturnPeriods', taxReturnPeriod, `import tax return period ${taxReturnPeriod.id}`);
                (this.taxReturnPeriods as any).set(validated.id, objectToYMap(validated as unknown as Record<string, unknown>));
            }
            for (const info of data.businessInfos || []) {
                const validated = validateCollectionEntity<BusinessInfo>('businessInfos', info, `import business info ${info.id}`);
                (this.businessInfos as any).set(validated.id, objectToYMap(validated as unknown as Record<string, unknown>));
            }
            for (const asset of data.businessBrandAssets || []) {
                const validated = validateCollectionEntity<BusinessBrandAsset>('businessBrandAssets', asset, `import business brand asset ${asset.id}`);
                (this.businessBrandAssets as any).set(validated.id, objectToYMap(validated as unknown as Record<string, unknown>));
            }
            for (const client of data.clients || []) {
                const validated = validateCollectionEntity<Client>('clients', client, `import client ${client.id}`);
                (this.clients as any).set(validated.id, objectToYMap(validated as unknown as Record<string, unknown>));
            }
            for (const template of data.invoiceTemplates || []) {
                const validated = validateCollectionEntity<InvoiceTemplate>('invoiceTemplates', template, `import invoice template ${template.id}`);
                (this.invoiceTemplates as any).set(validated.id, objectToYMap(validated as unknown as Record<string, unknown>));
            }
            for (const template of data.emailTemplates || []) {
                const validated = validateCollectionEntity<EmailTemplate>('emailTemplates', template, `import email template ${template.id}`);
                (this.emailTemplates as any).set(validated.id, objectToYMap(validated as unknown as Record<string, unknown>));
            }
            for (const validated of activeExpensesList) {
                (this.expenses as any).set(validated.id, objectToYMap(validated as unknown as Record<string, unknown>));
            }
            for (const recurrence of data.expenseRecurrences || []) {
                const validated = validateCollectionEntity<ExpenseRecurrence>('expenseRecurrences', recurrence, `import expense recurrence ${recurrence.id}`);
                (this.expenseRecurrences as any).set(validated.id, objectToYMap(validated as unknown as Record<string, unknown>));
            }
            for (const goal of data.dailyGoals || []) {
                const validated = validateCollectionEntity<DailyGoal>('dailyGoals', goal, `import daily goal ${goal.id}`);
                (this.dailyGoals as any).set(validated.id, objectToYMap(validated as unknown as Record<string, unknown>));
            }
            for (const attachment of data.plannerAttachments || []) {
                const validated = validateCollectionEntity<PlannerAttachment>('plannerAttachments', attachment, `import planner attachment ${attachment.id}`);
                (this.plannerAttachments as any).set(validated.id, objectToYMap(validated as unknown as Record<string, unknown>));
            }
            for (const key of Array.from(this.preferences.keys())) {
                this.preferences.delete(key);
            }
            for (const [key, value] of Object.entries(validatedPreferences)) {
                this.preferences.set(key, value as Preferences[keyof Preferences]);
            }
        });

        if (activeEntriesList.length > 0) {
            this.activeEntriesDoc.transact(() => {
                for (const validated of activeEntriesList) {
                    (this.activeTimeEntries as any).set(validated.id, objectToYMap(validated as unknown as Record<string, unknown>));
                }
            });
        }

        if (archivedTasksList.length > 0 && archivedTasksMap && this._archivedTasksDoc) {
            this._archivedTasksDoc.transact(() => {
                for (const validated of archivedTasksList) {
                    (archivedTasksMap as any).set(validated.id, objectToYMap(validated as unknown as Record<string, unknown>));
                }
            });
        }

        if (archivedInvoicesList.length > 0 && archivedInvoicesMap && this._archivedInvoicesDoc) {
            this._archivedInvoicesDoc.transact(() => {
                for (const validated of archivedInvoicesList) {
                    (archivedInvoicesMap as any).set(validated.id, objectToYMap(validated as unknown as Record<string, unknown>));
                }
            });
        }

        if (archivedExpensesList.length > 0 && archivedExpensesMap && this._archivedExpensesDoc) {
            this._archivedExpensesDoc.transact(() => {
                for (const validated of archivedExpensesList) {
                    (archivedExpensesMap as any).set(validated.id, objectToYMap(validated as unknown as Record<string, unknown>));
                }
            });
        }

        for (const [year, entries] of yearEntriesBuckets) {
            const yearDoc = this.docManager.getDocSync(`entries-${year}` as DocName);
            const yearMap = historicalEntryMaps.get(year);
            if (!yearDoc || !yearMap) continue;
            yearDoc.transact(() => {
                for (const validated of entries) {
                    (yearMap as any).set(validated.id, objectToYMap(validated as unknown as Record<string, unknown>));
                }
            });
        }
    }

    private captureLoadedDocSnapshots(): Record<string, Uint8Array> {
        const snapshots: Record<string, Uint8Array> = {};
        for (const docName of this.docManager.getLoadedDocs()) {
            const doc = this.docManager.getDocSync(docName);
            if (doc) {
                snapshots[docName] = Y.encodeStateAsUpdate(doc);
            }
        }
        return snapshots;
    }

    private async applyRollbackDocSnapshots(rollbackDocs: Record<string, Uint8Array>): Promise<void> {
        for (const [docName, update] of Object.entries(rollbackDocs)) {
            if (!(update instanceof Uint8Array) || update.byteLength === 0) continue;
            const doc = await this.docManager.getDoc(docName as DocName);
            Y.applyUpdate(doc, update);
            if (docName === 'tasks-archived') this._archivedTasksDoc = doc;
            if (docName === 'invoices-archived') this._archivedInvoicesDoc = doc;
            if (docName === 'expenses-archived') this._archivedExpensesDoc = doc;
        }
    }

    /**
     * Replace the local workspace with a validated backup and restore the
     * previous workspace if applying the replacement fails. Active timers are
     * intentionally absent from portable backups, but must survive a failed
     * restore attempt.
     */
    async replaceAllDataWithBackup(data: BackupImportPayload): Promise<void> {
        const validatedData = validateBackupImportPayload(data);
        const rollbackPayload = await this.exportBackupData({
            backupType: 'manual',
        });
        const rollbackDocs = this.captureLoadedDocSnapshots();
        const rollbackTimers = collectValidatedEntities<MultiTimerState>(
            'timers',
            this.timers as any,
            'prepare restore rollback'
        );

        const restoreJournal: RestoreJournalRecord = {
            version: 1,
            operationId: generateId(),
            createdAt: Date.now(),
            rollback: rollbackPayload,
            rollbackDocs,
            rollbackTimers,
            replacement: validatedData,
        };

        // This transaction must commit before the existing workspace is
        // touched. A browser close at any later point can recover the rollback.
        await writeRestoreJournal(restoreJournal);

        const resetWorkspace = async () => {
            await this.clearAllData();
            await this.initialize({ skipRestoreRecovery: true });
        };

        try {
            await resetWorkspace();
            await this.importBackupData(validatedData);
            await this.docManager.flushPersistence();
            await clearRestoreJournal();
        } catch (restoreFailure) {
            try {
                await resetWorkspace();
                if (Object.keys(rollbackDocs).length > 0) {
                    await this.applyRollbackDocSnapshots(rollbackDocs);
                } else {
                    await this.importBackupData(rollbackPayload);
                    this.restoreTimers(rollbackTimers);
                }
                await this.docManager.flushPersistence();
                await clearRestoreJournal();
            } catch (rollbackFailure) {
                const rollbackMessage = rollbackFailure instanceof Error
                    ? rollbackFailure.message
                    : String(rollbackFailure);

                throw new Error(
                    `Restore failed and the previous workspace could not be recovered automatically: ${rollbackMessage}`
                );
            }

            const restoreMessage = restoreFailure instanceof Error
                ? restoreFailure.message
                : String(restoreFailure);

            throw new Error(`Restore failed; the previous workspace was recovered. ${restoreMessage}`);
        }
    }

    /**
     * A journal only remains when a restore did not reach its durable commit
     * barrier. Recover the pre-restore workspace before normal startup so a
     * crash can never expose a partially replaced collection set.
     */
    private async recoverInterruptedRestore(journal: RestoreJournalRecord): Promise<void> {
        try {
            await this.clearAllData();
            await this.initialize({ skipRestoreRecovery: true });
            if (journal.rollbackDocs && Object.keys(journal.rollbackDocs).length > 0) {
                await this.applyRollbackDocSnapshots(journal.rollbackDocs);
            } else {
                await this.importBackupData(journal.rollback);
                this.restoreTimers(journal.rollbackTimers);
            }
            await this.docManager.flushPersistence();
            await clearRestoreJournal();
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            throw new Error(`An interrupted restore was detected, but the previous workspace could not be recovered: ${message}`);
        }
    }

    private restoreTimers(timers: MultiTimerState[]): void {
        this.coreDoc.transact(() => {
            for (const timer of timers) {
                const validatedTimer = validateCollectionEntity<MultiTimerState>(
                    'timers',
                    timer,
                    `restore rollback timer ${timer.projectId}`
                );
                this.timers.set(
                    validatedTimer.projectId,
                    objectToYMap(validatedTimer as unknown as Record<string, unknown>) as any
                );
            }
        });
    }

    // =========================================================================
    // Backups
    // =========================================================================

    /**
     * List all available backups from Google Drive
     */
    async listBackups(): Promise<BackupInfo[]> {
        if (!this.backupManager) return [];
        return this.backupManager.listBackups();
    }

    /**
     * Create a backup on demand
     */
    async createBackup(): Promise<string | null> {
        if (!this.backupManager) {
            throw new Error('Drive not connected');
        }
        return this.backupManager.createBackup();
    }

    /**
     * Download a specific backup's data
     */
    async downloadBackup(fileId: string): Promise<unknown> {
        if (!this.backupManager) {
            throw new Error('Drive not connected');
        }
        return this.backupManager.downloadBackup(fileId);
    }

    /**
     * Delete all backup files from Google Drive
     */
    async deleteAllBackups(): Promise<void> {
        if (!this.backupManager) return;
        return this.backupManager.deleteAllBackups();
    }

    // =========================================================================
    // Reconciliation
    // =========================================================================

    /**
     * Reconcile orphaned timers after sync.
     *
     * When a timer is stopped, two writes happen across different Yjs docs:
     *   1. Time entry created in `entries-active`
     *   2. Timer deleted from `core`
     *
     * If those deltas arrive on another device out of order (or one fails),
     * a "ghost" timer can persist even though its entry already exists.
     *
     * This method detects and cleans up such orphans by matching entries
     * against the specific timer instance that produced them.
     */
    reconcileOrphanedTimers(): void {
        if (!this._coreDoc || !this._activeEntriesDoc) return;

        const timersMap = this._coreDoc.getMap<MultiTimerState>('timers');
        if (timersMap.size === 0) return;

        const stoppedKeys = new Set<string>();

        forEachEntity<TimeEntry>(
            this._activeEntriesDoc.getMap('timeEntries') as Y.Map<string, unknown>,
            (entry) => {
                if (!entry._stoppedTimerKey) {
                    return;
                }

                const timer = readEntity<MultiTimerState>(timersMap.get(entry._stoppedTimerKey));
                if (!timer) {
                    return;
                }

                if (entry._stoppedTimerInstanceId && timer.timerInstanceId === entry._stoppedTimerInstanceId) {
                    stoppedKeys.add(entry._stoppedTimerKey);
                    return;
                }

                // Legacy fallback for timers created before instance IDs existed.
                if (!entry._stoppedTimerInstanceId && !timer.timerInstanceId && entry.taskId === timer.taskId && entry.start === timer.startTime) {
                    stoppedKeys.add(entry._stoppedTimerKey);
                }
            },
        );

        if (stoppedKeys.size === 0) return;

        this._coreDoc.transact(() => {
            for (const key of stoppedKeys) {
                timersMap.delete(key);
            }
        });
    }

    // =========================================================================
    // Cleanup
    // =========================================================================

    /**
     * Clear all data from all collections and IndexedDB databases
     * This is a destructive operation - use for "delete all data" functionality
     */
    async clearAllData(): Promise<void> {
        console.log('[YjsStore] Clearing all data...');

        const persistedDocs = await this.docManager.listPersistedDocs();

        // Disconnect from cloud sync first. This does not revoke or delete
        // provider data; the account flow owns those separate operations.
        this.driveProvider?.disconnect();
        this.driveProvider = null;
        this.backupManager = null;
        this.activeCloudProviderId = null;

        // Close in-memory docs while keeping the cross-tab control channel alive
        // so subsequent in-app clears/restores still coordinate with peer tabs.
        if (typeof this.docManager.closeDocsForReset === 'function') {
            await this.docManager.closeDocsForReset();
        } else {
            this.docManager.destroy();
        }

        // Collect all potential database names to delete
        // 1. Standard docs
        const docsToDelete = new Set<DocName>([
            'core',
            'entries-active',
            'tasks-archived',
            'expenses-archived',
            'invoices-archived'
        ]);

        for (const docName of persistedDocs) {
            docsToDelete.add(docName);
        }
        
        // 2. Add discovered persisted/loaded docs, including historical years outside the default range
        // 3. Keep the default year range as a fallback for browsers without indexedDB.databases()
        const currentYear = new Date().getFullYear();
        const fallbackEndYear = Math.max(currentYear + 10, 2035);

        for (let year = 2000; year <= fallbackEndYear; year++) {
            docsToDelete.add(`entries-${year}` as DocName);
        }

        // Delete all databases using the correct prefix via DocManager
        await this.docManager.deleteDatabases(Array.from(docsToDelete));

        this._coreDoc = null;
        this._activeEntriesDoc = null;
        this._archivedTasksDoc = null;
        this._archivedInvoicesDoc = null;
        this._archivedExpensesDoc = null;
        this._lazyDocLoads.clear();
        this._lazyDocsSynced.clear();
        this.disconnectedDirtyDocHandlers.clear();
        this.clearDisconnectedDirtyDocs();
        clearSyncPersistence(this.activeSyncScope);
        this._isReady = false;

        console.log('[YjsStore] All data cleared');
    }

    /**
     * Destroy the store and cleanup all resources
     */
    destroy(): void {
        console.log('[YjsStore] Destroying...');
        this.driveProvider?.disconnect();
        this.driveProvider = null;
        this.backupManager = null;
        this.activeCloudProviderId = null;
        this.docManager.destroy();
        this._coreDoc = null;
        this._activeEntriesDoc = null;
        this._archivedTasksDoc = null;
        this._archivedInvoicesDoc = null;
        this._archivedExpensesDoc = null;
        this._lazyDocLoads.clear();
        this._lazyDocsSynced.clear();
        this.disconnectedDirtyDocHandlers.clear();
        this.clearDisconnectedDirtyDocs();
        this._isReady = false;
    }

    // =========================================================================
    // Internal Helpers
    // =========================================================================

    private assertReady(): void {
        if (!this._isReady) {
            throw new Error('[YjsStore] Store not initialized. Call initialize() first.');
        }
    }

    private shouldArchiveTimeEntryOnImport(entry: TimeEntry, now: number = Date.now()): boolean {
        return entry.start < now - NINETY_DAYS_MS;
    }

    private shouldArchiveInvoiceOnImport(invoice: Invoice, now: number = Date.now()): boolean {
        if (invoice.status !== 'paid' || typeof invoice.paidAt !== 'number') {
            return false;
        }

        return new Date(invoice.paidAt).getFullYear() < new Date(now).getFullYear();
    }

    private shouldArchiveExpenseOnImport(expense: Expense, now: number = Date.now()): boolean {
        if (!expense?.date) {
            return false;
        }

        const parsedDate = parseStoredDate(expense.date);
        if (!parsedDate) {
            return false;
        }

        if (parsedDate.getTime() >= now - NINETY_DAYS_MS) {
            return false;
        }

        const isPaid = expense.paymentStatus === 'paid';
        const isBillableUnbilled = expense.billable && expense.billingStatus === 'unbilled';

        return isPaid && !isBillableUnbilled;
    }

    private trackDocForDisconnectedChanges(docName: DocName, doc: Y.Doc): void {
        if (this.disconnectedDirtyDocHandlers.has(docName)) {
            return;
        }

        const handler: DocUpdateHandler = (_update, origin) => {
            if (origin === 'remote') {
                return;
            }

            if (this.driveProvider?.isConnected()) {
                return;
            }

            this.markDisconnectedDirtyDoc(docName);
        };

        doc.on('update', handler);
        this.disconnectedDirtyDocHandlers.set(docName, handler);
    }

    private markDisconnectedDirtyDoc(docName: DocName): void {
        if (this.disconnectedDirtyDocs.has(docName)) {
            return;
        }

        this.disconnectedDirtyDocs.add(docName);
        this.persistDisconnectedDirtyDocs();
    }

    private getDisconnectedDirtyDocs(): DocName[] {
        return Array.from(this.disconnectedDirtyDocs);
    }

    private isDisconnectedDirtyDoc(docName: DocName): boolean {
        return this.disconnectedDirtyDocs.has(docName);
    }

    private shouldBootstrapRemotePullOnManualConnect(): boolean {
        return !this.docManager.getLoadedDocs().some((docName) => this.docHasMeaningfulLocalData(docName));
    }

    private docHasMeaningfulLocalData(docName: DocName): boolean {
        const doc = this.docManager.getDocSync(docName);
        if (!doc) {
            return false;
        }

        if (docName === 'core') {
            return [
                'projects',
                'tasks',
                'clients',
                'businessInfos',
                'businessBrandAssets',
                'invoiceTemplates',
                'emailTemplates',
                'paymentMethods',
                'expenseCategories',
                'taxReturnPeriods',
                'expenses',
                'expenseRecurrences',
                'timers',
                'plannerAttachments',
                'dailyGoals',
                'invoices',
            ].some((mapName) => doc.getMap(mapName).size > 0)
                || (doc.share.has('invoiceBillingOperations')
                    && doc.getMap('invoiceBillingOperations').size > 0);
        }

        if (docName === 'entries-active' || /^entries-\d{4}$/.test(docName)) {
            return doc.getMap('timeEntries').size > 0;
        }

        if (docName === 'tasks-archived') {
            return doc.getMap('tasks').size > 0;
        }

        if (docName === 'expenses-archived') {
            return doc.getMap('expenses').size > 0;
        }

        if (docName === 'invoices-archived') {
            return doc.getMap('invoices').size > 0;
        }

        return false;
    }

    private canClearDisconnectedDirtyDocsAfterSync(): boolean {
        if (!this.driveProvider) {
            return false;
        }

        const state = this.driveProvider.getState();
        return state !== 'offline' && state !== 'error' && !this.driveProvider.hasLocalChangesToPush();
    }

    private clearDisconnectedDirtyDocs(docNames?: DocName[]): void {
        if (!docNames) {
            this.disconnectedDirtyDocs.clear();
            this.persistDisconnectedDirtyDocs();
            return;
        }

        if (docNames.length === 0) {
            return;
        }

        let changed = false;

        for (const docName of docNames) {
            if (this.disconnectedDirtyDocs.delete(docName)) {
                changed = true;
            }
        }

        if (changed) {
            this.persistDisconnectedDirtyDocs();
        }
    }

    private readDisconnectedDirtyDocs(): Set<DocName> {
        if (typeof localStorage === 'undefined') {
            return new Set();
        }

        return new Set(
            getDisconnectedDirtyDocNames(this.activeSyncScope)
                .filter((docName): docName is DocName => docName.length > 0),
        );
    }

    private persistDisconnectedDirtyDocs(): void {
        if (typeof localStorage === 'undefined') {
            return;
        }

        setDisconnectedDirtyDocNames(Array.from(this.disconnectedDirtyDocs), this.activeSyncScope);
    }
}

// =============================================================================
// Singleton Instance
// =============================================================================

let storeInstance: YjsStore | null = null;

/**
 * Get the singleton YjsStore instance
 */
export function getYjsStore(): YjsStore {
    if (!storeInstance) {
        storeInstance = new YjsStore();
    }
    return storeInstance;
}

/**
 * Reset the store (for testing or logout)
 */
export function resetYjsStore(): void {
    storeInstance?.destroy();
    storeInstance = null;
}
