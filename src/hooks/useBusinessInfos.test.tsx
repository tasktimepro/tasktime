import React from 'react';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { YjsContext } from '@/contexts/YjsContext.shared';
import { useBusinessInfos } from './useBusinessInfos';
import { useYjsCollection } from './useYjsCollection';
import { deleteBusinessInfoSafely } from '@/stores/yjs/settingsDeletion';

vi.mock('./useYjsCollection', () => ({ useYjsCollection: vi.fn() }));
vi.mock('@/stores/yjs/settingsDeletion', () => ({
    deleteBusinessInfoSafely: vi.fn(async () => true),
}));

const mockUseYjsCollection = vi.mocked(useYjsCollection);
const mockDeleteBusinessInfoSafely = vi.mocked(deleteBusinessInfoSafely);

describe('useBusinessInfos', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('returns defaultBusinessInfo, updates default selection, and falls back to remove without YjsContext', async () => {
        const update = vi.fn((id, updates) => ({ id, ...updates }));
        const remove = vi.fn(() => true);
        mockUseYjsCollection.mockReturnValue({
            items: [
                { id: 'b1', title: 'Primary', isDefault: true },
                { id: 'b2', title: 'Secondary', isDefault: false },
            ],
            isLoading: false,
            get: vi.fn(),
            create: vi.fn(),
            update,
            remove,
        } as any);

        const { result } = renderHook(() => useBusinessInfos());

        expect(result.current.defaultBusinessInfo?.id).toBe('b1');

        act(() => {
            result.current.setDefault('b2');
        });
        expect(update).toHaveBeenCalledWith('b1', { isDefault: false });
        expect(update).toHaveBeenCalledWith('b2', { isDefault: true });

        await expect(result.current.deleteBusinessInfo('b2')).resolves.toBe(true);
        expect(remove).toHaveBeenCalledWith('b2');
        expect(mockDeleteBusinessInfoSafely).not.toHaveBeenCalled();
    });

    it('delegates deleteBusinessInfo to deleteBusinessInfoSafely when YjsContext is present', async () => {
        const fakeStore = { id: 'store-1' };
        const remove = vi.fn(() => true);
        mockUseYjsCollection.mockReturnValue({
            items: [{ id: 'b1', title: 'Only' }],
            isLoading: false,
            get: vi.fn(),
            create: vi.fn(),
            update: vi.fn(),
            remove,
        } as any);

        const wrapper = ({ children }: { children: React.ReactNode }) => (
            <YjsContext.Provider value={{ store: fakeStore } as any}>
                {children}
            </YjsContext.Provider>
        );

        const { result } = renderHook(() => useBusinessInfos(), { wrapper });

        expect(result.current.defaultBusinessInfo?.id).toBe('b1');
        await expect(result.current.deleteBusinessInfo('b1')).resolves.toBe(true);
        expect(mockDeleteBusinessInfoSafely).toHaveBeenCalledWith(fakeStore, 'b1');
        expect(remove).not.toHaveBeenCalled();
    });
});
