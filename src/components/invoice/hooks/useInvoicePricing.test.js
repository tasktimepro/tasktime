import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import useInvoicePricing from './useInvoicePricing'
import { getInvoiceDraftItems } from '@/domain/invoices/invoiceDraftDocument'
import { roundMinorUnits } from '@/utils/currencyUtils'

describe('useInvoicePricing', () => {

    const baseParams = {
        invoiceTasks: [],
        additionalTasks: [],
        editableHours: {},
        discountType: 'percentage',
        discountValue: 0,
        shippingAmount: 0,
        taxOverride: { enabled: false, rate: 0 },
        taskFlatRates: {},
        useFlatRate: {},
        taskHourlyRates: {},
        taskQuantities: {},
        selectedTasksForBilling: {},
        mergedSubtasks: {},
        selectedBusinessInfo: null,
        selectedClient: null,
        selectedProject: null
    }

    it('calculates hourly subtotal and totals', () => {

        const { result } = renderHook(() => useInvoicePricing({
            ...baseParams,
            invoiceTasks: [{ id: 'task-1', hours: 2, hourlyRate: 100 }],
            selectedTasksForBilling: { 'task-1': true }
        }))

        expect(result.current.subtotal).toBe(200)
        expect(result.current.total).toBe(200)
        expect(result.current.totalHours).toBe(2)
    })

    it('calculates flat rate with quantity and counts hours', () => {

        const { result } = renderHook(() => useInvoicePricing({
            ...baseParams,
            invoiceTasks: [{ id: 'task-1', hours: 2 }],
            selectedTasksForBilling: { 'task-1': true },
            useFlatRate: { 'task-1': true },
            taskFlatRates: { 'task-1': 50 },
            taskQuantities: { 'task-1': 3 }
        }))

        expect(result.current.subtotal).toBe(150)
        expect(result.current.totalHours).toBe(0)
    })

    it('includes invoice-only expenses in totals', () => {

        const { result } = renderHook(() => useInvoicePricing({
            ...baseParams,
            invoiceOnlyExpenses: [{ amount: 75.5 }]
        }))

        expect(result.current.subtotal).toBe(75.5)
        expect(result.current.total).toBe(75.5)
    })

    it('uses the client default hourly rate for invoice-only hourly tasks', () => {

        const { result } = renderHook(() => useInvoicePricing({
            ...baseParams,
            additionalTasks: [{ hours: 2 }],
            selectedClient: { defaultHourlyRate: 125 }
        }))

        expect(result.current.subtotal).toBe(250)
        expect(result.current.total).toBe(250)
        expect(result.current.totalHours).toBe(2)
    })

    it('merges subtasks and applies hourly rates', () => {

        const { result } = renderHook(() => useInvoicePricing({
            ...baseParams,
            invoiceTasks: [
                { id: 'parent', hours: 1, hourlyRate: 100 },
                { id: 'child', parentTaskId: 'parent', hours: 2, hourlyRate: 50 }
            ],
            selectedTasksForBilling: { parent: true, child: true },
            mergedSubtasks: { parent: true }
        }))

        expect(result.current.subtotal).toBe(200)
        expect(result.current.totalHours).toBe(3)
    })

    it('sums numeric hours without string concatenation', () => {

        const { result } = renderHook(() => useInvoicePricing({
            invoiceTasks: [
                { id: 'hourly', hours: '2', hourlyRate: 50 },
                { id: 'flat', hours: '1', flatRate: 40, useFlatRate: true }
            ],
            additionalTasks: [],
            editableHours: {},
            discountType: 'percentage',
            discountValue: 0,
            shippingAmount: 0,
            taxOverride: { enabled: false, rate: 0, label: 'Tax' },
            taskFlatRates: { flat: 40 },
            useFlatRate: { flat: true },
            taskHourlyRates: {},
            taskQuantities: {},
            selectedTasksForBilling: { hourly: true, flat: true },
            mergedSubtasks: {},
            selectedBusinessInfo: null,
            selectedClient: null,
            selectedProject: null
        }))

        expect(result.current.totalHours).toBe(2)
    })
    it('applies discount, shipping, and tax override', () => {

        const { result } = renderHook(() => useInvoicePricing({
            ...baseParams,
            invoiceTasks: [{ id: 'task-1', hours: 2, hourlyRate: 100 }],
            selectedTasksForBilling: { 'task-1': true },
            discountType: 'percentage',
            discountValue: 10,
            shippingAmount: 20,
            taxOverride: { enabled: true, rate: 10, label: 'Sales Tax' }
        }))

        expect(result.current.subtotal).toBe(200)
        expect(result.current.discount).toBe(20)
        expect(result.current.shipping).toBe(20)
        expect(result.current.tax).toBe(20)
        expect(result.current.total).toBe(220)
        expect(result.current.taxLabel).toBe('Sales Tax')
    })

    it('handles mixed hourly and flat rate tasks', () => {

        const { result } = renderHook(() => useInvoicePricing({
            ...baseParams,
            invoiceTasks: [
                { id: 'hourly', hours: 2, hourlyRate: 100 },
                { id: 'flat', hours: 1 }
            ],
            selectedTasksForBilling: { hourly: true, flat: true },
            useFlatRate: { flat: true },
            taskFlatRates: { flat: 150 },
            taskQuantities: { flat: 1 }
        }))

        expect(result.current.subtotal).toBe(350)
        expect(result.current.totalHours).toBe(2)
    })

    it('honors task useFlatRate metadata when no explicit override state exists', () => {

        const { result } = renderHook(() => useInvoicePricing({
            ...baseParams,
            invoiceTasks: [{ id: 'task-1', hours: 2, flatRate: 150, quantity: 2, useFlatRate: true }],
            selectedTasksForBilling: { 'task-1': true }
        }))

        expect(result.current.subtotal).toBe(300)
        expect(result.current.totalHours).toBe(0)
    })

    it('uses task-level hourly overrides when provided', () => {

        const { result } = renderHook(() => useInvoicePricing({
            ...baseParams,
            invoiceTasks: [{ id: 'task-1', hours: 2, hourlyRate: 50 }],
            selectedTasksForBilling: { 'task-1': true },
            taskHourlyRates: { 'task-1': 80 }
        }))

        expect(result.current.subtotal).toBe(160)
    })

    it('preserves an explicit zero hourly-rate override instead of using a fallback rate', () => {

        const { result } = renderHook(() => useInvoicePricing({
            ...baseParams,
            invoiceTasks: [{ id: 'task-1', hours: 2, hourlyRate: 50 }],
            selectedTasksForBilling: { 'task-1': true },
            taskHourlyRates: { 'task-1': '0' },
            selectedProject: { hourlyRate: 100 },
            selectedClient: { defaultHourlyRate: 125 }
        }))

        expect(result.current.subtotal).toBe(0)
        expect(result.current.totalHours).toBe(2)
    })

    it('falls back to the stored flat quantity while the quantity input is empty', () => {

        const { result } = renderHook(() => useInvoicePricing({
            ...baseParams,
            invoiceTasks: [{ id: 'task-1', hours: 0, flatRate: 100, quantity: 5, useFlatRate: true }],
            selectedTasksForBilling: { 'task-1': true },
            taskQuantities: { 'task-1': '' }
        }))

        expect(result.current.subtotal).toBe(500)
        expect(result.current.totalHours).toBe(0)
    })

    it('does not partially parse malformed hours when calculating the preview', () => {

        const { result } = renderHook(() => useInvoicePricing({
            ...baseParams,
            invoiceTasks: [{ id: 'task-1', hours: 25, hourlyRate: 55 }],
            selectedTasksForBilling: { 'task-1': true },
            editableHours: { 'task-1': '25.3x' }
        }))

        expect(result.current.subtotal).toBe(0)
        expect(result.current.totalHours).toBe(0)
    })

    it('rounds totals to two decimals', () => {

        const { result } = renderHook(() => useInvoicePricing({
            ...baseParams,
            invoiceTasks: [{ id: 'task-1', hours: 1.3333, hourlyRate: 99.999 }],
            selectedTasksForBilling: { 'task-1': true }
        }))

        expect(result.current.subtotal).toBe(133.33)
        expect(result.current.total).toBe(133.33)
    })

    it('skips tax when client disables tax', () => {

        const { result } = renderHook(() => useInvoicePricing({
            ...baseParams,
            invoiceTasks: [{ id: 'task-1', hours: 1, hourlyRate: 100 }],
            selectedTasksForBilling: { 'task-1': true },
            selectedBusinessInfo: { taxEnabled: true, taxRate: 20, taxLabel: 'VAT' },
            selectedClient: { disableTax: true }
        }))

        expect(result.current.tax).toBe(0)
        expect(result.current.taxRate).toBe(0)
    })

    it('keeps subtotal, discount, tax, and total balanced to the cent and clamps excessive fixed discounts (HIGH-08, MED-11)', () => {
        const { result } = renderHook(() => useInvoicePricing({
            ...baseParams,
            invoiceTasks: [{ id: 'task-1', hours: 1, hourlyRate: 10.05 }],
            selectedTasksForBilling: { 'task-1': true },
            discountType: 'percentage',
            discountValue: 10,
            taxOverride: { enabled: true, rate: 10, label: 'Tax' },
        }))

        expect(result.current.subtotal).toBe(10.05)
        expect(result.current.discount).toBe(1.01)
        expect(result.current.tax).toBe(0.9)
        expect(result.current.total).toBe(9.94)

        const { result: clamped } = renderHook(() => useInvoicePricing({
            ...baseParams,
            invoiceTasks: [{ id: 'task-1', hours: 1, hourlyRate: 50 }],
            selectedTasksForBilling: { 'task-1': true },
            discountType: 'fixed',
            discountValue: 120,
            taxOverride: { enabled: true, rate: 20, label: 'Tax' },
        }))

        expect(clamped.current.discount).toBe(50)
        expect(clamped.current.tax).toBe(0)
        expect(clamped.current.total).toBe(0)

        const { result: explicitZero } = renderHook(() => useInvoicePricing({
            ...baseParams,
            invoiceTasks: [{ id: 'task-1', hours: 2, hourlyRate: 0 }],
            selectedTasksForBilling: { 'task-1': true },
            selectedClient: { defaultHourlyRate: 100 },
        }))

        expect(explicitZero.current.subtotal).toBe(0)

        // Null project/task rate must fall back cleanly to client.defaultHourlyRate (MED-11)
        const { result: clientFallback } = renderHook(() => useInvoicePricing({
            ...baseParams,
            invoiceTasks: [{ id: 'task-1', hours: 2, hourlyRate: null, projectHourlyRate: null }],
            selectedTasksForBilling: { 'task-1': true },
            selectedProject: { id: 'p1', hourlyRate: null },
            selectedClient: { id: 'c1', defaultHourlyRate: 120 },
        }))

        expect(clientFallback.current.subtotal).toBe(240)

        // 0.5h @ 71.71 + 3 * 0.33h @ 10.11 must match identically between useInvoicePricing and getInvoiceDraftItems (HIGH-08)
        const trickyTasks = [
            { id: 't1', title: 'A', hours: 0.5, hourlyRate: 71.71, projectHourlyRate: 71.71 },
            { id: 't2', title: 'B', hours: 0.33, hourlyRate: 10.11, projectHourlyRate: 10.11 },
            { id: 't3', title: 'C', hours: 0.33, hourlyRate: 10.11, projectHourlyRate: 10.11 },
            { id: 't4', title: 'D', hours: 0.33, hourlyRate: 10.11, projectHourlyRate: 10.11 },
        ]
        const { result: trickyPricing } = renderHook(() => useInvoicePricing({
            ...baseParams,
            invoiceTasks: trickyTasks,
            selectedTasksForBilling: { t1: true, t2: true, t3: true, t4: true },
        }))
        const draftItems = getInvoiceDraftItems({ id: 'inv-1', tasks: trickyTasks, items: [] })
        const draftSubtotal = roundMinorUnits(draftItems.reduce((sum, item) => sum + item.amount, 0))
        expect(trickyPricing.current.subtotal).toBe(45.88)
        expect(draftSubtotal).toBe(45.88)
    })
})
