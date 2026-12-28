import React from 'react';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { YjsContext } from '@/contexts/YjsContext.shared';
import { usePaymentMethods } from './usePaymentMethods';
import { useYjsCollection } from './useYjsCollection';
import { deletePaymentMethodSafely } from '@/stores/yjs/settingsDeletion';

vi.mock('./useYjsCollection', () => ({ useYjsCollection: vi.fn() }));
vi.mock('@/stores/yjs/settingsDeletion', () => ({
    deletePaymentMethodSafely: vi.fn(async () => true),
}));

const mockUseYjsCollection = vi.mocked(useYjsCollection);
const mockDeletePaymentMethodSafely = vi.mocked(deletePaymentMethodSafely);

describe('usePaymentMethods', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('returns defaultPaymentMethod, updates default selection, and falls back to remove without YjsContext', async () => {
        const update = vi.fn((id, updates) => ({ id, ...updates }));
        const remove = vi.fn(() => true);
        mockUseYjsCollection.mockReturnValue({
            items: [
                { id: 'p1', title: 'Wire', isDefault: true },
                { id: 'p2', title: 'PayPal', isDefault: false },
            ],
            isLoading: false,
            get: vi.fn(),
            create: vi.fn(),
            update,
            remove,
        } as any);

        const { result } = renderHook(() => usePaymentMethods());

        expect(result.current.defaultPaymentMethod?.id).toBe('p1');

        act(() => {
            result.current.setDefault('p2');
        });
        expect(update).toHaveBeenCalledWith('p1', { isDefault: false });
        expect(update).toHaveBeenCalledWith('p2', { isDefault: true });

        await expect(result.current.deletePaymentMethod('p2')).resolves.toBe(true);
        expect(remove).toHaveBeenCalledWith('p2');
        expect(mockDeletePaymentMethodSafely).not.toHaveBeenCalled();
    });

    it('delegates deletePaymentMethod to deletePaymentMethodSafely when YjsContext is present', async () => {
        const fakeStore = { id: 'store-1' };
        const remove = vi.fn(() => true);
        mockUseYjsCollection.mockReturnValue({
            items: [{ id: 'p1', title: 'Only' }],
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

        const { result } = renderHook(() => usePaymentMethods(), { wrapper });

        expect(result.current.defaultPaymentMethod?.id).toBe('p1');
        await expect(result.current.deletePaymentMethod('p1')).resolves.toBe(true);
        expect(mockDeletePaymentMethodSafely).toHaveBeenCalledWith(fakeStore, 'p1');
        expect(remove).not.toHaveBeenCalled();
    });
});
