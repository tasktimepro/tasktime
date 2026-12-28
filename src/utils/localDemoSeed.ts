import { parseBackupImportJson, type NormalizedBackupImportPayload } from '@/utils/backupData';

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export const isLocalDemoModeActive = ({
    isDevelopment = import.meta.env.DEV,
    demoModeEnv = import.meta.env.VITE_LOCAL_DEMO_MODE,
    hostname = typeof window === 'undefined' ? '' : window.location.hostname,
}: {
    isDevelopment?: boolean;
    demoModeEnv?: unknown;
    hostname?: string;
} = {}): boolean => {
    return Boolean(isDevelopment && demoModeEnv === 'true' && LOOPBACK_HOSTS.has(hostname));
};

export interface DemoSeedStoreLike {
    projects: { size: number };
    invoices: { size: number };
    expenses: { size: number };
    replaceAllDataWithBackup: (data: NormalizedBackupImportPayload) => Promise<void>;
}

/**
 * Automatically hydrate an empty isolated local dev demo workspace (or reset it
 * when `?resetDemo=1` is present) from the dev-only Vite middleware endpoint.
 */
export async function maybeSeedLocalDemoWorkspace({
    store,
    fetchImpl = globalThis.fetch,
    locationLike = typeof window === 'undefined' ? null : window.location,
    historyLike = typeof window === 'undefined' ? null : window.history,
    storageLike = typeof window === 'undefined' ? null : window.localStorage,
    isDevelopment = import.meta.env.DEV,
    demoModeEnv = import.meta.env.VITE_LOCAL_DEMO_MODE,
}: {
    store: DemoSeedStoreLike;
    fetchImpl?: typeof fetch;
    locationLike?: Pick<Location, 'hostname' | 'href' | 'search'> | null;
    historyLike?: Pick<History, 'replaceState'> | null;
    storageLike?: Pick<Storage, 'setItem'> | null;
    isDevelopment?: boolean;
    demoModeEnv?: unknown;
}): Promise<boolean> {
    if (!isLocalDemoModeActive({
        isDevelopment,
        demoModeEnv,
        hostname: locationLike?.hostname || '',
    })) {
        return false;
    }

    const params = new URLSearchParams(locationLike?.search || '');
    const forceReset = params.get('resetDemo') === '1';
    const isStoreEmpty = store.projects.size === 0
        && store.invoices.size === 0
        && store.expenses.size === 0;

    if (!forceReset && !isStoreEmpty) {
        return false;
    }

    const response = await fetchImpl('/__dev/demo-workspace.json', { cache: 'no-store' });

    if (!response.ok) {
        throw new Error(`Demo workspace endpoint returned HTTP ${response.status}`);
    }

    const jsonText = await response.text();
    const payload = parseBackupImportJson(jsonText);

    await store.replaceAllDataWithBackup(payload);
    storageLike?.setItem('tasktime-onboarding-completed', 'true');

    if (forceReset && locationLike?.href && historyLike) {
        const cleanedUrl = new URL(locationLike.href);
        cleanedUrl.searchParams.delete('resetDemo');
        historyLike.replaceState({}, '', `${cleanedUrl.pathname}${cleanedUrl.search}${cleanedUrl.hash}`);
    }

    return true;
}
