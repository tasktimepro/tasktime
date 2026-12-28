// @ts-nocheck
import React from 'react'
import { renderHook, act } from '@testing-library/react'
import { vi } from 'vitest'
import { YjsContext } from '@/contexts/YjsContext.shared'
import { useInvoiceTemplates } from './useInvoiceTemplates'
import { useYjsCollection } from './useYjsCollection'
import { deleteInvoiceTemplateSafely } from '@/stores/yjs/settingsDeletion'

vi.mock('./useYjsCollection', () => ({ useYjsCollection: vi.fn() }))
vi.mock('@/stores/yjs/settingsDeletion', () => ({
    deleteInvoiceTemplateSafely: vi.fn(async () => true),
}))

const mockUseYjsCollection = useYjsCollection

describe('useInvoiceTemplates', () => {
    beforeEach(() => {
        vi.clearAllMocks()
    })

    it('sorts templates by name', () => {
        mockUseYjsCollection.mockReturnValue({
            items: [
                { id: 'b', name: 'Beta' },
                { id: 'a', name: 'Alpha' },
            ],
            isLoading: false,
            get: vi.fn(),
            create: vi.fn(),
            update: vi.fn(),
            remove: vi.fn(),
        })

        const { result } = renderHook(() => useInvoiceTemplates())
        expect(result.current.sortedTemplates.map((t) => t.id)).toEqual(['a', 'b'])
    })

    it('returns empty invoice number when template missing and formats prefix/sequence when present', () => {
        const get = vi.fn((id) => (
            id === 't-prefixed'
                ? { id: 't-prefixed', prefix: 'INV-', currentSequentialNumber: 7 }
                : id === 't-default'
                    ? { id: 't-default' }
                    : null
        ))
        mockUseYjsCollection.mockReturnValue({
            items: [],
            isLoading: false,
            get,
            create: vi.fn(),
            update: vi.fn(),
            remove: vi.fn(),
        })

        const { result } = renderHook(() => useInvoiceTemplates())
        expect(result.current.getNextInvoiceNumber('missing')).toBe('')
        expect(result.current.getNextInvoiceNumber('t-prefixed')).toBe('INV-0007')
        expect(result.current.getNextInvoiceNumber('t-default')).toBe('0001')
    })

    it('increments sequential numbers when enabled', () => {
        const update = vi.fn()
        mockUseYjsCollection.mockReturnValue({
            items: [],
            isLoading: false,
            get: vi.fn(() => ({ id: 't1', useSequentialNumbers: true, currentSequentialNumber: 9 })),
            create: vi.fn(),
            update,
            remove: vi.fn(),
        })

        const { result } = renderHook(() => useInvoiceTemplates())

        act(() => {
            result.current.incrementSequentialNumber('t1')
        })

        expect(update).toHaveBeenCalledWith('t1', { currentSequentialNumber: 10 })
    })

    it('skips increment when sequential numbers disabled', () => {
        const update = vi.fn()
        mockUseYjsCollection.mockReturnValue({
            items: [],
            isLoading: false,
            get: vi.fn(() => ({ id: 't1', useSequentialNumbers: false })),
            create: vi.fn(),
            update,
            remove: vi.fn(),
        })

        const { result } = renderHook(() => useInvoiceTemplates())

        act(() => {
            result.current.incrementSequentialNumber('t1')
        })

        expect(update).not.toHaveBeenCalled()
    })

    it('sets a default template and clears prior default', () => {
        const update = vi.fn()
        mockUseYjsCollection.mockReturnValue({
            items: [
                { id: 't1', name: 'A', isDefault: true },
                { id: 't2', name: 'B', isDefault: false },
            ],
            isLoading: false,
            get: vi.fn(),
            create: vi.fn(),
            update,
            remove: vi.fn(),
        })

        const { result } = renderHook(() => useInvoiceTemplates())

        act(() => {
            result.current.setDefault('t2')
        })

        expect(update).toHaveBeenCalledWith('t1', { isDefault: false })
        expect(update).toHaveBeenCalledWith('t2', { isDefault: true })
    })

    it('delegates deleteInvoiceTemplate to safe deletion when YjsContext is available and falls back to remove otherwise', async () => {
        const remove = vi.fn(() => true)
        mockUseYjsCollection.mockReturnValue({
            items: [{ id: 't1', name: 'A' }],
            isLoading: false,
            get: vi.fn(),
            create: vi.fn(),
            update: vi.fn(),
            remove,
        })

        const standalone = renderHook(() => useInvoiceTemplates())
        await expect(standalone.result.current.deleteInvoiceTemplate('t1')).resolves.toBe(true)
        expect(remove).toHaveBeenCalledWith('t1')

        const fakeStore = { id: 'store-1' }
        const wrapper = ({ children }) => (
            <YjsContext.Provider value={{ store: fakeStore }}>
                {children}
            </YjsContext.Provider>
        )
        const connected = renderHook(() => useInvoiceTemplates(), { wrapper })
        await expect(connected.result.current.deleteInvoiceTemplate('t1')).resolves.toBe(true)
        expect(deleteInvoiceTemplateSafely).toHaveBeenCalledWith(fakeStore, 't1')
    })
})
