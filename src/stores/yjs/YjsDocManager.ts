/**
 * YjsDocManager - Manages multiple Yjs documents with lazy loading
 *
 * Sync contract source of truth: ../../components/sync/README.md
 * 
 * This manager handles the multi-document architecture where:
 * - Core documents are always loaded at startup
 * - On-demand documents are loaded only when needed
 * - Each document is persisted to its own IndexedDB database
 */

import * as Y from 'yjs';
import { IndexeddbPersistence } from 'y-indexeddb';
import type { DocName } from './types';
import {
    listRegisteredPersistedDocs,
    registerPersistedDoc,
    unregisterPersistedDocs,
} from './persistedDocRegistry';

const DATABASE_CONTROL_CHANNEL = 'tasktime-yjs-database-control';
const DATABASE_CLOSE_GRACE_MS = 75;
const DATABASE_CLOSE_ACK_SETTLE_MS = 25;

class BroadcastChannelSync {
    private channel: BroadcastChannel | null;
    private doc: Y.Doc;
    private readonly channelName: string;
    private readonly updateHandler: (update: Uint8Array, origin: unknown) => void;

    constructor(name: string, doc: Y.Doc) {
        this.doc = doc;
        this.channelName = `tasktime-yjs-${name}`;

        if (typeof BroadcastChannel === 'undefined') {
            this.channel = null;
            this.updateHandler = () => {};
            return;
        }

        this.channel = new BroadcastChannel(this.channelName);
        this.updateHandler = (update: Uint8Array, origin: unknown) => {
            if (!this.channel || origin === this || origin === 'remote') {
                return;
            }

            this.channel.postMessage(update);
        };

        this.doc.on('update', this.updateHandler);
        this.channel.onmessage = (event) => {
            const data = event.data;
            if (!data) return;

            if (data instanceof Uint8Array) {
                Y.applyUpdate(this.doc, data, 'remote');
                return;
            }

            if (data instanceof ArrayBuffer) {
                Y.applyUpdate(this.doc, new Uint8Array(data), 'remote');
            }
        };
    }

    destroy(): void {
        if (this.channel) {
            this.channel.close();
        }

        this.doc.off('update', this.updateHandler);
    }
}

interface ManagedDoc {
    doc: Y.Doc;
    persistence: IndexeddbPersistence;
    broadcast: BroadcastChannelSync | null;
    loaded: boolean;
}

/**
 * Manages multiple Yjs documents with lazy loading
 */
export class YjsDocManager {

    private docs: Map<DocName, ManagedDoc> = new Map();
    private loadPromises: Map<DocName, Promise<Y.Doc>> = new Map();
    private errorListeners: Set<(error: Error, docName: DocName) => void> = new Set();
    private externalResetListeners: Set<() => void> = new Set();
    private databaseControlChannel: BroadcastChannel | null = null;
    private pendingDestroyPromises: Promise<unknown>[] = [];

    constructor() {
        this.ensureDatabaseControlChannel();
    }

    private ensureDatabaseControlChannel(): void {
        if (this.databaseControlChannel || typeof BroadcastChannel === 'undefined') return;

        this.databaseControlChannel = new BroadcastChannel(DATABASE_CONTROL_CHANNEL);
        this.databaseControlChannel.onmessage = (event) => {
            if (event.data?.type !== 'prepare-database-deletion') return;

            const requestId = event.data.requestId;
            this.closeManagedDocs();
            const notifyPeer = () => {
                this.databaseControlChannel?.postMessage({
                    type: 'database-handles-closed',
                    requestId,
                });
                for (const listener of this.externalResetListeners) {
                    try {
                        listener();
                    } catch (error) {
                        console.warn('[YjsDocManager] External database reset listener failed:', error);
                    }
                }
            };
            const pending = this.pendingDestroyPromises.splice(0);
            if (pending.length > 0) {
                void Promise.allSettled(pending).finally(notifyPeer);
            } else {
                notifyPeer();
            }
        };
    }

    /**
     * Subscribe to peer-initiated database deletion resets.
     */
    onExternalDatabaseDeletion(callback: () => void): () => void {
        this.externalResetListeners.add(callback);
        return () => this.externalResetListeners.delete(callback);
    }

    /**
     * Subscribe to persistence errors (e.g., IndexedDB quota exceeded)
     */
    onPersistenceError(callback: (error: Error, docName: DocName) => void): () => void {
        this.errorListeners.add(callback);
        return () => this.errorListeners.delete(callback);
    }

    private emitPersistenceError(error: Error, docName: DocName): void {
        for (const callback of this.errorListeners) {
            callback(error, docName);
        }
    }

    /**
     * Check if an error is a storage quota exceeded error
     */
    static isQuotaError(error: unknown): boolean {
        if (error instanceof DOMException) {
            return error.name === 'QuotaExceededError' || error.code === 22;
        }

        const message = error instanceof Error ? error.message : String(error);
        return message.includes('QuotaExceededError') || message.includes('storage quota');
    }

    /**
     * Get or create a document (lazy initialization)
     * Returns a promise that resolves when the document is loaded from IndexedDB
     */
    async getDoc(name: DocName): Promise<Y.Doc> {
        this.ensureDatabaseControlChannel();

        // Return if already loaded
        const existing = this.docs.get(name);
        if (existing?.loaded) {
            return existing.doc;
        }

        // Return existing promise if currently loading
        const existingPromise = this.loadPromises.get(name);
        if (existingPromise) {
            return existingPromise;
        }

        // Start loading
        const loadPromise = this.loadDoc(name);
        this.loadPromises.set(name, loadPromise);

        try {
            const doc = await loadPromise;
            this.loadPromises.delete(name);
            return doc;
        } catch (error) {
            this.loadPromises.delete(name);
            throw error;
        }
    }

    /**
     * Check if a document is loaded
     */
    isLoaded(name: DocName): boolean {
        return this.docs.get(name)?.loaded ?? false;
    }

    /**
     * Get document synchronously (only if already loaded)
     * Returns null if the document is not loaded yet
     */
    getDocSync(name: DocName): Y.Doc | null {
        const managed = this.docs.get(name);
        return managed?.loaded ? managed.doc : null;
    }

    /**
     * Get all loaded document names
     */
    getLoadedDocs(): DocName[] {
        return Array.from(this.docs.entries())
            .filter(([, managed]) => managed.loaded)
            .map(([name]) => name);
    }

    /**
     * Commit a complete Yjs state and await the data transaction itself.
     * The existing y-indexeddb `updates` store is compacted atomically, merging
     * persisted updates first so another tab's unseen work is never discarded.
     * A marker in the separate `custom` store cannot acknowledge these writes.
     */
    async flushPersistence(): Promise<void> {
        await Promise.all(Array.from(this.docs.entries())
            .filter(([, managed]) => managed.loaded)
            .map(async ([name, { doc, persistence }]) => {
                try {
                    if (!persistence.synced || !persistence.db) {
                        throw new Error('Local data is not fully loaded. Wait for loading to finish, then retry.');
                    }
                    await new Promise<void>((resolve, reject) => {
                        const transaction = persistence.db!.transaction(['updates'], 'readwrite');
                        transaction.oncomplete = () => resolve();
                        transaction.onabort = () => reject(transaction.error || new Error('Local data persistence was aborted.'));
                        const updates = transaction.objectStore('updates');
                        const request = updates.getAll();
                        request.onsuccess = () => {
                            try {
                                const state = Y.mergeUpdates([...request.result, Y.encodeStateAsUpdate(doc)]);
                                updates.clear();
                                updates.add(state);
                            } catch (error) {
                                transaction.abort();
                                reject(error);
                            }
                        };
                    });
                } catch (cause) {
                    const error = cause instanceof Error || cause instanceof DOMException ? cause : new Error(String(cause));
                    this.emitPersistenceError(error, name);
                    throw error;
                }
            }));
    }

    async listPersistedDocs(): Promise<DocName[]> {
        const persistedDocs = new Set<DocName>(this.getLoadedDocs());

        try {
            const registeredDocs = await listRegisteredPersistedDocs();
            registeredDocs.forEach((docName) => persistedDocs.add(docName));
        } catch (error) {
            console.warn('[YjsDocManager] Unable to read persisted doc registry:', error);
        }

        if (typeof indexedDB === 'undefined') {
            return Array.from(persistedDocs);
        }

        const indexedDbWithDatabases = indexedDB as IDBFactory & {
            databases?: () => Promise<Array<{ name?: string }>>;
        };

        if (!indexedDbWithDatabases.databases) {
            return Array.from(persistedDocs);
        }

        try {
            const databases = await indexedDbWithDatabases.databases();

            for (const database of databases) {
                const name = database.name;

                if (!name?.startsWith('tasktime-yjs-')) {
                    continue;
                }

                const docName = name.slice('tasktime-yjs-'.length);

                if (docName === 'core'
                    || docName === 'tasks-archived'
                    || docName === 'entries-active'
                    || docName === 'expenses-archived'
                    || docName === 'invoices-archived'
                    || /^entries-\d+$/.test(docName)) {
                    persistedDocs.add(docName as DocName);
                }
            }
        } catch (error) {
            console.warn('[YjsDocManager] Unable to enumerate persisted docs:', error);
        }

        return Array.from(persistedDocs);
    }

    /**
     * Close all managed documents while keeping cross-tab control ready for reuse
     * (used by in-app clearAllData/restoreBackupData).
     */
    async closeDocsForReset(): Promise<void> {
        this.closeManagedDocs();
        const pending = this.pendingDestroyPromises.splice(0);
        if (pending.length > 0) {
            await Promise.allSettled(pending);
        }
        this.ensureDatabaseControlChannel();
    }

    /**
     * Destroy all documents and cleanup
     * Call this when the store is being destroyed
     */
    destroy(): void {
        this.closeManagedDocs();
        this.databaseControlChannel?.close();
        this.databaseControlChannel = null;
    }

    private closeManagedDocs(): void {
        for (const [name, managed] of this.docs) {
            console.log(`[YjsDocManager] Destroying: ${name}`);
            managed.broadcast?.destroy();
            const destroyResult = managed.persistence.destroy() as unknown;
            if (destroyResult && typeof (destroyResult as PromiseLike<unknown>).then === 'function') {
                this.pendingDestroyPromises.push(Promise.resolve(destroyResult));
            }
            managed.doc.destroy();
        }
        this.docs.clear();
        this.loadPromises.clear();
    }

    /**
     * Delete IndexedDB databases for the given doc names
     */
    async deleteDatabases(docNames: DocName[]): Promise<void> {
        if (typeof indexedDB === 'undefined') {
            return;
        }

        const pendingLocalCloses = this.pendingDestroyPromises.splice(0);
        if (pendingLocalCloses.length > 0) {
            await Promise.allSettled(pendingLocalCloses);
        }

        await this.requestPeerDatabaseClose();

        // Delete secondary documents before `core` so an early `onblocked`
        // failure does not remove the primary workspace database first.
        const secondaryDocs = docNames.filter((name) => name !== 'core');
        const coreDocs = docNames.filter((name) => name === 'core');
        const deleteBatch = async (batch: DocName[]) => {
            await Promise.all(batch.map((name) => {
                return new Promise<void>((resolve, reject) => {
                    const databaseName = `tasktime-yjs-${name}`;
                    const request = indexedDB.deleteDatabase(databaseName);
                    request.onsuccess = () => resolve();
                    request.onerror = () => {
                        const detail = request.error?.name ? ` (${request.error.name})` : '';
                        reject(new Error(`Failed to delete local database ${databaseName}${detail}. Your existing data was not replaced.`));
                    };
                    request.onblocked = () => {
                        reject(new Error(`Unable to delete local database ${databaseName}. Close other TaskTime Pro tabs and try again; your existing data was not replaced.`));
                    };
                });
            }));
        };
        if (secondaryDocs.length > 0) {
            await deleteBatch(secondaryDocs);
        }
        if (coreDocs.length > 0) {
            await deleteBatch(coreDocs);
        }

        const indexedDbWithDatabases = indexedDB as IDBFactory & {
            databases?: () => Promise<Array<{ name?: string }>>;
        };

        if (indexedDbWithDatabases.databases) {
            const databases = await indexedDbWithDatabases.databases();
            const remaining = new Set(databases.map((database) => database.name));
            const failed = docNames.find((docName) => remaining.has(`tasktime-yjs-${docName}`));

            if (failed) {
                throw new Error(`Local database tasktime-yjs-${failed} still exists after deletion. Your existing data was not replaced.`);
            }
        }

        try {
            await unregisterPersistedDocs(docNames);
        } catch (error) {
            console.warn('[YjsDocManager] Unable to update persisted doc registry after deletion:', error);
        }
    }

    private async requestPeerDatabaseClose(): Promise<void> {
        if (typeof BroadcastChannel === 'undefined') return;

        const requestId = crypto.randomUUID();
        const channel = new BroadcastChannel(DATABASE_CONTROL_CHANNEL);
        await new Promise<void>((resolve) => {
            let settled = false;
            let ackTimer: ReturnType<typeof setTimeout> | null = null;
            const finish = () => {
                if (settled) return;
                settled = true;
                if (ackTimer) clearTimeout(ackTimer);
                clearTimeout(maxTimer);
                resolve();
            };
            const maxTimer = setTimeout(finish, DATABASE_CLOSE_GRACE_MS);
            channel.onmessage = (event) => {
                if (event.data?.type === 'database-handles-closed' && event.data?.requestId === requestId) {
                    if (ackTimer) clearTimeout(ackTimer);
                    ackTimer = setTimeout(finish, DATABASE_CLOSE_ACK_SETTLE_MS);
                }
            };
            channel.postMessage({
                type: 'prepare-database-deletion',
                requestId,
            });
        });
        channel.close();
    }

    /**
     * Attach error observation to y-indexeddb's internal IDBDatabase handle.
     * y-indexeddb@9.x never emits 'error' on failed opens or QuotaExceededError
     * write aborts, so wrapping transaction abort/error surfaces them reliably.
     */
    private attachIndexedDbErrorForwarding(
        persistence: IndexeddbPersistence,
        name: DocName,
        onInitialOpenError?: (error: Error) => void,
    ): void {
        const dbPromise = (persistence as unknown as { _db?: Promise<IDBDatabase | null> })._db;
        if (!dbPromise || typeof dbPromise.then !== 'function') return;

        void dbPromise.then((db) => {
            if (!db || typeof db.transaction !== 'function') return;
            const originalTransaction = db.transaction.bind(db);
            db.transaction = ((storeNames: string | Iterable<string>, mode?: IDBTransactionMode, options?: IDBTransactionOptions) => {
                const tx = originalTransaction(storeNames, mode, options);
                if (mode === 'readwrite') {
                    let reported = false;
                    const reportFailure = (fallbackMessage: string) => {
                        if (reported) return;
                        reported = true;
                        const err = tx.error ?? new Error(fallbackMessage);
                        this.emitPersistenceError(err as Error, name);
                    };
                    tx.addEventListener('abort', () => {
                        reportFailure(`IndexedDB write transaction aborted for ${name}`);
                    });
                    tx.addEventListener('error', () => {
                        reportFailure(`IndexedDB write transaction failed for ${name}`);
                    });
                }
                return tx;
            }) as IDBDatabase['transaction'];
        }).catch((cause) => {
            const error = cause instanceof Error || cause instanceof DOMException
                ? (cause as Error)
                : new Error(String(cause));
            if (onInitialOpenError) {
                onInitialOpenError(error);
            } else {
                this.emitPersistenceError(error, name);
            }
        });
    }

    /**
     * Load a document from IndexedDB
     */
    private async loadDoc(name: DocName): Promise<Y.Doc> {
        const doc = new Y.Doc();
        const dbName = `tasktime-yjs-${name}`;
        const persistence = new IndexeddbPersistence(dbName, doc);
        const broadcast = new BroadcastChannelSync(name, doc);

        // Wait for IndexedDB to sync — fail closed on timeout or open error
        // so we never boot into an empty unsynced workspace that drops writes.
        try {
            await new Promise<void>((resolve, reject) => {
                let settled = false;
                const timeout = setTimeout(() => {
                    if (settled) return;
                    settled = true;
                    persistence.off('error', handleInitialLoadError);
                    if (persistence.synced) {
                        resolve();
                        return;
                    }
                    const timeoutError = new Error(`Timed out waiting for local IndexedDB storage to load "${name}".`);
                    console.error(`[YjsDocManager] ${timeoutError.message}`);
                    this.emitPersistenceError(timeoutError, name);
                    reject(timeoutError);
                }, 10_000);

                // Handle errors during initial load
                const handleInitialLoadError = (error: Error) => {
                    if (settled) {
                        this.emitPersistenceError(error, name);
                        return;
                    }
                    settled = true;
                    clearTimeout(timeout);
                    persistence.off('error', handleInitialLoadError);
                    console.error(`[YjsDocManager] Error loading ${name}:`, error);
                    reject(error);
                };

                persistence.on('error', handleInitialLoadError);
                this.attachIndexedDbErrorForwarding(persistence, name, handleInitialLoadError);

                if (persistence.synced) {
                    settled = true;
                    clearTimeout(timeout);
                    persistence.off('error', handleInitialLoadError);
                    console.log(`[YjsDocManager] Loaded: ${name}`);
                    resolve();
                    return;
                }

                persistence.whenSynced.then(() => {
                    if (settled) return;
                    settled = true;
                    clearTimeout(timeout);
                    persistence.off('error', handleInitialLoadError);
                    console.log(`[YjsDocManager] Loaded: ${name}`);
                    resolve();
                }).catch((error: unknown) => {
                    handleInitialLoadError(error instanceof Error ? error : new Error(String(error)));
                });
            });
        } catch (error) {
            broadcast.destroy();
            await Promise.resolve(persistence.destroy()).catch(() => undefined);
            doc.destroy();
            throw error;
        }

        // Subscribe to ongoing persistence errors (e.g., quota exceeded on subsequent writes)
        persistence.on('error', (error: Error) => {
            console.error(`[YjsDocManager] Persistence error for ${name}:`, error);
            this.emitPersistenceError(error, name);
        });

        this.docs.set(name, { doc, persistence, broadcast, loaded: true });

        try {
            await registerPersistedDoc(name);
        } catch (error) {
            console.warn(`[YjsDocManager] Unable to register persisted doc ${name}:`, error);
        }

        return doc;
    }
}
