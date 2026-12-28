import { describe, it, expect } from 'vitest'
import {
    canUndoInvoice,
    createInvoicePaymentCurrencySnapshot,
    createInvoicePaymentCurrencySnapshotFromAmounts,
    extractSequentialNumber,
    getInvoiceSequenceRollback,
    getInvoiceUndoBlockReason,
    getInvoicePaymentExchangeRate,
    getInvoiceProjectFinancials,
    getInvoiceProjectIds,
    getInvoiceProjectRevenueBreakdown,
    getInvoiceProjectTitle,
    getInvoiceStatus,
    getLatestUndoableInvoice,
    getInvoicePaidAtTimestamp,
    getInvoicePaymentCurrencySnapshot,
    getInvoiceStatusAfterMarkingUnpaid,
    getInvoicesForProject,
    getLatestInvoiceForProject,
    getNextSequentialNumberForTemplate,
    getPaidInvoiceConvertedAmount,
    isInvoiceOutstanding,
    isInvoiceRevenueBearing,
    matchesInvoiceStatusFilter,
    normalizeInvoiceRecord,
    resolveCurrentInvoiceTemplate,
} from './invoiceUtils'

describe('invoiceUtils', () => {

    it('returns empty when projectId is missing', () => {

        expect(getInvoicesForProject([], null)).toEqual([])
        expect(getInvoicesForProject([{ projectId: 'p1' }], undefined)).toEqual([])
    })

    it('filters invoices by projectId and guards non-array input', () => {

        const invoices = [
            { id: 'a', projectId: 'p1' },
            { id: 'b', projectId: 'p2' },
            { id: 'c', projectId: 'p1' }
        ]

        expect(getInvoicesForProject(invoices, 'p1')).toEqual([
            { id: 'a', projectId: 'p1' },
            { id: 'c', projectId: 'p1' }
        ])
        expect(getInvoicesForProject(null, 'p1')).toEqual([])
    })

    it('matches multi-project invoices by any linked project id', () => {

        const invoices = [
            { id: 'shared', projectId: 'p1', projectIds: ['p1', 'p2'] },
            { id: 'single', projectId: 'p3' },
        ]

        expect(getInvoiceProjectIds(invoices[0])).toEqual(['p1', 'p2'])
        expect(getInvoicesForProject(invoices, 'p2')).toEqual([
            { id: 'shared', projectId: 'p1', projectIds: ['p1', 'p2'] }
        ])
    })

    it('returns latest invoice by createdAt', () => {

        const invoices = [
            { id: 'old', projectId: 'p1', createdAt: 1 },
            { id: 'new', projectId: 'p1', createdAt: 5 },
            { id: 'other', projectId: 'p2', createdAt: 10 }
        ]

        expect(getLatestInvoiceForProject(invoices, 'p1')).toEqual({
            id: 'new',
            projectId: 'p1',
            createdAt: 5
        })
    })

    it('returns null when no invoices match', () => {

        const invoices = [{ id: 'a', projectId: 'p2', createdAt: 2 }]

        expect(getLatestInvoiceForProject(invoices, 'p1')).toBeNull()
    })

    it('resolves the latest live template and falls back when references are incomplete', () => {

        const liveTemplates = [
            { id: 'tpl-1', name: 'Live Template' }
        ]

        expect(resolveCurrentInvoiceTemplate({
            templateId: 'tpl-1',
            template: { id: 'tpl-old', name: 'Old Template' }
        }, liveTemplates)).toEqual({ id: 'tpl-1', name: 'Live Template' })

        expect(resolveCurrentInvoiceTemplate({
            template: { name: 'Embedded Template' }
        }, liveTemplates)).toEqual({ name: 'Embedded Template' })

        expect(resolveCurrentInvoiceTemplate({
            id: 'inv-legacy',
            invoiceNumber: 'INV-1001',
            projectId: 'project-1'
        }, liveTemplates)).toBeNull()

        expect(resolveCurrentInvoiceTemplate({
            id: 'tpl-1',
            name: 'Stale Template Snapshot'
        }, liveTemplates)).toEqual({ id: 'tpl-1', name: 'Live Template' })

        expect(resolveCurrentInvoiceTemplate(null, liveTemplates)).toBeNull()
    })

    it('extracts sequential numbers only for simple sequential templates', () => {

        const template = {
            useSequentialNumbers: true,
            invoiceNumberFormat: 'INV-{sequential}-A'
        }

        expect(extractSequentialNumber('INV-42-A', template)).toBe(42)
        expect(extractSequentialNumber('WRONG-42-A', template)).toBeNull()
        expect(extractSequentialNumber('INV-abc-A', template)).toBeNull()
        expect(extractSequentialNumber('INV-42-A', {
            useSequentialNumbers: true,
            invoiceNumberFormat: 'INV-{year}-{sequential}'
        })).toBeNull()
    })

    it('computes the next sequential number from existing template invoices', () => {

        const template = {
            id: 'tpl-1',
            currentSequentialNumber: 3,
            useSequentialNumbers: true,
            invoiceNumberFormat: 'INV-{sequential}'
        }

        const invoices = [
            { id: 'inv-1', templateId: 'tpl-1', invoiceNumber: 'INV-4', createdAt: 1 },
            { id: 'inv-2', template: { id: 'tpl-1' }, invoiceNumber: 'INV-6', date: '2026-04-03' },
            { id: 'inv-3', templateId: 'tpl-1', invoiceNumber: 'INV-NaN', createdAt: 2 },
            { id: 'inv-4', templateId: 'tpl-2', invoiceNumber: 'INV-99', createdAt: 3 }
        ]

        expect(getNextSequentialNumberForTemplate(template, invoices)).toBe(7)
        expect(getNextSequentialNumberForTemplate(template, invoices, { excludeInvoiceId: 'inv-2' })).toBe(5)
        expect(getNextSequentialNumberForTemplate({ currentSequentialNumber: 8 }, invoices)).toBe(8)
        expect(getNextSequentialNumberForTemplate(template, [{ id: 'inv-empty', templateId: 'tpl-1', invoiceNumber: 'BAD' }])).toBe(3)
    })

    it('does not reserve numbering or block undo when a newer draft is saved', () => {
        const template = { id: 'tpl-1', currentSequentialNumber: 3, useSequentialNumbers: true, invoiceNumberFormat: 'INV-{sequential}' }
        const finalized = { id: 'final', templateId: 'tpl-1', invoiceNumber: 'INV-3', status: 'sent', createdAt: 1 }
        const draft = { id: 'draft', templateId: 'tpl-1', invoiceNumber: 'INV-99', status: 'draft', createdAt: 2 }
        expect(getNextSequentialNumberForTemplate(template, [finalized, draft])).toBe(4)
        expect(getLatestUndoableInvoice([finalized, draft])).toEqual(finalized)
        expect(getInvoiceUndoBlockReason(draft, [finalized, draft])).toBe('Draft invoices can be deleted without undoing billing.')
    })

    it('characterizes finalized lifecycle precedence and retained-number consumption', () => {

        const referenceDate = new Date('2026-07-14T12:00:00Z')
        const template = {
            id: 'tpl-1',
            currentSequentialNumber: 4,
            useSequentialNumbers: true,
            invoiceNumberFormat: 'INV-{sequential}'
        }
        const invoices = [
            { id: 'draft', templateId: 'tpl-1', invoiceNumber: 'INV-4', status: 'draft', dueDate: '2026-07-01' },
            { id: 'sent', templateId: 'tpl-1', invoiceNumber: 'INV-5', status: 'sent', dueDate: '2026-07-30' },
            { id: 'overdue', templateId: 'tpl-1', invoiceNumber: 'INV-6', status: 'sent', dueDate: '2026-07-01' },
            { id: 'paid', templateId: 'tpl-1', invoiceNumber: 'INV-7', status: 'paid', dueDate: '2026-07-01', paidAt: 1 },
            {
                id: 'canceled',
                templateId: 'tpl-1',
                invoiceNumber: 'INV-8',
                status: 'canceled',
                dueDate: '2026-07-01',
                canceledAt: 2,
                cancellationReason: 'Duplicate invoice'
            },
        ]

        expect(getInvoiceStatus(invoices[0], referenceDate)).toBe('draft')
        expect(getInvoiceStatus(invoices[1], referenceDate)).toBe('sent')
        expect(getInvoiceStatus(invoices[2], referenceDate)).toBe('overdue')
        expect(getInvoiceStatus(invoices[3], referenceDate)).toBe('paid')
        expect(getInvoiceStatus(invoices[4], referenceDate)).toBe('canceled')
        expect(getNextSequentialNumberForTemplate(template, invoices)).toBe(9)
        expect(normalizeInvoiceRecord(invoices[4], referenceDate)).toEqual(expect.objectContaining({
            status: 'canceled',
            canceledAt: 2,
            cancellationReason: 'Duplicate invoice'
        }))
    })

    it('uses date fallbacks when determining the latest invoice for a project', () => {

        const invoices = [
            { id: 'dated', projectId: 'p1', date: '2026-01-10' },
            { id: 'newest', projectId: 'p1', date: '2026-02-15' },
            { id: 'missing-sort', projectId: 'p1' }
        ]

        expect(getLatestInvoiceForProject(invoices, 'p1')).toEqual({
            id: 'newest',
            projectId: 'p1',
            date: '2026-02-15'
        })
    })

    it('prefers projectIds and breakdowns when normalizing project relationships', () => {

        const normalized = normalizeInvoiceRecord({
            id: 'inv-shared',
            projectId: null,
            projectIds: ['project-2', 'project-1'],
            projectBreakdowns: [
                { projectId: 'project-2', projectTitle: 'Support', clientId: 'client-1', pricingMode: 'flat', totalHours: 0, subtotal: 400 },
                { projectId: 'project-1', projectTitle: 'Build', clientId: 'client-1', pricingMode: 'hourly', totalHours: 4, subtotal: 500 },
            ],
            clientId: 'client-1',
            status: 'sent',
            subtotal: 900,
            total: 900,
            items: [],
            date: '2026-04-15',
        })

        expect(normalized.projectId).toBe('project-2')
        expect(normalized.projectIds).toEqual(['project-2', 'project-1'])
        expect(getInvoiceProjectTitle(normalized)).toBe('Support, Build')
    })

    it('derives per-project financial allocations from shared invoice breakdowns', () => {

        const invoice = {
            id: 'inv-shared',
            projectId: 'project-2',
            projectIds: ['project-2', 'project-1'],
            projectBreakdowns: [
                {
                    projectId: 'project-2',
                    projectTitle: 'Support',
                    clientId: 'client-1',
                    pricingMode: 'flat',
                    totalHours: 0,
                    subtotal: 400,
                    allocatedDiscount: 40,
                    allocatedShipping: 10,
                    allocatedTax: 22,
                    allocatedTotal: 392,
                },
                {
                    projectId: 'project-1',
                    projectTitle: 'Build',
                    clientId: 'client-1',
                    pricingMode: 'hourly',
                    totalHours: 4,
                    subtotal: 500,
                    allocatedDiscount: 50,
                    allocatedShipping: 12.5,
                    allocatedTax: 27.5,
                    allocatedTotal: 490,
                },
            ],
            subtotal: 900,
            discount: 90,
            shipping: 22.5,
            tax: 49.5,
            total: 882,
        }

        expect(getInvoiceProjectRevenueBreakdown(invoice)).toEqual([
            {
                projectId: 'project-2',
                projectTitle: 'Support',
                subtotal: 400,
                totalHours: 0,
                allocatedDiscount: 40,
                allocatedShipping: 10,
                allocatedTax: 22,
                allocatedTotal: 392,
            },
            {
                projectId: 'project-1',
                projectTitle: 'Build',
                subtotal: 500,
                totalHours: 4,
                allocatedDiscount: 50,
                allocatedShipping: 12.5,
                allocatedTax: 27.5,
                allocatedTotal: 490,
            }
        ])
        expect(getInvoiceProjectFinancials(invoice, 'project-1')).toEqual({
            projectId: 'project-1',
            projectTitle: 'Build',
            subtotal: 500,
            totalHours: 4,
            allocatedDiscount: 50,
            allocatedShipping: 12.5,
            allocatedTax: 27.5,
            allocatedTotal: 490,
        })
    })

    it('leaves client-only invoice rows outside project revenue allocations', () => {

        const invoice = {
            id: 'inv-shared-with-client-expense',
            projectId: 'project-1',
            projectIds: ['project-1', 'project-2'],
            projectBreakdowns: [
                {
                    projectId: 'project-1',
                    projectTitle: 'Build',
                    clientId: 'client-1',
                    pricingMode: 'hourly',
                    totalHours: 4,
                    subtotal: 400,
                },
                {
                    projectId: 'project-2',
                    projectTitle: 'Support',
                    clientId: 'client-1',
                    pricingMode: 'flat',
                    totalHours: 0,
                    subtotal: 500,
                },
            ],
            clientExpenseItems: [
                { id: 'expense-1', title: 'Travel', amount: 100 },
            ],
            subtotal: 1000,
            discount: 100,
            shipping: 0,
            tax: 220,
            total: 1120,
        }

        expect(getInvoiceProjectRevenueBreakdown(invoice)).toEqual([
            {
                projectId: 'project-1',
                projectTitle: 'Build',
                subtotal: 400,
                totalHours: 4,
                allocatedDiscount: 40,
                allocatedShipping: 0,
                allocatedTax: 88,
                allocatedTotal: 448,
            },
            {
                projectId: 'project-2',
                projectTitle: 'Support',
                subtotal: 500,
                totalHours: 0,
                allocatedDiscount: 50,
                allocatedShipping: 0,
                allocatedTax: 110,
                allocatedTotal: 560,
            }
        ])
    })

    it('reconciles multi-project minor-unit remainders to the exact invoice total', () => {

        const breakdown = getInvoiceProjectRevenueBreakdown({
            id: 'inv-rounding',
            projectId: 'project-1',
            projectIds: ['project-1', 'project-2', 'project-3'],
            projectBreakdowns: [
                { projectId: 'project-1', projectTitle: 'One', subtotal: 0.01, totalHours: 0 },
                { projectId: 'project-2', projectTitle: 'Two', subtotal: 0.01, totalHours: 0 },
                { projectId: 'project-3', projectTitle: 'Three', subtotal: 0.01, totalHours: 0 },
            ],
            subtotal: 0.03,
            discount: 0,
            shipping: 0.01,
            tax: 0,
            total: 0.04,
        })

        expect(breakdown.reduce((sum, item) => sum + item.allocatedShipping, 0)).toBe(0.01)
        expect(breakdown.reduce((sum, item) => sum + item.allocatedTotal, 0)).toBe(0.04)
        expect(breakdown.map((item) => item.allocatedTotal)).toEqual([0.02, 0.01, 0.01])
    })

    it('normalizes legacy invoices without items into canonical invoice items', () => {

        const normalized = normalizeInvoiceRecord({
            id: 'inv-1',
            project: { id: 'project-1' },
            client: { id: 'client-1' },
            status: 'sent',
            subtotal: 250,
            totalAmount: 250,
            tasks: [
                { id: 'task-1', title: 'Development', hours: 2, hourlyRate: 100 },
            ],
            additionalTasks: [
                { title: 'Rush fee', useFlatRate: true, flatRate: 50, quantity: 1 },
            ],
            expenseItems: [
                { id: 'exp-1', title: 'Hosting', amount: 25, supplierName: 'AWS' },
            ],
        })

        expect(normalized.projectId).toBe('project-1')
        expect(normalized.clientId).toBe('client-1')
        expect(normalized.total).toBe(250)
        expect(normalized.items).toEqual([
            {
                description: 'Hosting',
                quantity: 1,
                rate: 25,
                amount: 25,
                expenseId: 'exp-1',
                supplierName: 'AWS',
                originalAmount: undefined,
                originalCurrency: undefined,
                exchangeRate: undefined,
            },
            {
                description: 'Development',
                quantity: 2,
                rate: 100,
                amount: 200,
                taskId: 'task-1',
            },
            {
                description: 'Rush fee',
                quantity: 1,
                rate: 50,
                amount: 50,
                taskId: undefined,
            }
        ])
    })

    it('creates and reuses invoice payment currency snapshots', () => {

        const snapshot = createInvoicePaymentCurrencySnapshot({
            invoice: {
                currency: 'USD',
                total: 100,
            },
            preferredCurrency: 'EUR',
            exchangeRates: { USD: 1, EUR: 0.8 },
            capturedAt: 123,
        })

        expect(snapshot).toEqual({
            capturedAt: 123,
            sourceCurrency: 'USD',
            sourceAmount: 100,
            preferredCurrencyAtPayment: 'EUR',
            preferredCurrencyAmount: 80,
        })

        expect(getInvoicePaymentCurrencySnapshot({ paymentCurrencySnapshot: snapshot, currency: 'USD' })).toEqual(snapshot)
        expect(getPaidInvoiceConvertedAmount({ paymentCurrencySnapshot: snapshot, currency: 'USD', total: 100 }, 'EUR')).toEqual({
            amount: 80,
            currency: 'EUR',
            success: true,
            usedSnapshot: true,
        })
        expect(getPaidInvoiceConvertedAmount({ paymentCurrencySnapshot: snapshot, currency: 'USD', total: 100 }, 'USD')).toEqual({
            amount: 100,
            currency: 'USD',
            success: true,
            usedSnapshot: true,
        })
        expect(getPaidInvoiceConvertedAmount({ paymentCurrencySnapshot: snapshot, currency: 'USD', total: 100 }, 'GBP')).toEqual({
            amount: 100,
            currency: 'USD',
            success: false,
            usedSnapshot: true,
        })
        expect(getInvoicePaymentExchangeRate({ paymentCurrencySnapshot: snapshot })).toBe(0.8)
    })

    it('creates payment snapshots from explicit received amounts', () => {

        expect(createInvoicePaymentCurrencySnapshotFromAmounts({
            sourceCurrency: 'USD',
            sourceAmount: 100,
            preferredCurrency: 'EUR',
            preferredCurrencyAmount: 83.456,
            capturedAt: 123,
        })).toEqual({
            capturedAt: 123,
            sourceCurrency: 'USD',
            sourceAmount: 100,
            preferredCurrencyAtPayment: 'EUR',
            preferredCurrencyAmount: 83.46,
        })
    })

    it('resolves effective payment timestamps for paid invoices without paidAt', () => {

        expect(getInvoicePaidAtTimestamp({
            status: 'paid',
            paidAt: 123,
            date: '2026-04-01',
        })).toBe(123)

        expect(getInvoicePaidAtTimestamp({
            status: 'paid',
            paymentCurrencySnapshot: {
                capturedAt: 456,
                sourceCurrency: 'EUR',
                sourceAmount: 50,
                preferredCurrencyAtPayment: 'EUR',
                preferredCurrencyAmount: 50,
            },
            date: '2026-04-01',
        })).toBe(456)

        expect(getInvoicePaidAtTimestamp({
            status: 'paid',
            date: '2026-04-15',
        })).toBe(new Date('2026-04-15T00:00:00').getTime())

        expect(getInvoicePaidAtTimestamp({
            status: 'paid',
            updatedAt: 789,
        })).toBe(789)

        expect(getInvoicePaidAtTimestamp({
            status: 'paid',
            createdAt: 999,
        })).toBe(999)

        expect(getInvoicePaidAtTimestamp({
            status: 'sent',
            date: '2026-04-15',
        })).toBeNull()
    })

    it('does not create an invoice payment snapshot when source and preferred currencies match', () => {

        expect(createInvoicePaymentCurrencySnapshot({
            invoice: {
                currency: 'EUR',
                total: 100,
            },
            preferredCurrency: 'EUR',
            exchangeRates: { USD: 1, EUR: 0.8 },
            capturedAt: 123,
        })).toBeNull()
    })

    it('rejects cross-currency payment snapshots when conversion cannot be completed', () => {

        expect(() => createInvoicePaymentCurrencySnapshot({
            invoice: {
                currency: 'EUR',
                total: 100,
            },
            preferredCurrency: 'USD',
            exchangeRates: { USD: 1 },
            capturedAt: 123,
        })).toThrow('Missing exchange rate for EUR')
    })

    it('falls back correctly when marking invoices unpaid', () => {

        expect(getInvoiceStatusAfterMarkingUnpaid({ status: 'draft' })).toBe('draft')
        expect(getInvoiceStatusAfterMarkingUnpaid({ status: 'sent', dueDate: '2026-01-01' }, new Date('2026-02-01'))).toBe('overdue')
        expect(getInvoiceStatusAfterMarkingUnpaid({ status: 'sent', dueDate: '2026-03-01' }, new Date('2026-02-01'))).toBe('sent')
    })

    it('keeps lifecycle filters mutually exclusive for canceled invoices', () => {

        const referenceDate = new Date('2026-02-01')
        const fixtures = {
            draft: { status: 'draft', dueDate: '2026-01-01' },
            sent: { status: 'sent', dueDate: '2026-03-01' },
            overdue: { status: 'sent', dueDate: '2026-01-01' },
            paid: { status: 'paid', paidAt: 1, dueDate: '2026-01-01' },
            canceled: {
                status: 'canceled',
                canceledAt: 2,
                cancellationReason: 'Duplicate invoice',
                dueDate: '2026-01-01',
            },
        }

        expect(isInvoiceOutstanding(fixtures.draft, referenceDate)).toBe(false)
        expect(isInvoiceOutstanding(fixtures.sent, referenceDate)).toBe(true)
        expect(isInvoiceOutstanding(fixtures.overdue, referenceDate)).toBe(true)
        expect(isInvoiceOutstanding(fixtures.paid, referenceDate)).toBe(false)
        expect(isInvoiceOutstanding(fixtures.canceled, referenceDate)).toBe(false)
        expect(isInvoiceRevenueBearing(fixtures.draft)).toBe(false)
        expect(isInvoiceRevenueBearing(fixtures.sent)).toBe(true)
        expect(isInvoiceRevenueBearing(fixtures.paid)).toBe(true)
        expect(isInvoiceRevenueBearing(fixtures.canceled)).toBe(false)
        expect(matchesInvoiceStatusFilter(fixtures.canceled, 'canceled', referenceDate)).toBe(true)
        expect(matchesInvoiceStatusFilter(fixtures.canceled, 'overdue', referenceDate)).toBe(false)
        expect(matchesInvoiceStatusFilter(fixtures.canceled, 'outstanding', referenceDate)).toBe(false)
        expect(matchesInvoiceStatusFilter(fixtures.canceled, 'unpaid', referenceDate)).toBe(false)
        expect(matchesInvoiceStatusFilter(fixtures.canceled, 'non-draft', referenceDate)).toBe(true)
        expect(matchesInvoiceStatusFilter(fixtures.canceled, 'all', referenceDate)).toBe(true)
    })

    it('only allows undo for the latest unpaid invoice', () => {

        const invoices = [
            { id: 'inv-1', status: 'sent', createdAt: 1, invoiceNumber: 'INV-1' },
            { id: 'inv-2', status: 'paid', createdAt: 2, invoiceNumber: 'INV-2', paidAt: 2 },
            { id: 'inv-3', status: 'sent', createdAt: 3, invoiceNumber: 'INV-3' },
        ]

        expect(getLatestUndoableInvoice(invoices)).toEqual(invoices[2])
        expect(canUndoInvoice(invoices[2], invoices)).toBe(true)
        expect(getInvoiceUndoBlockReason(invoices[0], invoices)).toBe('Only the latest unpaid invoice can be undone.')
        expect(getInvoiceUndoBlockReason(invoices[1], invoices)).toBe('Paid invoices cannot be undone.')
        expect(getInvoiceUndoBlockReason({
            id: 'inv-canceled',
            status: 'canceled',
            canceledAt: 3,
            cancellationReason: 'Duplicate invoice'
        }, invoices)).toBe('Canceled invoices cannot be undone.')
    })

    it('rolls back template sequence only when the deleted invoice owns the latest number', () => {

        const template = {
            id: 'tpl-1',
            currentSequentialNumber: 8,
            useSequentialNumbers: true,
            invoiceNumberFormat: 'INV-{sequential}'
        }
        const invoices = [
            { id: 'inv-6', templateId: 'tpl-1', invoiceNumber: 'INV-6', createdAt: 1 },
            { id: 'inv-7', templateId: 'tpl-1', invoiceNumber: 'INV-7', createdAt: 2 },
        ]

        expect(getInvoiceSequenceRollback(invoices[1], template, invoices)).toEqual({
            canRollback: true,
            nextSequentialNumber: 7,
            reason: null,
        })

        expect(getInvoiceSequenceRollback(invoices[0], template, invoices)).toEqual({
            canRollback: false,
            nextSequentialNumber: null,
            reason: 'Template sequence has advanced since this invoice was created.',
        })
    })

    it('blocks sequence rollback when remaining invoices already use later numbers', () => {

        const template = {
            id: 'tpl-1',
            currentSequentialNumber: 8,
            useSequentialNumbers: true,
            invoiceNumberFormat: 'INV-{sequential}'
        }
        const invoices = [
            { id: 'inv-7a', templateId: 'tpl-1', invoiceNumber: 'INV-7', createdAt: 1 },
            { id: 'inv-7b', templateId: 'tpl-1', invoiceNumber: 'INV-7', createdAt: 2 },
        ]

        expect(getInvoiceSequenceRollback(invoices[1], template, invoices)).toEqual({
            canRollback: false,
            nextSequentialNumber: null,
            reason: 'Existing invoice numbers prevent rewinding the template sequence.',
        })
    })

    it('returns overdue when marking a past-due paid invoice unpaid (LOW-05) and resets sequence yearly when enabled (MED-13)', () => {
        expect(getInvoiceStatusAfterMarkingUnpaid({
            status: 'paid',
            paidAt: Date.parse('2026-03-10T00:00:00Z'),
            dueDate: '2026-03-01',
        }, new Date('2026-04-01T12:00:00'))).toBe('overdue')

        const yearlyTemplate = {
            id: 'tpl-yearly',
            useSequentialNumbers: true,
            sequentialResetYearly: true,
            sequentialNumberStart: 1,
            currentSequentialNumber: 42,
            lastSequentialYear: 2025,
            invoiceNumberFormat: 'INV-{sequential}',
        }
        const invoices = [
            { id: 'inv-2025', templateId: 'tpl-yearly', invoiceNumber: 'INV-0041', date: '2025-12-20', status: 'sent' },
        ]
        expect(getNextSequentialNumberForTemplate(yearlyTemplate, invoices, { issuedAt: '2026-01-05' })).toBe(1)

        // Supports INV-{year}-{sequential} rollover, legacy null lastSequentialYear inference, and year-scoped increment
        const yearTokenTemplate = {
            id: 'tpl-year-token',
            useSequentialNumbers: true,
            sequentialResetYearly: true,
            sequentialNumberStart: 1,
            currentSequentialNumber: 15,
            lastSequentialYear: null,
            invoiceNumberFormat: 'INV-{year}-{sequential}',
        }
        const legacyInvoices = [
            { id: 'inv-old', templateId: 'tpl-year-token', invoiceNumber: 'INV-2025-0014', date: '2025-12-20', status: 'sent' },
        ]
        expect(getNextSequentialNumberForTemplate(yearTokenTemplate, legacyInvoices, { issuedAt: '2026-01-05' })).toBe(1)
        const with2026Invoice = [
            ...legacyInvoices,
            { id: 'inv-2026-1', templateId: 'tpl-year-token', invoiceNumber: 'INV-2026-0001', date: '2026-01-05', status: 'sent' },
        ]
        expect(getNextSequentialNumberForTemplate(yearTokenTemplate, with2026Invoice, { issuedAt: '2026-01-10' })).toBe(2)
    })
})
