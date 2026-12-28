import { describe, expect, it, vi } from 'vitest';
import { buildDemoWorkspaceBackup } from '../../scripts/generate-demo-data.mjs';
import { isLocalDemoModeActive, maybeSeedLocalDemoWorkspace } from './localDemoSeed';

describe('localDemoSeed', () => {
    it('enables local demo mode only in development on loopback hosts when explicitly opted in', () => {
        expect(isLocalDemoModeActive({ isDevelopment: true, demoModeEnv: 'true', hostname: 'localhost' })).toBe(true);
        expect(isLocalDemoModeActive({ isDevelopment: true, demoModeEnv: 'true', hostname: '127.0.0.1' })).toBe(true);
        expect(isLocalDemoModeActive({ isDevelopment: false, demoModeEnv: 'true', hostname: 'localhost' })).toBe(false);
        expect(isLocalDemoModeActive({ isDevelopment: true, demoModeEnv: 'false', hostname: 'localhost' })).toBe(false);
        expect(isLocalDemoModeActive({ isDevelopment: true, demoModeEnv: 'true', hostname: 'app.tasktime.pro' })).toBe(false);
    });

    it('auto-seeds an empty demo workspace and skips onboarding without touching populated stores', async () => {
        const demoJson = JSON.stringify(buildDemoWorkspaceBackup(new Date(2026, 11, 27)));
        const fetchMock = vi.fn(async () => ({
            ok: true,
            status: 200,
            text: async () => demoJson,
        })) as unknown as typeof fetch;
        const replaceAllDataWithBackup = vi.fn(async () => {});
        const setItem = vi.fn();

        const seeded = await maybeSeedLocalDemoWorkspace({
            store: {
                projects: { size: 0 },
                invoices: { size: 0 },
                expenses: { size: 0 },
                replaceAllDataWithBackup,
            },
            fetchImpl: fetchMock,
            locationLike: { hostname: 'localhost', href: 'http://localhost:3103/reports', search: '' },
            storageLike: { setItem },
            isDevelopment: true,
            demoModeEnv: 'true',
        });

        expect(seeded).toBe(true);
        expect(fetchMock).toHaveBeenCalledWith('/__dev/demo-workspace.json', { cache: 'no-store' });
        expect(replaceAllDataWithBackup).toHaveBeenCalledOnce();
        expect(setItem).toHaveBeenCalledWith('tasktime-onboarding-completed', 'true');

        fetchMock.mockClear();
        replaceAllDataWithBackup.mockClear();

        const skipped = await maybeSeedLocalDemoWorkspace({
            store: {
                projects: { size: 3 },
                invoices: { size: 5 },
                expenses: { size: 2 },
                replaceAllDataWithBackup,
            },
            fetchImpl: fetchMock,
            locationLike: { hostname: 'localhost', href: 'http://localhost:3103/reports', search: '' },
            storageLike: { setItem },
            isDevelopment: true,
            demoModeEnv: 'true',
        });

        expect(skipped).toBe(false);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('re-seeds a populated demo workspace when ?resetDemo=1 is set and cleans the URL parameter', async () => {
        const demoJson = JSON.stringify(buildDemoWorkspaceBackup(new Date(2026, 11, 27)));
        const fetchMock = vi.fn(async () => ({
            ok: true,
            status: 200,
            text: async () => demoJson,
        })) as unknown as typeof fetch;
        const replaceAllDataWithBackup = vi.fn(async () => {});
        const replaceState = vi.fn();

        const seeded = await maybeSeedLocalDemoWorkspace({
            store: {
                projects: { size: 2 },
                invoices: { size: 4 },
                expenses: { size: 3 },
                replaceAllDataWithBackup,
            },
            fetchImpl: fetchMock,
            locationLike: {
                hostname: 'localhost',
                href: 'http://localhost:3103/reports?section=overview&resetDemo=1',
                search: '?section=overview&resetDemo=1',
            },
            historyLike: { replaceState },
            storageLike: { setItem: vi.fn() },
            isDevelopment: true,
            demoModeEnv: 'true',
        });

        expect(seeded).toBe(true);
        expect(replaceAllDataWithBackup).toHaveBeenCalledOnce();
        expect(replaceState).toHaveBeenCalledWith({}, '', '/reports?section=overview');
    });

    it('does nothing outside dev demo mode and surfaces HTTP errors cleanly', async () => {
        const fetchMock = vi.fn(async () => ({
            ok: false,
            status: 500,
            text: async () => 'err',
        })) as unknown as typeof fetch;

        const disabledResult = await maybeSeedLocalDemoWorkspace({
            store: {
                projects: { size: 0 },
                invoices: { size: 0 },
                expenses: { size: 0 },
                replaceAllDataWithBackup: vi.fn(),
            },
            fetchImpl: fetchMock,
            locationLike: { hostname: 'localhost', href: 'http://localhost:3101/', search: '' },
            isDevelopment: false,
            demoModeEnv: 'true',
        });

        expect(disabledResult).toBe(false);

        await expect(maybeSeedLocalDemoWorkspace({
            store: {
                projects: { size: 0 },
                invoices: { size: 0 },
                expenses: { size: 0 },
                replaceAllDataWithBackup: vi.fn(),
            },
            fetchImpl: fetchMock,
            locationLike: { hostname: 'localhost', href: 'http://localhost:3103/', search: '' },
            isDevelopment: true,
            demoModeEnv: 'true',
        })).rejects.toThrow('HTTP 500');
    });
});
