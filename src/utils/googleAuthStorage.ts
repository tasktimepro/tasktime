import { openDB } from 'idb';
import { captureDebugBundleIncident, captureDebugBundleRecovery } from '@/utils/debugbundle';

/**
 * Session storage for Worker-based auth
 * The session ID is a reference to server-side tokens
 */
interface StoredSession {
    sessionId: string;
    userId: string;
    email: string;
    createdAt: string;
}

const DB_NAME = 'tasktime-db';
const DB_VERSION = 1;
const STORE_NAME = 'app-data';
const TOKEN_KEY = 'google-auth-token';
const SESSION_KEY = 'google-auth-session';
const AUTH_STORAGE_INCIDENT_THROTTLE_MS = 30 * 60 * 1000;

let failedSessionRead: string | undefined;

function captureAuthStorageIncident(
    incidentKey: string,
    message: string,
    error: unknown,
    context: Record<string, unknown>,
    trackRecovery?: (failureRef: string) => void,
): void {

    captureDebugBundleIncident({
        incidentKey,
        name: 'TaskTimeAuthStorageError',
        message,
        error,
        context,
        trackRecovery,
        throttleMs: AUTH_STORAGE_INCIDENT_THROTTLE_MS,
    });
}

const getDB = () => {

    return openDB(DB_NAME, DB_VERSION, {

        upgrade(db) {

            if (!db.objectStoreNames.contains(STORE_NAME)) {

                db.createObjectStore(STORE_NAME);
            }
        },
    });
};

/** Remove credentials persisted by the retired pre-Worker auth design. */
export const clearLegacyStoredToken = async (): Promise<void> => {

    try {

        const db = await getDB();
        try {
            await db.delete(STORE_NAME, TOKEN_KEY);
        } finally {
            db.close?.();
        }

    } catch (error) {

        console.error('Error clearing Google auth token from IndexedDB:', error);
        captureAuthStorageIncident(
            'auth.token_storage_clear_failed',
            'TaskTime Pro could not clear the Google auth token from IndexedDB',
            error,
            { operation: 'clear', storageKind: 'token' },
        );
    }
};

// ============================================================================
// Session Storage (for Worker-based auth)
// ============================================================================

async function readSession(): Promise<StoredSession | null> {

    const previousFailure = failedSessionRead;
    const db = await getDB();
    try {
        const session = await db.get(STORE_NAME, SESSION_KEY) as StoredSession | undefined;
        if (previousFailure && previousFailure === failedSessionRead) {
            failedSessionRead = undefined;
            captureDebugBundleRecovery(previousFailure, 'google_session_read');
        }
        return session ?? null;
    } finally {
        db.close();
    }
}

/** A missing record is null. An unreadable database cannot establish sign-out. */
export const getStoredSession = async (): Promise<StoredSession | null | undefined> => {

    try {
        try {
            return await readSession();
        } catch (error) {
            if (!(error instanceof DOMException)
                || !['AbortError', 'InvalidStateError', 'UnknownError', 'TransactionInactiveError'].includes(error.name)) {
                throw error;
            }
            return await readSession();
        }
    } catch (error) {
        captureAuthStorageIncident(
            'auth.session_storage_read_failed',
            'TaskTime Pro could not read the Google Drive session from IndexedDB',
            error,
            { operation: 'read', storageKind: 'session' },
            failureRef => { failedSessionRead = failureRef; },
        );
        return undefined;
    }
};

export const storeSession = async (session: StoredSession): Promise<void> => {

    try {

        const db = await getDB();
        try {
            await db.put(STORE_NAME, session, SESSION_KEY);
        } finally {
            db.close?.();
        }

    } catch (error) {

        console.error('Error saving session to IndexedDB:', error);
        captureAuthStorageIncident(
            'auth.session_storage_write_failed',
            'TaskTime Pro could not save the Google Drive session to IndexedDB',
            error,
            { operation: 'write', storageKind: 'session' },
        );
        throw new Error('Google Drive session could not be saved.');
    }
};

export const clearStoredSession = async (expectedSessionId?: string): Promise<boolean> => {

    try {

        const db = await getDB();
        try {
            const transaction = db.transaction(STORE_NAME, 'readwrite');
            const stored = await transaction.store.get(SESSION_KEY) as StoredSession | undefined;

            if (expectedSessionId && stored?.sessionId !== expectedSessionId) {
                await transaction.done;
                return false;
            }

            await transaction.store.delete(SESSION_KEY);
            await transaction.done;
            return true;
        } finally {
            db.close?.();
        }

    } catch (error) {

        console.error('Error clearing session from IndexedDB:', error);
        captureAuthStorageIncident(
            'auth.session_storage_clear_failed',
            'TaskTime Pro could not clear the Google Drive session from IndexedDB',
            error,
            { operation: 'clear', storageKind: 'session' },
        );
        return false;
    }
};

export type { StoredSession };
