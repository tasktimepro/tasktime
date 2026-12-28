import * as Y from 'yjs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const STORAGE_KEY = 'tasktime-disconnected-dirty-docs'
const SCOPED_STORAGE_KEY = 'tasktime-disconnected-dirty-docs-v2:google-drive:0'
const NEXT_GOOGLE_SCOPED_STORAGE_KEY = 'tasktime-disconnected-dirty-docs-v2:google-drive:1'
const DROPBOX_SCOPED_STORAGE_KEY = 'tasktime-disconnected-dirty-docs-v2:dropbox:3'
const SYNC_STATE_STORAGE_KEY = 'tasktime-sync-state'

const { docs, providerInstances, storage, providerMockState, deletedDatabaseCalls, restoreJournalState } = vi.hoisted(() => ({
    docs: new Map(),
    providerInstances: [],
    storage: new Map(),
    deletedDatabaseCalls: [],
    providerMockState: {
        hasLocalChangesToPush: false,
        pendingDocNames: [],
        isConnected: true,
    },
    restoreJournalState: {
        record: null,
    },
}))

vi.mock('./restoreJournal', () => ({
    readRestoreJournal: vi.fn(async () => restoreJournalState.record),
    writeRestoreJournal: vi.fn(async (record) => {
        restoreJournalState.record = structuredClone(record)
    }),
    clearRestoreJournal: vi.fn(async () => {
        restoreJournalState.record = null
    }),
}))

vi.mock('./YjsDocManager', async () => {
    const Yjs = await import('yjs')

    return {
        YjsDocManager: class {
            async getDoc(name) {
                if (!docs.has(name)) {
                    docs.set(name, new Yjs.Doc())
                }

                return docs.get(name)
            }

            isLoaded(name) {
                return docs.has(name)
            }

            getDocSync(name) {
                return docs.get(name) ?? null
            }

            getLoadedDocs() {
                return Array.from(docs.keys())
            }

            async listPersistedDocs() {
                return Array.from(docs.keys())
            }

            destroy() {
                docs.forEach((doc) => doc.destroy())
                docs.clear()
            }

            async deleteDatabases(docNames) {
                deletedDatabaseCalls.push(docNames)
            }

            async flushPersistence() {}
        }
    }
})

vi.mock('./providers/CloudSyncProvider', () => {
    class ProviderMock {
        constructor(...args) {
            this.constructorArgs = args
            this.markDocsForFullStateUpload = vi.fn()
            this.setSyncMode = vi.fn()
            this.getManifest = vi.fn(() => ({}))
            this.isWorkspaceHistoryReady = vi.fn(() => true)
            this.onSyncComplete = vi.fn()
            this.connect = vi.fn(async () => {})
            this.disconnect = vi.fn()
            this.isConnected = vi.fn(() => providerMockState.isConnected)
            this.getState = vi.fn(() => 'idle')
            this.hasLocalChangesToPush = vi.fn(() => providerMockState.hasLocalChangesToPush)
            this.getPendingDocNames = vi.fn(() => providerMockState.pendingDocNames)
            this.sync = vi.fn(async () => {})
            this.syncAndSubscribeDoc = vi.fn(async () => {})
            this.wipeCloudData = vi.fn(async () => {})
            this.replaceMovedCloudWorkspace = vi.fn(async (_expectedTarget, deleteBackups) => {
                await deleteBackups()
            })
            this.getEntryYears = vi.fn(() => [])
            providerInstances.push(this)
        }
    }

    return {
        YjsCloudSyncProvider: ProviderMock,
        YjsDriveProvider: ProviderMock,
        withCloudSyncExclusiveLock: vi.fn(async (operation) => ({
            acquired: true,
            value: await operation({}),
        })),
    }
})

vi.mock('./providers/BackupManager', () => {
    class BackupManagerMock {
        async maybeCreateBackup() {}
        deleteAllBackups = vi.fn(async () => {})
    }

    return {
        BackupManager: BackupManagerMock,
        CloudBackupManager: BackupManagerMock,
    }
})

import { YjsStore } from './YjsStore.ts'

function objectToYMap(data) {
    const map = new Y.Map()
    Object.entries(data).forEach(([key, value]) => {
        if (value !== undefined) {
            map.set(key, value)
        }
    })
    return map
}

function readStored(map, id) {
    const value = map.get(id)
    return value instanceof Y.Map ? Object.fromEntries(value.entries()) : value
}

const BILLING_OPERATION_PHASES = [
    'prepared',
    'entries-applied',
    'expenses-applied',
    'tasks-applied',
    'core-links-applied',
    'invoice-applied',
    'complete',
]

describe('YjsStore reconnect sync tracking', () => {
    beforeEach(() => {
        storage.clear()
        localStorage.getItem.mockImplementation((key) => storage.get(key))
        localStorage.setItem.mockImplementation((key, value) => {
            storage.set(key, String(value))
        })
        localStorage.removeItem.mockImplementation((key) => {
            storage.delete(key)
        })
        localStorage.clear.mockImplementation(() => {
            storage.clear()
        })

        localStorage.clear()

        docs.forEach((doc) => doc.destroy())
        docs.clear()
        providerInstances.length = 0
        deletedDatabaseCalls.length = 0
        providerMockState.hasLocalChangesToPush = false
        providerMockState.pendingDocNames = []
        providerMockState.isConnected = true
        restoreJournalState.record = null
    })

    it('copies legacy disconnected dirty documents into the Google provider namespace', () => {
        storage.set(STORAGE_KEY, JSON.stringify(['core', 'entries-2024']))

        const store = new YjsStore()

        expect(JSON.parse(localStorage.getItem(SCOPED_STORAGE_KEY))).toEqual([
            'core',
            'entries-2024',
        ])
        expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toEqual([
            'core',
            'entries-2024',
        ])

        store.destroy()
    })

    it.each(['deleted', 'archived', 'canceled', 'draft', 'task-deleted', 'deleted-during-replay'])(
        'does not replay completed finalization over a later %s invoice state',
        async (laterState) => {
            const store = new YjsStore()
            await store.initialize()
            const desiredInvoice = { id: 'invoice-replay', clientId: 'client-replay', invoiceNumber: 'INV-REPLAY', date: '2026-09-18', status: 'sent', items: [], total: 100, subtotal: 100 }
            store.clients.set('client-replay', objectToYMap({ id: 'client-replay', title: 'Client' }))
            store.tasks.set('task-replay', objectToYMap({ id: 'task-replay', title: 'Task' }))
            store.activeTimeEntries.set('entry-replay', objectToYMap({ id: 'entry-replay', taskId: 'task-replay', start: Date.now() - 3600000, end: Date.now() }))
            const application = {
                adjustmentEntryIdsToDelete: [], adjustmentEntriesToUpdate: [],
                adjustmentEntriesToCreate: [{ id: 'adjustment-replay', entry: { taskId: 'task-replay', start: 100, end: 200, source: 'invoice-adjustment', billedInvoiceId: desiredInvoice.id } }],
                timeEntryUpdates: [{ id: 'entry-replay', updates: { billedInvoiceId: desiredInvoice.id, billedAt: 1000 } }],
                expenseUpdates: [], taskCutoffUpdates: [], quotedTaskUpdates: [], projectLinkUpdates: [],
                invoiceTemplateSequenceUpdate: null, invoiceUpdates: { status: 'sent' },
                billedEntryCount: 1, billedExpenseCount: 0, updatedTaskCount: 0,
                updatedProjectInvoiceReferences: false, advancedInvoiceSequence: false,
            }
            await store.commitInvoiceFinalization({ operationId: 'finalize-replay', desiredInvoice, application, createdAt: 1000 })
            const archivedInvoices = await store.loadArchivedInvoices()
            if (laterState === 'task-deleted') {
                // Simulate a historical/legacy task deletion arriving in storage after finalization
                store.activeTimeEntries.delete('entry-replay')
                store.activeTimeEntries.delete('adjustment-replay')
                store.tasks.delete('task-replay')
            } else if (laterState === 'archived') {
                archivedInvoices.set(desiredInvoice.id, objectToYMap({ ...desiredInvoice, status: 'paid', paidAt: Date.now() }))
                store.invoices.delete(desiredInvoice.id)
            } else {
                const entry = store.activeTimeEntries.get('entry-replay')
                entry.delete('billedInvoiceId')
                entry.delete('billedAt')
                if (laterState === 'deleted') store.invoices.delete(desiredInvoice.id)
                else if (laterState !== 'deleted-during-replay') store.invoices.set(desiredInvoice.id, objectToYMap({ ...desiredInvoice, status: laterState, ...(laterState === 'canceled' ? { canceledAt: 2000, cancellationReason: 'Client canceled' } : {}) }))
            }
            let before = [store.invoices.toJSON(), archivedInvoices.toJSON(), store.activeTimeEntries.toJSON()]
            if (laterState === 'deleted-during-replay') {
                vi.spyOn(store, 'getAvailableYears').mockImplementationOnce(async () => {
                    store.invoices.delete(desiredInvoice.id)
                    before = [store.invoices.toJSON(), archivedInvoices.toJSON(), store.activeTimeEntries.toJSON()]
                    return []
                })
            }

            await store.reconcileInvoiceBillingOperations({ includeCompleted: true })

            expect([store.invoices.toJSON(), archivedInvoices.toJSON(), store.activeTimeEntries.toJSON()]).toEqual(before)
            store.destroy()
        },
    )

    it.each(BILLING_OPERATION_PHASES)(
        'replays invoice finalization after interruption at %s',
        async (failedPhase) => {
            const store = new YjsStore()
            await store.initialize()

            store.projects.set('project-billing', objectToYMap({ id: 'project-billing', title: 'Billing project' }))
            store.tasks.set('task-billing', objectToYMap({ id: 'task-billing', title: 'Billing task', lastBilledAt: null }))
            store.expenses.set('expense-billing', objectToYMap({
                id: 'expense-billing',
                title: 'Billable expense',
                date: '2026-07-10',
                amount: 20,
                currency: 'EUR',
                paymentStatus: 'paid',
                billingStatus: 'unbilled',
                isPersonal: false,
                billable: true,
            }))
            store.invoiceTemplates.set('template-billing', objectToYMap({
                id: 'template-billing',
                name: 'Billing template',
                currentSequentialNumber: 1,
                useSequentialNumbers: true,
            }))
            store.activeTimeEntries.set('entry-billing', objectToYMap({
                id: 'entry-billing',
                taskId: 'task-billing',
                start: Date.UTC(2026, 6, 10, 8),
                end: Date.UTC(2026, 6, 10, 9),
            }))

            const desiredInvoice = {
                id: 'invoice-billing',
                projectId: 'project-billing',
                projectIds: ['project-billing'],
                clientId: 'client-billing',
                invoiceNumber: 'INV-1',
                date: '2026-07-10',
                status: 'sent',
                items: [],
                subtotal: 100,
                total: 100,
                currency: 'EUR',
            }
            const application = {
                adjustmentEntryIdsToDelete: [],
                adjustmentEntriesToUpdate: [],
                adjustmentEntriesToCreate: [],
                timeEntryUpdates: [{
                    id: 'entry-billing',
                    updates: {
                        billedAt: 1000,
                        billedInvoiceId: 'invoice-billing',
                        billedHourlyRate: 100,
                        updatedAt: 1000,
                    },
                }],
                expenseUpdates: [{
                    id: 'expense-billing',
                    updates: { billingStatus: 'billed', invoiceId: 'invoice-billing', billedAt: 1000, updatedAt: 1000 },
                }],
                taskCutoffUpdates: [{ id: 'task-billing', updates: { lastBilledAt: 900, updatedAt: 1000 } }],
                quotedTaskUpdates: [],
                projectLinkUpdates: [{ id: 'project-billing', updates: { invoiceIds: ['invoice-billing'], updatedAt: 1000 } }],
                invoiceTemplateSequenceUpdate: { id: 'template-billing', updates: { currentSequentialNumber: 2 } },
                invoiceUpdates: { status: 'sent', updatedAt: 1000 },
                billedEntryCount: 1,
                billedExpenseCount: 1,
                updatedTaskCount: 1,
                updatedProjectInvoiceReferences: true,
                advancedInvoiceSequence: true,
            }

            await expect(store.commitInvoiceFinalization({
                operationId: `finalize-${failedPhase}`,
                desiredInvoice,
                application,
                createdAt: 1000,
                onPhase: (phase) => {
                    if (phase === failedPhase) throw new Error(`interrupt ${phase}`)
                },
            })).rejects.toThrow(`interrupt ${failedPhase}`)

            await store.reconcileInvoiceBillingOperations({ includeCompleted: true })

            expect(readStored(store.invoices, 'invoice-billing')).toEqual(expect.objectContaining({ status: 'sent' }))
            expect(readStored(store.activeTimeEntries, 'entry-billing')).toEqual(expect.objectContaining({ billedInvoiceId: 'invoice-billing' }))
            expect(readStored(store.expenses, 'expense-billing')).toEqual(expect.objectContaining({ invoiceId: 'invoice-billing' }))
            expect(readStored(store.tasks, 'task-billing')).toEqual(expect.objectContaining({ lastBilledAt: 900 }))
            expect(readStored(store.projects, 'project-billing')).toEqual(expect.objectContaining({ invoiceIds: ['invoice-billing'] }))
            expect(readStored(store.invoiceTemplates, 'template-billing')).toEqual(expect.objectContaining({ currentSequentialNumber: 2 }))
            expect(readStored(store.invoiceBillingOperations, `finalize-${failedPhase}`)).toEqual(expect.objectContaining({ state: 'complete' }))

            store.destroy()
        }
    )

    it('does not create new Yjs updates when completed billing state already matches', async () => {
        const store = new YjsStore()
        await store.initialize()
        store.projects.set('project-noop', objectToYMap({ id: 'project-noop', title: 'No-op project' }))

        const desiredInvoice = {
            id: 'invoice-noop',
            projectId: 'project-noop',
            clientId: 'client-noop',
            invoiceNumber: 'INV-NOOP',
            date: '2026-07-10',
            status: 'sent',
            items: [],
            subtotal: 10,
            total: 10,
        }
        const application = {
            adjustmentEntryIdsToDelete: [],
            adjustmentEntriesToUpdate: [],
            adjustmentEntriesToCreate: [],
            timeEntryUpdates: [],
            expenseUpdates: [],
            taskCutoffUpdates: [],
            quotedTaskUpdates: [],
            projectLinkUpdates: [{ id: 'project-noop', updates: { invoiceIds: ['invoice-noop'], updatedAt: 1000 } }],
            invoiceTemplateSequenceUpdate: null,
            invoiceUpdates: { status: 'sent', updatedAt: 1000 },
            billedEntryCount: 0,
            billedExpenseCount: 0,
            updatedTaskCount: 0,
            updatedProjectInvoiceReferences: true,
            advancedInvoiceSequence: false,
        }

        await store.commitInvoiceFinalization({
            operationId: 'finalize-noop',
            desiredInvoice,
            application,
            createdAt: 1000,
        })

        const before = new Map(Array.from(docs.entries()).map(([name, doc]) => [
            name,
            Array.from(Y.encodeStateVector(doc)),
        ]))

        await store.reconcileInvoiceBillingOperations({ includeCompleted: true })

        const after = new Map(Array.from(docs.entries()).map(([name, doc]) => [
            name,
            Array.from(Y.encodeStateVector(doc)),
        ]))
        expect(after).toEqual(before)

        store.destroy()
    })

    it.each(BILLING_OPERATION_PHASES)(
        'replays invoice undo after interruption at %s',
        async (failedPhase) => {
            const store = new YjsStore()
            await store.initialize()

            store.projects.set('project-undo', objectToYMap({
                id: 'project-undo',
                title: 'Undo project',
                invoiceIds: ['invoice-undo'],
            }))
            store.tasks.set('task-undo', objectToYMap({ id: 'task-undo', title: 'Undo task', lastBilledAt: 900 }))
            store.expenses.set('expense-undo', objectToYMap({
                id: 'expense-undo',
                title: 'Billed expense',
                date: '2026-07-10',
                amount: 20,
                currency: 'EUR',
                paymentStatus: 'paid',
                billingStatus: 'billed',
                invoiceId: 'invoice-undo',
                billedAt: 1000,
                isPersonal: false,
                billable: true,
            }))
            store.invoiceTemplates.set('template-undo', objectToYMap({
                id: 'template-undo',
                name: 'Undo template',
                currentSequentialNumber: 2,
                useSequentialNumbers: true,
            }))
            store.activeTimeEntries.set('entry-undo', objectToYMap({
                id: 'entry-undo',
                taskId: 'task-undo',
                start: Date.UTC(2026, 6, 10, 8),
                end: Date.UTC(2026, 6, 10, 9),
                billedAt: 1000,
                billedInvoiceId: 'invoice-undo',
                billedHourlyRate: 100,
            }))
            const invoice = {
                id: 'invoice-undo',
                projectId: 'project-undo',
                clientId: 'client-undo',
                invoiceNumber: 'INV-1',
                date: '2026-07-10',
                status: 'sent',
                items: [],
                subtotal: 100,
                total: 100,
                currency: 'EUR',
            }
            store.invoices.set(invoice.id, objectToYMap(invoice))
            const application = {
                entriesToDelete: [],
                entriesToClear: [{
                    entry: readStored(store.activeTimeEntries, 'entry-undo'),
                    updates: { billedAt: null, billedInvoiceId: null, billedHourlyRate: null, updatedAt: 2000 },
                }],
                expenseUpdatesToUnbill: [{
                    id: 'expense-undo',
                    updates: { billingStatus: 'unbilled', invoiceId: null, billedAt: null, updatedAt: 2000 },
                }],
                quotedTaskUpdates: [],
                taskCutoffUpdates: [{
                    id: 'task-undo',
                    expectedLastBilledAt: 900,
                    updates: { lastBilledAt: null, updatedAt: 2000 },
                }],
                projectUnlinkUpdates: [{ id: 'project-undo', updates: { invoiceIds: [], updatedAt: 2000 } }],
                invoiceTemplateSequenceUpdate: { id: 'template-undo', updates: { currentSequentialNumber: 1, updatedAt: 2000 } },
                clearedTimeEntryCount: 1,
                deletedAdjustmentCount: 0,
                unbilledExpenseCount: 1,
                rewoundSequence: true,
            }

            await expect(store.commitInvoiceUndo({
                operationId: `undo-${failedPhase}`,
                invoice,
                application,
                createdAt: 2000,
                onPhase: (phase) => {
                    if (phase === failedPhase) throw new Error(`interrupt ${phase}`)
                },
            })).rejects.toThrow(`interrupt ${failedPhase}`)

            await store.reconcileInvoiceBillingOperations({ includeCompleted: true })

            expect(store.invoices.has('invoice-undo')).toBe(false)
            expect(readStored(store.activeTimeEntries, 'entry-undo')).toEqual(expect.objectContaining({ billedInvoiceId: null }))
            expect(readStored(store.expenses, 'expense-undo')).toEqual(expect.objectContaining({ invoiceId: null, billingStatus: 'unbilled' }))
            expect(readStored(store.tasks, 'task-undo')).toEqual(expect.objectContaining({ lastBilledAt: null }))
            expect(readStored(store.projects, 'project-undo')).toEqual(expect.objectContaining({ invoiceIds: [] }))
            expect(readStored(store.invoiceTemplates, 'template-undo')).toEqual(expect.objectContaining({ currentSequentialNumber: 1 }))
            expect(readStored(store.invoiceBillingOperations, `undo-${failedPhase}`)).toEqual(expect.objectContaining({ state: 'complete' }))

            store.destroy()
        }
    )

    it.each(BILLING_OPERATION_PHASES)(
        'replays invoice cancellation after interruption at %s without unlinking or rewinding',
        async (failedPhase) => {
            const store = new YjsStore()
            await store.initialize()

            store.projects.set('project-cancel', objectToYMap({
                id: 'project-cancel',
                title: 'Cancellation project',
                invoiceIds: ['invoice-cancel'],
            }))
            store.tasks.set('task-cancel', objectToYMap({
                id: 'task-cancel',
                title: 'Cancellation task',
                lastBilledAt: 900,
            }))
            store.expenses.set('expense-cancel', objectToYMap({
                id: 'expense-cancel',
                title: 'Cancellation expense',
                date: '2026-07-10',
                amount: 20,
                currency: 'EUR',
                paymentStatus: 'paid',
                billingStatus: 'billed',
                invoiceId: 'invoice-cancel',
                billedAt: 1000,
                isPersonal: false,
                billable: true,
                isRecurring: false,
                taxExempt: false,
                taxClaimed: true,
            }))
            store.invoiceTemplates.set('template-cancel', objectToYMap({
                id: 'template-cancel',
                name: 'Cancellation template',
                currentSequentialNumber: 42,
                useSequentialNumbers: true,
            }))
            store.activeTimeEntries.set('entry-cancel', objectToYMap({
                id: 'entry-cancel',
                taskId: 'task-cancel',
                start: Date.UTC(2026, 6, 10, 8),
                end: Date.UTC(2026, 6, 10, 9),
                billedAt: 1000,
                billedInvoiceId: 'invoice-cancel',
                billedHourlyRate: 100,
            }))
            store.activeTimeEntries.set('entry-other', objectToYMap({
                id: 'entry-other',
                taskId: 'task-cancel',
                start: Date.UTC(2026, 6, 10, 9),
                end: Date.UTC(2026, 6, 10, 10),
                billedAt: 1100,
                billedInvoiceId: 'invoice-other',
                billedHourlyRate: 100,
            }))
            const invoice = {
                id: 'invoice-cancel',
                projectId: 'project-cancel',
                projectIds: ['project-cancel'],
                clientId: 'client-cancel',
                templateId: 'template-cancel',
                invoiceNumber: 'INV-41',
                date: '2026-07-10',
                status: 'sent',
                items: [],
                subtotal: 100,
                total: 100,
                currency: 'EUR',
            }
            const desiredInvoice = {
                ...invoice,
                status: 'canceled',
                canceledAt: 2000,
                cancellationReason: 'Duplicate invoice',
                paidAt: null,
                paymentCurrencySnapshot: null,
                updatedAt: 2000,
            }
            const application = {
                entriesToDelete: [],
                entriesToClear: [{
                    entry: readStored(store.activeTimeEntries, 'entry-cancel'),
                    updates: { billedAt: null, billedInvoiceId: null, billedHourlyRate: null, updatedAt: 2000 },
                }],
                expenseUpdatesToUnbill: [{
                    id: 'expense-cancel',
                    updates: { billingStatus: 'unbilled', invoiceId: null, billedAt: null, updatedAt: 2000 },
                }],
                quotedTaskUpdates: [],
                taskCutoffUpdates: [{
                    id: 'task-cancel',
                    expectedLastBilledAt: 900,
                    updates: { lastBilledAt: 100, updatedAt: 2000 },
                }],
                invoiceUpdates: {
                    status: 'canceled',
                    canceledAt: 2000,
                    cancellationReason: 'Duplicate invoice',
                    paidAt: null,
                    paymentCurrencySnapshot: null,
                    updatedAt: 2000,
                },
                releasedTimeEntryCount: 1,
                deletedAdjustmentCount: 0,
                releasedExpenseCount: 1,
                releasedQuotedTaskCount: 0,
                restoredTaskCutoffCount: 1,
                retainedProjectLinkCount: 1,
            }
            store.invoices.set(invoice.id, objectToYMap(invoice))

            await expect(store.commitInvoiceCancellation({
                operationId: `cancel-${failedPhase}`,
                invoice,
                desiredInvoice,
                application,
                createdAt: 2000,
                onPhase: (phase) => {
                    if (phase === failedPhase) throw new Error(`interrupt ${phase}`)
                },
            })).rejects.toThrow(`interrupt ${failedPhase}`)

            await store.reconcileInvoiceBillingOperations({ includeCompleted: true })

            expect(readStored(store.invoices, invoice.id)).toEqual(expect.objectContaining({
                status: 'canceled',
                canceledAt: 2000,
                cancellationReason: 'Duplicate invoice',
                total: 100,
            }))
            expect(readStored(store.activeTimeEntries, 'entry-cancel')).toEqual(expect.objectContaining({ billedInvoiceId: null }))
            expect(readStored(store.activeTimeEntries, 'entry-other')).toEqual(expect.objectContaining({ billedInvoiceId: 'invoice-other' }))
            expect(readStored(store.expenses, 'expense-cancel')).toEqual(expect.objectContaining({
                invoiceId: null,
                billingStatus: 'unbilled',
                taxClaimed: true,
            }))
            expect(readStored(store.tasks, 'task-cancel')).toEqual(expect.objectContaining({ lastBilledAt: 100 }))
            expect(readStored(store.projects, 'project-cancel')).toEqual(expect.objectContaining({ invoiceIds: ['invoice-cancel'] }))
            expect(readStored(store.invoiceTemplates, 'template-cancel')).toEqual(expect.objectContaining({ currentSequentialNumber: 42 }))
            expect(readStored(store.invoiceBillingOperations, `cancel-${failedPhase}`)).toEqual(expect.objectContaining({ state: 'complete' }))

            const before = new Map(Array.from(docs.entries()).map(([name, doc]) => [
                name,
                Array.from(Y.encodeStateVector(doc)),
            ]))

            await store.reconcileInvoiceBillingOperations({ includeCompleted: true })

            const after = new Map(Array.from(docs.entries()).map(([name, doc]) => [
                name,
                Array.from(Y.encodeStateVector(doc)),
            ]))
            expect(after).toEqual(before)

            store.destroy()
        }
    )

    it('publishes cancellation metadata atomically to Yjs observers', async () => {
        const store = new YjsStore()
        await store.initialize()
        const invoice = {
            id: 'invoice-cancel-atomic',
            projectId: null,
            clientId: 'client-cancel',
            invoiceNumber: 'INV-ATOMIC',
            date: '2026-07-10',
            status: 'sent',
            items: [],
            subtotal: 100,
            total: 100,
        }
        const invoiceUpdates = {
            status: 'canceled',
            canceledAt: 2000,
            cancellationReason: 'Duplicate invoice',
            paidAt: null,
            paymentCurrencySnapshot: null,
            updatedAt: 2000,
        }
        const observedInvoices = []
        const observer = () => observedInvoices.push(readStored(store.invoices, invoice.id))

        store.invoices.set(invoice.id, objectToYMap(invoice))
        store.invoices.observeDeep(observer)

        await store.commitInvoiceCancellation({
            operationId: 'cancel-atomic',
            invoice,
            desiredInvoice: { ...invoice, ...invoiceUpdates },
            application: {
                entriesToDelete: [],
                entriesToClear: [],
                expenseUpdatesToUnbill: [],
                quotedTaskUpdates: [],
                taskCutoffUpdates: [],
                invoiceUpdates,
                releasedTimeEntryCount: 0,
                deletedAdjustmentCount: 0,
                releasedExpenseCount: 0,
                releasedQuotedTaskCount: 0,
                restoredTaskCutoffCount: 0,
                retainedProjectLinkCount: 0,
            },
            createdAt: 2000,
        })

        store.invoices.unobserveDeep(observer)
        expect(observedInvoices).toHaveLength(1)
        expect(observedInvoices[0]).toEqual(expect.objectContaining({
            status: 'canceled',
            canceledAt: 2000,
            cancellationReason: 'Duplicate invoice',
        }))

        store.destroy()
    })

    it('revalidates current payment state before persisting a new cancellation operation', async () => {
        const store = new YjsStore()
        await store.initialize()
        const originalInvoice = {
            id: 'invoice-cancel-race',
            projectId: null,
            clientId: 'client-cancel',
            invoiceNumber: 'INV-RACE',
            date: '2026-07-10',
            status: 'sent',
            items: [],
            subtotal: 100,
            total: 100,
        }
        const paidInvoice = {
            ...originalInvoice,
            status: 'paid',
            paidAt: 1900,
            paymentCurrencySnapshot: {
                capturedAt: 1900,
                sourceCurrency: 'EUR',
                sourceAmount: 100,
                preferredCurrencyAtPayment: 'USD',
                preferredCurrencyAmount: 110,
            },
        }
        const invoiceUpdates = {
            status: 'canceled',
            canceledAt: 2000,
            cancellationReason: 'Duplicate invoice',
            paidAt: null,
            paymentCurrencySnapshot: null,
            updatedAt: 2000,
        }
        const application = {
            entriesToDelete: [],
            entriesToClear: [],
            expenseUpdatesToUnbill: [],
            quotedTaskUpdates: [],
            taskCutoffUpdates: [],
            invoiceUpdates,
            releasedTimeEntryCount: 0,
            deletedAdjustmentCount: 0,
            releasedExpenseCount: 0,
            releasedQuotedTaskCount: 0,
            restoredTaskCutoffCount: 0,
            retainedProjectLinkCount: 0,
        }
        store.invoices.set(originalInvoice.id, objectToYMap(paidInvoice))

        await expect(store.commitInvoiceCancellation({
            operationId: 'cancel-race',
            invoice: originalInvoice,
            desiredInvoice: { ...originalInvoice, ...invoiceUpdates },
            application,
            createdAt: 2000,
        })).rejects.toThrow('Paid invoices cannot be canceled')

        expect(store.invoiceBillingOperations.has('cancel-race')).toBe(false)
        expect(readStored(store.invoices, originalInvoice.id)).toEqual(expect.objectContaining({
            status: 'paid',
            paidAt: 1900,
            paymentCurrencySnapshot: expect.objectContaining({ capturedAt: 1900 }),
        }))
        store.destroy()
    })

    it('rejects out-of-contract cancellation journal mutations before persistence', async () => {
        const store = new YjsStore()
        await store.initialize()
        const invoice = {
            id: 'invoice-cancel-invalid-operation',
            projectId: null,
            clientId: 'client-cancel',
            invoiceNumber: 'INV-INVALID',
            date: '2026-07-10',
            status: 'sent',
            items: [],
            subtotal: 100,
            total: 100,
        }
        const invoiceUpdates = {
            status: 'canceled',
            canceledAt: 2000,
            cancellationReason: 'Duplicate invoice',
            paidAt: null,
            paymentCurrencySnapshot: null,
            updatedAt: 2000,
            total: 0,
        }
        store.invoices.set(invoice.id, objectToYMap(invoice))

        await expect(store.commitInvoiceCancellation({
            operationId: 'cancel-invalid-operation',
            invoice,
            desiredInvoice: {
                ...invoice,
                status: 'canceled',
                canceledAt: 2000,
                cancellationReason: 'Duplicate invoice',
                paidAt: null,
                paymentCurrencySnapshot: null,
                updatedAt: 2000,
            },
            application: {
                entriesToDelete: [],
                entriesToClear: [],
                expenseUpdatesToUnbill: [],
                quotedTaskUpdates: [],
                taskCutoffUpdates: [],
                invoiceUpdates,
                releasedTimeEntryCount: 0,
                deletedAdjustmentCount: 0,
                releasedExpenseCount: 0,
                releasedQuotedTaskCount: 0,
                restoredTaskCutoffCount: 0,
                retainedProjectLinkCount: 0,
            },
            createdAt: 2000,
        })).rejects.toThrow('invalid persisted input')

        expect(store.invoiceBillingOperations.has('cancel-invalid-operation')).toBe(false)
        expect(readStored(store.invoices, invoice.id)).toEqual(expect.objectContaining({
            status: 'sent',
            total: 100,
        }))
        store.destroy()
    })

    it('releases owned source markers that arrive after cancellation preparation', async () => {
        const store = new YjsStore()
        await store.initialize()
        const invoice = {
            id: 'invoice-cancel-late-source',
            projectId: null,
            clientId: 'client-cancel',
            invoiceNumber: 'INV-LATE',
            date: '2026-07-10',
            status: 'sent',
            items: [],
            subtotal: 100,
            total: 100,
            billingStateSnapshot: {
                version: 1,
                capturedAt: 1000,
                taskLastBilledAt: { 'task-late': 50 },
            },
            billingSelectionSnapshot: {
                version: 1,
                capturedAt: 1000,
                invoiceCurrency: 'EUR',
                entries: [{
                    entryId: 'entry-late',
                    taskId: 'task-late',
                    start: 100,
                    end: 200,
                    actualDurationMs: 100,
                    billableDurationMs: 100,
                    billedHourlyRate: 100,
                }],
                tasks: [],
                expenses: [],
            },
        }
        const invoiceUpdates = {
            status: 'canceled',
            canceledAt: 2000,
            cancellationReason: 'Duplicate invoice',
            paidAt: null,
            paymentCurrencySnapshot: null,
            updatedAt: 2000,
        }
        const application = {
            entriesToDelete: [],
            entriesToClear: [],
            expenseUpdatesToUnbill: [],
            quotedTaskUpdates: [],
            taskCutoffUpdates: [],
            invoiceUpdates,
            releasedTimeEntryCount: 0,
            deletedAdjustmentCount: 0,
            releasedExpenseCount: 0,
            releasedQuotedTaskCount: 0,
            restoredTaskCutoffCount: 0,
            retainedProjectLinkCount: 0,
        }
        store.invoices.set(invoice.id, objectToYMap(invoice))

        await store.commitInvoiceCancellation({
            operationId: 'cancel-late-source',
            invoice,
            desiredInvoice: { ...invoice, ...invoiceUpdates },
            application,
            createdAt: 2000,
        })

        store.activeTimeEntries.set('entry-late', objectToYMap({
            id: 'entry-late',
            taskId: 'task-late',
            start: 100,
            end: 200,
            billedAt: 1000,
            billedInvoiceId: invoice.id,
            billedHourlyRate: 100,
        }))
        store.activeTimeEntries.set('entry-late-adjustment', objectToYMap({
            id: 'entry-late-adjustment',
            taskId: 'task-late',
            start: 200,
            end: 220,
            source: 'invoice-adjustment',
            billedAt: 1000,
            billedInvoiceId: invoice.id,
            billedHourlyRate: 100,
        }))
        store.expenses.set('expense-late', objectToYMap({
            id: 'expense-late',
            title: 'Late expense',
            date: '2026-07-10',
            amount: 10,
            currency: 'EUR',
            paymentStatus: 'paid',
            billingStatus: 'billed',
            invoiceId: invoice.id,
            billedAt: 1000,
            taxClaimed: true,
            isPersonal: false,
            billable: true,
            isRecurring: false,
            taxExempt: false,
        }))
        store.tasks.set('task-late', objectToYMap({
            id: 'task-late',
            title: 'Late task',
            estimatedFlatAmount: null,
            lastBilledAt: 200,
            quotedAmountBilling: { invoiceId: invoice.id, billedAt: 1000, total: 300 },
            updatedAt: 1000,
        }))

        await store.reconcileInvoiceBillingOperations({ includeCompleted: true })

        expect(readStored(store.activeTimeEntries, 'entry-late')).toEqual(expect.objectContaining({
            billedAt: null,
            billedInvoiceId: null,
            billedHourlyRate: null,
        }))
        expect(store.activeTimeEntries.has('entry-late-adjustment')).toBe(false)
        expect(readStored(store.expenses, 'expense-late')).toEqual(expect.objectContaining({
            billingStatus: 'unbilled',
            invoiceId: null,
            billedAt: null,
            paymentStatus: 'paid',
            taxClaimed: true,
        }))
        expect(readStored(store.tasks, 'task-late')).toEqual(expect.objectContaining({
            estimatedFlatAmount: 300,
            lastBilledAt: 50,
            quotedAmountBilling: null,
        }))
        expect(readStored(store.invoiceBillingOperations, 'cancel-late-source')).toEqual(expect.objectContaining({
            application: expect.objectContaining({
                releasedTimeEntryCount: 0,
                releasedExpenseCount: 0,
                releasedQuotedTaskCount: 0,
            }),
        }))

        store.activeTimeEntries.set('entry-late', objectToYMap({
            ...readStored(store.activeTimeEntries, 'entry-late'),
            billedAt: 2500,
            billedInvoiceId: 'invoice-newer',
            billedHourlyRate: 120,
        }))
        store.expenses.set('expense-late', objectToYMap({
            ...readStored(store.expenses, 'expense-late'),
            billingStatus: 'billed',
            invoiceId: 'invoice-newer',
            billedAt: 2500,
        }))
        store.tasks.set('task-late', objectToYMap({
            ...readStored(store.tasks, 'task-late'),
            lastBilledAt: 999,
            quotedAmountBilling: { invoiceId: 'invoice-newer', billedAt: 2500, total: 400 },
        }))
        const before = new Map(Array.from(docs.entries()).map(([name, doc]) => [
            name,
            Array.from(Y.encodeStateVector(doc)),
        ]))

        await store.reconcileInvoiceBillingOperations({ includeCompleted: true })

        const after = new Map(Array.from(docs.entries()).map(([name, doc]) => [
            name,
            Array.from(Y.encodeStateVector(doc)),
        ]))
        expect(after).toEqual(before)
        expect(readStored(store.activeTimeEntries, 'entry-late')).toEqual(expect.objectContaining({ billedInvoiceId: 'invoice-newer' }))
        expect(readStored(store.expenses, 'expense-late')).toEqual(expect.objectContaining({ invoiceId: 'invoice-newer' }))
        expect(readStored(store.tasks, 'task-late')).toEqual(expect.objectContaining({
            lastBilledAt: 999,
            quotedAmountBilling: expect.objectContaining({ invoiceId: 'invoice-newer' }),
        }))
        store.destroy()
    })

    it('does not recreate an explicitly deleted canceled invoice during completed replay', async () => {
        const store = new YjsStore()
        await store.initialize()
        const invoice = {
            id: 'invoice-cancel-deleted',
            projectId: null,
            clientId: 'client-cancel',
            invoiceNumber: 'INV-99',
            date: '2026-07-10',
            status: 'sent',
            items: [],
            subtotal: 100,
            total: 100,
        }
        const desiredInvoice = {
            ...invoice,
            status: 'canceled',
            canceledAt: 2000,
            cancellationReason: 'Duplicate invoice',
            updatedAt: 2000,
        }
        const application = {
            entriesToDelete: [],
            entriesToClear: [],
            expenseUpdatesToUnbill: [],
            quotedTaskUpdates: [],
            taskCutoffUpdates: [],
            invoiceUpdates: {
                status: 'canceled',
                canceledAt: 2000,
                cancellationReason: 'Duplicate invoice',
                updatedAt: 2000,
            },
            releasedTimeEntryCount: 0,
            deletedAdjustmentCount: 0,
            releasedExpenseCount: 0,
            releasedQuotedTaskCount: 0,
            restoredTaskCutoffCount: 0,
            retainedProjectLinkCount: 0,
        }
        store.invoices.set(invoice.id, objectToYMap(invoice))

        await store.commitInvoiceCancellation({
            operationId: 'cancel-deleted',
            invoice,
            desiredInvoice,
            application,
            createdAt: 2000,
        })
        store.invoices.delete(invoice.id)

        await store.reconcileInvoiceBillingOperations({ includeCompleted: true })

        expect(store.invoices.has(invoice.id)).toBe(false)
        store.destroy()
    })

    it('retries the same cancellation and preserves sources claimed after preparation', async () => {
        const store = new YjsStore()
        await store.initialize()
        const invoice = {
            id: 'invoice-cancel-retry',
            projectId: null,
            clientId: 'client-cancel',
            invoiceNumber: 'INV-100',
            date: '2026-07-10',
            status: 'sent',
            items: [],
            subtotal: 100,
            total: 100,
        }
        const desiredInvoice = {
            ...invoice,
            status: 'canceled',
            canceledAt: 2000,
            cancellationReason: 'Duplicate invoice',
            updatedAt: 2000,
        }
        const application = {
            entriesToDelete: [],
            entriesToClear: [{
                entry: { id: 'entry-retry', billedInvoiceId: invoice.id },
                updates: { billedAt: null, billedInvoiceId: null, billedHourlyRate: null, updatedAt: 2000 },
            }],
            expenseUpdatesToUnbill: [{
                id: 'expense-retry',
                updates: { billingStatus: 'unbilled', invoiceId: null, billedAt: null, updatedAt: 2000 },
            }],
            quotedTaskUpdates: [{
                id: 'task-retry',
                updates: { estimatedFlatAmount: 100, quotedAmountBilling: null, updatedAt: 2000 },
            }],
            taskCutoffUpdates: [{
                id: 'task-retry',
                expectedLastBilledAt: 100,
                updates: { lastBilledAt: null, updatedAt: 2000 },
            }],
            invoiceUpdates: {
                status: 'canceled',
                canceledAt: 2000,
                cancellationReason: 'Duplicate invoice',
                updatedAt: 2000,
            },
            releasedTimeEntryCount: 1,
            deletedAdjustmentCount: 0,
            releasedExpenseCount: 1,
            releasedQuotedTaskCount: 1,
            restoredTaskCutoffCount: 1,
            retainedProjectLinkCount: 0,
        }
        store.invoices.set(invoice.id, objectToYMap(invoice))
        store.activeTimeEntries.set('entry-retry', objectToYMap({
            id: 'entry-retry',
            taskId: 'task-retry',
            start: 10,
            end: 20,
            billedInvoiceId: invoice.id,
            billedAt: 1000,
        }))
        store.expenses.set('expense-retry', objectToYMap({
            id: 'expense-retry',
            title: 'Retry expense',
            date: '2026-07-10',
            amount: 10,
            currency: 'EUR',
            paymentStatus: 'unpaid',
            billingStatus: 'billed',
            invoiceId: invoice.id,
            isPersonal: false,
            billable: true,
            isRecurring: false,
            taxExempt: false,
        }))
        store.tasks.set('task-retry', objectToYMap({
            id: 'task-retry',
            title: 'Retry task',
            lastBilledAt: 100,
            quotedAmountBilling: { invoiceId: invoice.id, billedAt: 1000, total: 100 },
        }))

        await expect(store.commitInvoiceCancellation({
            operationId: 'cancel-retry',
            invoice,
            desiredInvoice,
            application,
            createdAt: 2000,
            onPhase: (phase) => {
                if (phase === 'prepared') throw new Error('interrupt prepared')
            },
        })).rejects.toThrow('interrupt prepared')

        store.activeTimeEntries.set('entry-retry', objectToYMap({
            ...readStored(store.activeTimeEntries, 'entry-retry'),
            billedInvoiceId: 'invoice-newer',
        }))
        store.expenses.set('expense-retry', objectToYMap({
            ...readStored(store.expenses, 'expense-retry'),
            invoiceId: 'invoice-newer',
        }))
        store.tasks.set('task-retry', objectToYMap({
            ...readStored(store.tasks, 'task-retry'),
            lastBilledAt: 999,
            quotedAmountBilling: { invoiceId: 'invoice-newer', billedAt: 1900, total: 200 },
        }))

        const firstRetry = await store.commitInvoiceCancellation({
            operationId: 'cancel-retry',
            invoice,
            desiredInvoice,
            application,
            createdAt: 2000,
        })
        const before = Array.from(Y.encodeStateVector(store.coreDoc))
        const settledRetry = await store.commitInvoiceCancellation({
            operationId: 'cancel-retry',
            invoice,
            desiredInvoice,
            application,
            createdAt: 2000,
        })

        expect(firstRetry.alreadyApplied).toBe(false)
        expect(settledRetry.alreadyApplied).toBe(true)
        expect(Array.from(Y.encodeStateVector(store.coreDoc))).toEqual(before)
        expect(readStored(store.activeTimeEntries, 'entry-retry')).toEqual(expect.objectContaining({ billedInvoiceId: 'invoice-newer' }))
        expect(readStored(store.expenses, 'expense-retry')).toEqual(expect.objectContaining({ invoiceId: 'invoice-newer' }))
        expect(readStored(store.tasks, 'task-retry')).toEqual(expect.objectContaining({
            lastBilledAt: 999,
            quotedAmountBilling: expect.objectContaining({ invoiceId: 'invoice-newer' }),
        }))

        await expect(store.commitInvoiceCancellation({
            operationId: 'cancel-conflict',
            invoice,
            desiredInvoice: {
                ...desiredInvoice,
                canceledAt: 3000,
                cancellationReason: 'Different reason',
            },
            application: {
                ...application,
                invoiceUpdates: {
                    ...application.invoiceUpdates,
                    canceledAt: 3000,
                    cancellationReason: 'Different reason',
                },
            },
            createdAt: 3000,
        })).rejects.toThrow('canceled by a conflicting operation')
        expect(readStored(store.invoices, invoice.id)).toEqual(expect.objectContaining({
            canceledAt: 2000,
            cancellationReason: 'Duplicate invoice',
        }))

        store.destroy()
    })

    it('hands disconnected local edits to Drive on reconnect', async () => {
        const store = new YjsStore()
        await store.initialize()

        // Use sync mode so dirty docs are cleared on connect
        store.setDriveSyncPreferences(true, 'sync')

        const project = new Y.Map()
        project.set('id', 'project-1')
        project.set('title', 'Offline project')

        docs.get('core').getMap('projects').set('project-1', project)

        expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toEqual(['core'])
        expect(JSON.parse(localStorage.getItem(SCOPED_STORAGE_KEY))).toEqual(['core'])

        await store.connectDrive('worker-placeholder', 'session-1')

        const provider = providerInstances[0]

        expect(provider.markDocsForFullStateUpload).toHaveBeenCalledWith(['core'])
        expect(localStorage.getItem(STORAGE_KEY)).toBeUndefined()
        expect(localStorage.getItem(SCOPED_STORAGE_KEY)).toBeUndefined()

        store.destroy()
    })

    it('never clears dormant Dropbox dirty evidence after Google reconnect succeeds', async () => {
        storage.set(DROPBOX_SCOPED_STORAGE_KEY, JSON.stringify(['entries-active']))
        const store = new YjsStore()
        await store.initialize()
        store.setDriveSyncPreferences(true, 'sync')

        docs.get('core').getMap('projects').set('project-1', objectToYMap({
            id: 'project-1',
            title: 'Google-only change',
        }))
        await store.connectDrive('worker-placeholder', 'session-1')

        expect(localStorage.getItem(DROPBOX_SCOPED_STORAGE_KEY)).toBe(
            JSON.stringify(['entries-active']),
        )

        store.destroy()
    })

    it('forwards an explicit direct transport and token provider without inferring from the session', async () => {
        const store = new YjsStore()
        await store.initialize()
        const tokenProvider = { getToken: vi.fn(), clearToken: vi.fn() }
        const connection = {
            transport: 'direct',
            sessionId: 'session-direct',
            tokenProvider,
        }

        await store.connectDrive(connection)

        expect(providerInstances[0].constructorArgs[1]).toBe(connection)
        store.destroy()
    })

    it('connects the shared core to a generation-fenced Dropbox manifest', async () => {
        const store = new YjsStore()
        await store.initialize()
        const manifest = { getProviderId: () => 'dropbox' }
        const connection = { provider: 'dropbox', generation: 3, manifest }

        await store.connectCloud(connection)

        expect(providerInstances[0].constructorArgs[1]).toBe(connection)
        expect(store.getActiveCloudProviderId()).toBe('dropbox')
        expect(store.isCloudConnected()).toBe(true)
        expect(store.isDriveConnected()).toBe(false)

        await store.forceCloudSync({ allowPull: true })
        expect(providerInstances[0].sync).toHaveBeenCalledWith(true, {
            allowPull: true,
            forceFullState: true,
        })

        store.destroy()
    })

    it('keeps Drive-named compatibility methods from touching active Dropbox', async () => {
        const store = new YjsStore()
        await store.initialize()
        await store.connectCloud({
            provider: 'dropbox',
            generation: 3,
            manifest: { getProviderId: () => 'dropbox' },
        })
        const provider = providerInstances[0]

        await store.forceDriveSync({ allowPull: true })
        store.updateDriveAccessToken('google-token-fixture')
        store.updateDriveSessionId('google-session-fixture')
        store.disconnectDrive()

        expect(provider.sync).not.toHaveBeenCalled()
        expect(provider.disconnect).not.toHaveBeenCalled()
        expect(store.getActiveCloudProviderId()).toBe('dropbox')
        await expect(store.wipeDriveData()).rejects.toThrow('Drive not connected')
        await store.wipeCloudData()
        expect(provider.wipeCloudData).toHaveBeenCalledOnce()

        store.disconnectCloud('dropbox')
        expect(provider.disconnect).toHaveBeenCalledOnce()
        expect(store.getActiveCloudProviderId()).toBeNull()
        store.destroy()
    })

    it('clears a verified moved source and seeds one complete push-only workspace', async () => {
        providerMockState.isConnected = false
        const store = new YjsStore()
        await store.initialize()
        await store.connectDrive({
            transport: 'direct',
            sessionId: 'moved-google-session',
            generation: 0,
            tokenProvider: { getToken: vi.fn(), clearToken: vi.fn() },
        })
        const provider = providerInstances[0]

        await store.replaceMovedCloudWorkspace('dropbox')

        expect(provider.markDocsForFullStateUpload).toHaveBeenCalledWith(
            expect.arrayContaining(['core', 'entries-active']),
        )
        expect(provider.replaceMovedCloudWorkspace).toHaveBeenCalledWith(
            'dropbox',
            expect.any(Function),
        )
        expect(provider.connect).toHaveBeenLastCalledWith(
            'manual',
            { bootstrapPullIfPristine: false },
            expect.any(Object),
        )
        expect(provider.sync).toHaveBeenCalledWith(true, {
            allowPull: false,
            forceFullState: true,
        }, expect.any(Object))
        expect(provider.setSyncMode).toHaveBeenLastCalledWith('manual')

        store.destroy()
    })

    it('uses the same moved-source replacement path when Dropbox is the source', async () => {
        providerMockState.isConnected = false
        const store = new YjsStore()
        await store.initialize()
        await store.connectCloud({
            provider: 'dropbox',
            generation: 3,
            manifest: {},
        })
        const provider = providerInstances[0]

        await store.replaceMovedCloudWorkspace('google-drive')

        expect(store.getActiveCloudProviderId()).toBe('dropbox')
        expect(provider.replaceMovedCloudWorkspace).toHaveBeenCalledWith(
            'google-drive',
            expect.any(Function),
        )
        expect(provider.connect).toHaveBeenLastCalledWith(
            'manual',
            { bootstrapPullIfPristine: false },
            expect.any(Object),
        )
        expect(provider.sync).toHaveBeenCalledWith(true, {
            allowPull: false,
            forceFullState: true,
        }, expect.any(Object))

        store.destroy()
    })

    it('attributes disconnected edits only to the selected provider generation', async () => {
        const store = new YjsStore()
        store.setActiveCloudStorageScope({ provider: 'dropbox', generation: 3 })
        await store.initialize()

        docs.get('core').getMap('projects').set('project-1', objectToYMap({
            id: 'project-1',
            title: 'Dropbox-scoped local change',
        }))

        expect(localStorage.getItem(DROPBOX_SCOPED_STORAGE_KEY)).toBe(JSON.stringify(['core']))
        expect(localStorage.getItem(STORAGE_KEY)).toBeUndefined()
        expect(localStorage.getItem(SCOPED_STORAGE_KEY)).toBeUndefined()
        store.destroy()
    })

    it('moves unsynced local docs into a replacement generation of the same provider', async () => {
        const store = new YjsStore()
        await store.initialize()

        docs.get('core').getMap('projects').set('project-1', objectToYMap({
            id: 'project-1',
            title: 'Unsynced Google change',
        }))

        store.setActiveCloudStorageScope({ provider: 'google-drive', generation: 1 })

        expect(localStorage.getItem(STORAGE_KEY)).toBeUndefined()
        expect(localStorage.getItem(SCOPED_STORAGE_KEY)).toBeUndefined()
        expect(JSON.parse(localStorage.getItem(NEXT_GOOGLE_SCOPED_STORAGE_KEY))).toEqual(['core'])
        store.destroy()
    })

    it('keeps the old generation dirty marker when persisting the replacement marker fails', async () => {
        const store = new YjsStore()
        await store.initialize()

        docs.get('core').getMap('projects').set('project-1', objectToYMap({
            id: 'project-1',
            title: 'Unsynced Google change',
        }))
        localStorage.setItem.mockImplementation((key, value) => {
            if (key === NEXT_GOOGLE_SCOPED_STORAGE_KEY) {
                throw new Error('storage full')
            }
            storage.set(key, String(value))
        })

        store.setActiveCloudStorageScope({ provider: 'google-drive', generation: 1 })

        expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toEqual(['core'])
        expect(JSON.parse(localStorage.getItem(SCOPED_STORAGE_KEY))).toEqual(['core'])
        expect(localStorage.getItem(NEXT_GOOGLE_SCOPED_STORAGE_KEY)).toBeUndefined()
        store.destroy()
    })

    it('captures, compares, and merges complete CRDT transfer snapshots', async () => {
        const store = new YjsStore()
        await store.initialize()
        store.projects.set('local-project', objectToYMap({
            id: 'local-project',
            title: 'Local project',
        }))

        const snapshot = await store.createCloudTransferSnapshot()
        expect(snapshot.documents.map(({ docName }) => docName)).toEqual(expect.arrayContaining([
            'core',
            'entries-active',
        ]))
        expect(store.isCloudTransferSnapshotCurrent(snapshot)).toBe(true)

        const remote = new Y.Doc()
        remote.getMap('projects').set('remote-project', objectToYMap({
            id: 'remote-project',
            title: 'Same-lineage target project',
        }))
        await store.mergeCloudTransferUpdates([{
            docName: 'core',
            update: Y.encodeStateAsUpdate(remote),
        }])

        expect(readStored(store.projects, 'remote-project')).toMatchObject({
            title: 'Same-lineage target project',
        })
        expect(store.isCloudTransferSnapshotCurrent(snapshot)).toBe(false)
        remote.destroy()
        store.destroy()
    })

    it('keeps disconnected dirty docs queued after manual-mode reconnect', async () => {
        const store = new YjsStore()
        await store.initialize()

        // Default mode is manual — don't change it

        const project = new Y.Map()
        project.set('id', 'project-1')
        project.set('title', 'Offline project')

        docs.get('core').getMap('projects').set('project-1', project)

        expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toEqual(['core'])

        await store.connectDrive('worker-placeholder', 'session-1')

        const provider = providerInstances[0]

        // Dirty docs are handed to provider but stay queued until a manual sync
        expect(provider.markDocsForFullStateUpload).toHaveBeenCalledWith(['core'])
        expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toEqual(['core'])

        store.destroy()
    })

    it.each(['google-drive', 'dropbox'])(
        'bootstraps a pristine manual-mode %s device through the shared provider lifecycle',
        async (providerId) => {
            const store = new YjsStore()
            await store.initialize()

            if (providerId === 'google-drive') {
                await store.connectDrive('worker-placeholder', 'session-1')
            } else {
                await store.connectCloud({
                    provider: 'dropbox',
                    generation: 1,
                    manifest: { getProviderId: () => 'dropbox' },
                })
            }

            const provider = providerInstances[0]

            expect(provider.connect).toHaveBeenCalledWith('manual', { bootstrapPullIfPristine: true })
            expect(store.getActiveCloudProviderId()).toBe(providerId)

            store.destroy()
        },
    )

    it('skips manual-mode bootstrap pull when local entity data already exists', async () => {
        const store = new YjsStore()
        await store.initialize()

        docs.get('core').getMap('projects').set('project-1', objectToYMap({
            id: 'project-1',
            title: 'Local only project',
        }))

        await store.connectDrive('worker-placeholder', 'session-1')

        const provider = providerInstances[0]

        expect(provider.connect).toHaveBeenCalledWith('manual', { bootstrapPullIfPristine: false })

        store.destroy()
    })

    it('allows manual-mode bootstrap when empty local docs only have stale sync markers', async () => {
        storage.set(STORAGE_KEY, JSON.stringify(['core']))
        storage.set(SYNC_STATE_STORAGE_KEY, JSON.stringify({
            hasPendingChanges: true,
            syncInterrupted: false,
            syncStartedAt: null,
            lastSyncCompletedAt: null,
        }))

        const store = new YjsStore()
        await store.initialize()

        await store.connectDrive('worker-placeholder', 'session-1')

        const provider = providerInstances[0]

        expect(provider.connect).toHaveBeenCalledWith('manual', { bootstrapPullIfPristine: true })
        expect(provider.markDocsForFullStateUpload).not.toHaveBeenCalled()
        expect(localStorage.getItem(STORAGE_KEY)).toBeUndefined()
        expect(localStorage.getItem(SYNC_STATE_STORAGE_KEY)).toBeUndefined()

        store.destroy()
    })

    it('keeps disconnected dirty docs queued when reconnect leaves provider work pending', async () => {
        const store = new YjsStore()
        await store.initialize()

        store.setDriveSyncPreferences(true, 'sync')

        docs.get('core').getMap('projects').set('project-1', objectToYMap({
            id: 'project-1',
            title: 'Imported while disconnected',
        }))

        expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toEqual(['core'])

        providerMockState.hasLocalChangesToPush = true

        await store.connectDrive('worker-placeholder', 'session-1')

        const provider = providerInstances[0]

        expect(provider.markDocsForFullStateUpload).toHaveBeenCalledWith(['core'])
        expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toEqual(['core'])

        store.destroy()
    })

    it('persists provider pending documents before disconnect clears its in-memory queue', async () => {
        const store = new YjsStore()
        await store.initialize()
        await store.connectDrive('worker-placeholder', 'session-1')

        const provider = providerInstances[0]
        providerMockState.pendingDocNames = ['core', 'entries-active']

        store.disconnectDrive()

        expect(provider.getPendingDocNames).toHaveBeenCalledTimes(1)
        expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toEqual(['core', 'entries-active'])
        expect(provider.disconnect).toHaveBeenCalledTimes(1)

        store.destroy()
    })

    it('keeps disconnected dirty docs queued when manual sync fails', async () => {
        const store = new YjsStore()
        await store.initialize()

        docs.get('core').getMap('projects').set('project-1', objectToYMap({
            id: 'project-1',
            title: 'Manual dirty project',
        }))

        await store.connectDrive('worker-placeholder', 'session-1')

        const provider = providerInstances[0]
        provider.getState.mockReturnValue('error')
        provider.hasLocalChangesToPush.mockReturnValue(true)

        await expect(store.forceDriveSync({ allowPull: true })).rejects.toThrow('Drive sync failed')

        expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toEqual(['core'])

        store.destroy()
    })

    it('uses full-state verification for default manual sync now', async () => {
        const store = new YjsStore()
        await store.initialize()
        await store.connectDrive('worker-placeholder', 'session-1')

        const provider = providerInstances[0]

        await store.forceDriveSync()

        expect(provider.sync).toHaveBeenCalledWith(true, {
            allowPull: undefined,
            forceFullState: true,
        })

        store.destroy()
    })

    it('does not default forced push-only syncs to full-state verification', async () => {
        const store = new YjsStore()
        await store.initialize()
        await store.connectDrive('worker-placeholder', 'session-1')

        const provider = providerInstances[0]

        await store.forceDriveSync({ allowPull: false })

        expect(provider.sync).toHaveBeenCalledWith(true, {
            allowPull: false,
            forceFullState: false,
        })

        store.destroy()
    })

    it('clears disconnected dirty docs after manual sync succeeds with no provider work pending', async () => {
        const store = new YjsStore()
        await store.initialize()

        docs.get('core').getMap('projects').set('project-1', objectToYMap({
            id: 'project-1',
            title: 'Manual dirty project',
        }))

        await store.connectDrive('worker-placeholder', 'session-1')

        const provider = providerInstances[0]
        provider.getState.mockReturnValue('idle')
        provider.hasLocalChangesToPush.mockReturnValue(false)

        await store.forceDriveSync({ allowPull: true })

        expect(localStorage.getItem(STORAGE_KEY)).toBeUndefined()

        store.destroy()
    })

    it('keeps lazy disconnected dirty docs queued when their on-demand sync leaves provider work pending', async () => {
        storage.set(STORAGE_KEY, JSON.stringify(['tasks-archived']))

        const store = new YjsStore()
        await store.initialize()

        store.setDriveSyncPreferences(true, 'sync')
        await store.connectDrive('worker-placeholder', 'session-1')

        expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toEqual(['tasks-archived'])

        providerMockState.hasLocalChangesToPush = true

        await store.loadArchivedTasks()

        const provider = providerInstances[0]

        expect(provider.markDocsForFullStateUpload).toHaveBeenCalledWith(['tasks-archived'])
        expect(provider.syncAndSubscribeDoc).toHaveBeenCalledWith('tasks-archived', undefined)
        expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toEqual(['tasks-archived'])

        store.destroy()
    })

    it('clears lazy disconnected dirty docs after their on-demand sync succeeds', async () => {
        storage.set(STORAGE_KEY, JSON.stringify(['tasks-archived']))

        const store = new YjsStore()
        await store.initialize()

        store.setDriveSyncPreferences(true, 'sync')
        await store.connectDrive('worker-placeholder', 'session-1')

        expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toEqual(['tasks-archived'])

        await store.loadArchivedTasks()

        const provider = providerInstances[0]

        expect(provider.markDocsForFullStateUpload).toHaveBeenCalledWith(['tasks-archived'])
        expect(provider.syncAndSubscribeDoc).toHaveBeenCalledWith('tasks-archived', undefined)
        expect(localStorage.getItem(STORAGE_KEY)).toBeUndefined()

        store.destroy()
    })

    it('does not force-upload clean docs on reconnect', async () => {
        const store = new YjsStore()
        await store.initialize()

        await store.connectDrive('worker-placeholder', 'session-1')

        const provider = providerInstances[0]

        expect(provider.markDocsForFullStateUpload).not.toHaveBeenCalled()
        expect(localStorage.getItem(STORAGE_KEY)).toBeUndefined()

        store.destroy()
    })

    it('does not create a manual export when connected cloud refresh fails', async () => {
        const store = new YjsStore()
        await store.initialize()
        await store.connectDrive('worker-placeholder', 'session-1')

        const provider = providerInstances[0]
        provider.getState.mockReturnValue('error')

        await expect(store.exportBackupData({
            backupType: 'manual',
            refreshFromCloud: true,
        })).rejects.toThrow('Unable to refresh cloud data before export')

        expect(provider.sync).toHaveBeenCalledWith(true, { allowPull: true, forceFullState: false })
        expect(provider.syncAndSubscribeDoc).not.toHaveBeenCalled()

        store.destroy()
    })

    it('clears discovered persisted docs outside the default year range', async () => {
        const store = new YjsStore()
        await store.initialize()

        storage.set(SYNC_STATE_STORAGE_KEY, JSON.stringify({
            hasPendingChanges: true,
            syncInterrupted: true,
            syncStartedAt: Date.now(),
            lastSyncCompletedAt: null,
        }))
        docs.set('entries-2019', new Y.Doc())
        docs.set('entries-2035', new Y.Doc())

        await store.clearAllData()

        expect(deletedDatabaseCalls).toHaveLength(1)
        expect(deletedDatabaseCalls[0]).toEqual(expect.arrayContaining([
            'core',
            'entries-active',
            'entries-2019',
            'entries-2035',
        ]))
        expect(localStorage.getItem(SYNC_STATE_STORAGE_KEY)).toBeUndefined()
    })
})

describe('YjsStore timer reconciliation', () => {
    beforeEach(() => {
        storage.clear()
        localStorage.getItem.mockImplementation((key) => storage.get(key))
        localStorage.setItem.mockImplementation((key, value) => {
            storage.set(key, String(value))
        })
        localStorage.removeItem.mockImplementation((key) => {
            storage.delete(key)
        })
        localStorage.clear.mockImplementation(() => {
            storage.clear()
        })

        localStorage.clear()

        docs.forEach((doc) => doc.destroy())
        docs.clear()
        providerInstances.length = 0
        deletedDatabaseCalls.length = 0
        providerMockState.hasLocalChangesToPush = false
        restoreJournalState.record = null
    })

    it('filters malformed persisted time entries from calculations and exports', async () => {
        const store = new YjsStore()
        await store.initialize()

        docs.get('entries-active').getMap('timeEntries').set('entry-valid', objectToYMap({
            id: 'entry-valid',
            taskId: 'task-1',
            start: 100,
            end: 200,
        }))
        docs.get('entries-active').getMap('timeEntries').set('entry-invalid', objectToYMap({
            id: 'entry-invalid',
            taskId: 'task-1',
            start: 300,
            end: 200,
        }))

        expect(store.getAllTimeEntries().map((entry) => entry.id)).toEqual(['entry-valid'])
        expect((await store.loadAllTimeEntries()).map((entry) => entry.id)).toEqual(['entry-valid'])

        store.destroy()
    })

    it('normalizes a supported legacy persisted invoice before validated readers can hide it', async () => {
        const coreDoc = new Y.Doc()
        coreDoc.getMap('invoices').set('invoice-legacy', objectToYMap({
            id: 'invoice-legacy',
            project: { id: 'project-1' },
            client: { id: 'client-1' },
            invoiceNumber: 'INV-LEGACY',
            date: '2026-07-01',
            status: 'sent',
            subtotal: 200,
            totalAmount: 200,
            paymentProcessed: false,
            tasks: [{
                id: 'task-1',
                title: 'Legacy work',
                hours: 2,
                hourlyRate: 100,
            }],
        }))
        docs.set('core', coreDoc)
        docs.set('entries-active', new Y.Doc())

        const store = new YjsStore()
        await store.initialize()

        const normalized = store.invoices.get('invoice-legacy').toJSON()

        expect(normalized).toEqual(expect.objectContaining({
            id: 'invoice-legacy',
            projectId: 'project-1',
            clientId: 'client-1',
            total: 200,
            items: [expect.objectContaining({
                taskId: 'task-1',
                quantity: 2,
                rate: 100,
                amount: 200,
            })],
        }))
        expect(normalized).not.toHaveProperty('totalAmount')
        expect(normalized).not.toHaveProperty('paymentProcessed')

        store.destroy()
    })

    it('deletes orphaned timers that have a matching stopped timer instance', async () => {
        const store = new YjsStore()
        await store.initialize()

        const coreDoc = docs.get('core')
        const entriesDoc = docs.get('entries-active')

        // Simulate: timer still exists in core (delete didn't sync yet)
        coreDoc.getMap('timers').set('project-1', objectToYMap({
            projectId: 'project-1',
            taskId: 'task-1',
            timerInstanceId: 'timer-1',
            startTime: 1000,
            paused: false,
        }))

        // Simulate: entry from stopping that timer already arrived
        entriesDoc.getMap('timeEntries').set('entry-1', objectToYMap({
            id: 'entry-1',
            taskId: 'task-1',
            start: 1000,
            end: 2000,
            _stoppedTimerKey: 'project-1',
            _stoppedTimerInstanceId: 'timer-1',
        }))

        expect(coreDoc.getMap('timers').has('project-1')).toBe(true)

        store.reconcileOrphanedTimers()

        expect(coreDoc.getMap('timers').has('project-1')).toBe(false)
        // Entry is preserved
        expect(entriesDoc.getMap('timeEntries').has('entry-1')).toBe(true)

        store.destroy()
    })

    it('still deletes legacy orphaned timers when task and start time match', async () => {
        const store = new YjsStore()
        await store.initialize()

        const coreDoc = docs.get('core')
        const entriesDoc = docs.get('entries-active')

        coreDoc.getMap('timers').set('project-1', objectToYMap({
            projectId: 'project-1',
            taskId: 'task-1',
            startTime: 1000,
            paused: false,
        }))

        entriesDoc.getMap('timeEntries').set('entry-1', objectToYMap({
            id: 'entry-1',
            taskId: 'task-1',
            start: 1000,
            end: 2000,
            _stoppedTimerKey: 'project-1',
        }))

        store.reconcileOrphanedTimers()

        expect(coreDoc.getMap('timers').has('project-1')).toBe(false)

        store.destroy()
    })

    it('does not delete a fresh timer just because the project has older stopped entries', async () => {
        const store = new YjsStore()
        await store.initialize()

        const coreDoc = docs.get('core')
        const entriesDoc = docs.get('entries-active')

        coreDoc.getMap('timers').set('project-1', objectToYMap({
            projectId: 'project-1',
            taskId: 'task-1',
            timerInstanceId: 'timer-new',
            startTime: 3000,
            paused: false,
        }))

        entriesDoc.getMap('timeEntries').set('entry-old', objectToYMap({
            id: 'entry-old',
            taskId: 'task-1',
            start: 1000,
            end: 2000,
            _stoppedTimerKey: 'project-1',
        }))

        store.reconcileOrphanedTimers()

        expect(coreDoc.getMap('timers').has('project-1')).toBe(true)

        store.destroy()
    })

    it('does not delete timers without matching _stoppedTimerKey entries', async () => {
        const store = new YjsStore()
        await store.initialize()

        const coreDoc = docs.get('core')
        const entriesDoc = docs.get('entries-active')

        // Active timer - no matching entry
        coreDoc.getMap('timers').set('project-1', objectToYMap({
            projectId: 'project-1',
            taskId: 'task-1',
            timerInstanceId: 'timer-1',
            startTime: 1000,
            paused: false,
        }))

        // Unrelated entry (no _stoppedTimerKey)
        entriesDoc.getMap('timeEntries').set('entry-1', objectToYMap({
            id: 'entry-1',
            taskId: 'task-1',
            start: 500,
            end: 900,
        }))

        store.reconcileOrphanedTimers()

        expect(coreDoc.getMap('timers').has('project-1')).toBe(true)

        store.destroy()
    })

    it('handles multiple orphaned timers in a single pass', async () => {
        const store = new YjsStore()
        await store.initialize()

        const coreDoc = docs.get('core')
        const entriesDoc = docs.get('entries-active')

        coreDoc.getMap('timers').set('project-1', objectToYMap({
            projectId: 'project-1',
            taskId: 'task-1',
            timerInstanceId: 'timer-1',
            startTime: 1000,
        }))
        coreDoc.getMap('timers').set('project-2', objectToYMap({
            projectId: 'project-2',
            taskId: 'task-2',
            timerInstanceId: 'timer-2',
            startTime: 2000,
        }))
        // project-3 has no matching entry — should survive
        coreDoc.getMap('timers').set('project-3', objectToYMap({
            projectId: 'project-3',
            taskId: 'task-3',
            timerInstanceId: 'timer-3',
            startTime: 3000,
        }))

        entriesDoc.getMap('timeEntries').set('e1', objectToYMap({
            id: 'e1', taskId: 'task-1', start: 1000, end: 2000,
            _stoppedTimerKey: 'project-1',
            _stoppedTimerInstanceId: 'timer-1',
        }))
        entriesDoc.getMap('timeEntries').set('e2', objectToYMap({
            id: 'e2', taskId: 'task-2', start: 2000, end: 3000,
            _stoppedTimerKey: 'project-2',
            _stoppedTimerInstanceId: 'timer-2',
        }))

        store.reconcileOrphanedTimers()

        expect(coreDoc.getMap('timers').has('project-1')).toBe(false)
        expect(coreDoc.getMap('timers').has('project-2')).toBe(false)
        expect(coreDoc.getMap('timers').has('project-3')).toBe(true)

        store.destroy()
    })

    it('cleans up orphaned planner attachments for missing projects and clients on init', async () => {
        const store = new YjsStore()
        await store.initialize()

        const coreDoc = docs.get('core')

        // Set up a valid project and client
        coreDoc.getMap('projects').set('p1', objectToYMap({ id: 'p1', title: 'Valid' }))
        coreDoc.getMap('clients').set('c1', objectToYMap({ id: 'c1', title: 'Valid Client' }))

        // Planner attachments — some valid, some orphaned
        const atts = coreDoc.getMap('plannerAttachments')
        atts.set('att-valid-project', objectToYMap({ id: 'att-valid-project', type: 'project', referenceId: 'p1' }))
        atts.set('att-valid-client', objectToYMap({ id: 'att-valid-client', type: 'client', referenceId: 'c1' }))
        atts.set('att-valid-task', objectToYMap({ id: 'att-valid-task', type: 'task', referenceId: 'task-whatever' }))
        atts.set('att-orphan-project', objectToYMap({ id: 'att-orphan-project', type: 'project', referenceId: 'deleted-project' }))
        atts.set('att-orphan-client', objectToYMap({ id: 'att-orphan-client', type: 'client', referenceId: 'deleted-client' }))

        // Re-run the private cleanup method
        store.cleanupOrphanedPlannerAttachments()

        // Valid attachments survive
        expect(atts.has('att-valid-project')).toBe(true)
        expect(atts.has('att-valid-client')).toBe(true)
        // Task attachments are NOT scrubbed (archived tasks may not be loaded)
        expect(atts.has('att-valid-task')).toBe(true)
        // Orphaned project and client attachments are removed
        expect(atts.has('att-orphan-project')).toBe(false)
        expect(atts.has('att-orphan-client')).toBe(false)

        store.destroy()
    })

    it('exports email templates plus archived and historical backup data', async () => {
        const store = new YjsStore()
        await store.initialize()

        const coreDoc = docs.get('core')
        const activeEntriesDoc = docs.get('entries-active')
        const archivedTasksDoc = new Y.Doc()
        const archivedInvoicesDoc = new Y.Doc()
        const archivedExpensesDoc = new Y.Doc()
        const historicalEntriesDoc = new Y.Doc()

        docs.set('tasks-archived', archivedTasksDoc)
        docs.set('invoices-archived', archivedInvoicesDoc)
        docs.set('expenses-archived', archivedExpensesDoc)
        docs.set('entries-2024', historicalEntriesDoc)

        coreDoc.getMap('projects').set('project-1', objectToYMap({
            id: 'project-1',
            title: 'Project One',
            taskView: 'kanban',
            taskSort: 'manual',
            statusMode: 'quote',
            deadline: '2026-05-30',
            budgetAmount: 2500,
            notes: {
                version: 1,
                type: 'tiptap-json',
                content: {
                    type: 'doc',
                    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Project note' }] }],
                },
                plainTextPreview: 'Project note',
                updatedAt: Date.UTC(2026, 3, 22),
            },
        }))
        coreDoc.getMap('tasks').set('task-active', objectToYMap({ id: 'task-active', title: 'Active Task', projectId: 'project-1', sortOrder: 1000, sortOrderUpdatedAt: Date.UTC(2026, 3, 20), estimatedHours: 3.5, estimatedFlatAmount: 500 }))
        coreDoc.getMap('clients').set('client-1', objectToYMap({ id: 'client-1', title: 'Client One' }))
        coreDoc.getMap('businessInfos').set('business-1', objectToYMap({ id: 'business-1', title: 'Business One' }))
        coreDoc.getMap('invoiceTemplates').set('invoice-template-1', objectToYMap({ id: 'invoice-template-1', name: 'Invoice Template' }))
        coreDoc.getMap('emailTemplates').set('email-template-1', objectToYMap({ id: 'email-template-1', name: 'Email Template', type: 'quote', subject: 'Hello', body: 'World', isDefault: true }))
        coreDoc.getMap('paymentMethods').set('payment-1', objectToYMap({ id: 'payment-1', title: 'Wise' }))
        coreDoc.getMap('expenses').set('expense-active', objectToYMap({ id: 'expense-active', title: 'Active Expense', date: '2026-04-01', amount: 10, currency: 'EUR', paymentStatus: 'paid', billingStatus: 'unbilled', isPersonal: true, billable: false }))
        coreDoc.getMap('expenseRecurrences').set('recurrence-1', objectToYMap({ id: 'recurrence-1', title: 'Recurring Expense', currency: 'EUR', amount: 10, amountType: 'fixed', paymentMode: 'manual', repeat: 'monthly', monthlyType: 'specific', monthlyDay: 1, startDate: '2026-01-01', isPersonal: true, billable: false, active: true }))
        coreDoc.getMap('plannerAttachments').set('attachment-1', objectToYMap({ id: 'attachment-1', type: 'project', referenceId: 'project-1', mode: 'weekday', weekday: 1, sortOrder: 1 }))
        coreDoc.getMap('dailyGoals').set('goal-1', objectToYMap({ id: 'goal-1', weekday: 1, targetHours: 4 }))
        coreDoc.getMap('timers').set('project-1', objectToYMap({ projectId: 'project-1', taskId: 'task-active', timerInstanceId: 'timer-1', startTime: Date.UTC(2026, 3, 1), paused: true, pausedElapsedTime: 60000, note: 'Paused work', lastActive: Date.UTC(2026, 3, 1, 1) }))
        coreDoc.getMap('invoices').set('invoice-active', objectToYMap({ id: 'invoice-active', projectId: 'project-1', clientId: 'client-1', date: '2026-04-01', dueDate: '2026-04-15', status: 'draft', subtotal: 10, tax: 0, total: 10, currency: 'EUR', items: [] }))
        coreDoc.getMap('preferences').set('currency', 'EUR')

        activeEntriesDoc.getMap('timeEntries').set('entry-active', objectToYMap({ id: 'entry-active', taskId: 'task-active', start: Date.UTC(2026, 3, 1), end: Date.UTC(2026, 3, 1, 1) }))
        archivedTasksDoc.getMap('tasks').set('task-archived', objectToYMap({ id: 'task-archived', title: 'Archived Task', projectId: 'project-1', archived: true, sortOrder: 2000, sortOrderUpdatedAt: Date.UTC(2026, 3, 21) }))
        archivedInvoicesDoc.getMap('invoices').set('invoice-archived', objectToYMap({ id: 'invoice-archived', projectId: 'project-1', clientId: 'client-1', date: '2025-01-01', dueDate: '2025-01-15', status: 'paid', subtotal: 20, tax: 0, total: 20, currency: 'EUR', items: [] }))
        archivedExpensesDoc.getMap('expenses').set('expense-archived', objectToYMap({ id: 'expense-archived', title: 'Archived Expense', date: '2025-01-01', amount: 20, currency: 'EUR', paymentStatus: 'paid', billingStatus: 'unbilled', isPersonal: true, billable: false }))
        historicalEntriesDoc.getMap('timeEntries').set('entry-2024', objectToYMap({ id: 'entry-2024', taskId: 'task-active', start: Date.UTC(2024, 0, 1), end: Date.UTC(2024, 0, 1, 1) }))

        const payload = await store.exportBackupData({ backupType: 'manual', exportDate: '2026-04-22T00:00:00.000Z' })

        expect(payload.emailTemplates).toEqual([
            expect.objectContaining({ id: 'email-template-1' }),
        ])
        expect(payload.projects).toEqual(expect.arrayContaining([
            expect.objectContaining({
                id: 'project-1',
                taskView: 'kanban',
                taskSort: 'manual',
                statusMode: 'quote',
                deadline: '2026-05-30',
                budgetAmount: 2500,
                notes: expect.objectContaining({
                    type: 'tiptap-json',
                    plainTextPreview: 'Project note',
                }),
            }),
        ]))
        expect(payload.tasks).toEqual(expect.arrayContaining([
            expect.objectContaining({ id: 'task-active', sortOrder: 1000, estimatedHours: 3.5, estimatedFlatAmount: 500 }),
            expect.objectContaining({ id: 'task-archived', sortOrder: 2000 }),
        ]))
        expect(payload.invoices).toEqual(expect.arrayContaining([
            expect.objectContaining({ id: 'invoice-active' }),
            expect.objectContaining({ id: 'invoice-archived' }),
        ]))
        expect(payload.expenses).toEqual(expect.arrayContaining([
            expect.objectContaining({ id: 'expense-active' }),
            expect.objectContaining({ id: 'expense-archived' }),
        ]))
        expect(payload.timeEntries).toEqual(expect.arrayContaining([
            expect.objectContaining({ id: 'entry-active' }),
            expect.objectContaining({ id: 'entry-2024' }),
        ]))
        expect(payload).not.toHaveProperty('timers')
        expect(payload.backupType).toBe('manual')

        store.destroy()
    })

    it('imports email templates plus archived and historical backup data into the correct docs', async () => {
        const store = new YjsStore()
        await store.initialize()
        const activeExpenseDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
        const archivedExpenseDate = new Date(Date.now() - 120 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)

        await store.importBackupData({
            projects: [{
                id: 'project-1',
                title: 'Project One',
                taskView: 'kanban',
                taskSort: 'manual',
                statusMode: 'quote',
                deadline: '2026-05-31',
                budgetAmount: 1800,
                notes: {
                    version: 1,
                    type: 'tiptap-json',
                    content: {
                        type: 'doc',
                        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Imported note' }] }],
                    },
                    plainTextPreview: 'Imported note',
                    updatedAt: Date.UTC(2026, 3, 22),
                },
            }],
            tasks: [
                { id: 'task-active', title: 'Active Task', projectId: 'project-1', sortOrder: 1000, sortOrderUpdatedAt: Date.UTC(2026, 3, 20), estimatedHours: 2.25, estimatedFlatAmount: 400 },
                { id: 'task-archived', title: 'Archived Task', projectId: 'project-1', archived: true, archivedOnDate: '2026-04-22', sortOrder: 2000, sortOrderUpdatedAt: Date.UTC(2026, 3, 21), estimatedHours: 1 },
            ],
            timeEntries: [
                { id: 'entry-active', taskId: 'task-active', start: Date.now(), end: Date.now() + 1_000 },
                { id: 'entry-2024', taskId: 'task-active', start: Date.UTC(2024, 0, 1), end: Date.UTC(2024, 0, 1, 1) },
            ],
            invoices: [
                { id: 'invoice-active', invoiceNumber: 'INV-1000', projectId: 'project-1', clientId: 'client-1', date: '2026-04-01', dueDate: '2026-04-15', status: 'draft', subtotal: 10, tax: 0, total: 10, currency: 'EUR', items: [] },
                { id: 'invoice-archived', invoiceNumber: 'INV-1001', projectId: 'project-1', clientId: 'client-1', date: '2025-01-01', dueDate: '2025-01-15', status: 'paid', paidAt: Date.UTC(2025, 0, 15), subtotal: 20, tax: 0, total: 20, currency: 'EUR', items: [] },
            ],
            paymentMethods: [],
            businessInfos: [],
            clients: [],
            invoiceTemplates: [],
            emailTemplates: [{ id: 'email-template-1', name: 'Email Template', type: 'quote', subject: 'Hello', sendBody: 'World', reminderBody: '', attachmentTitle: 'quote.pdf', isDefault: true }],
            expenses: [
                { id: 'expense-active', title: 'Active Expense', date: activeExpenseDate, amount: 10, currency: 'EUR', paymentStatus: 'paid', billingStatus: 'unbilled', isPersonal: true, billable: false, isRecurring: false, isTaxExempt: false },
                { id: 'expense-archived', title: 'Archived Expense', date: archivedExpenseDate, amount: 20, currency: 'EUR', paymentStatus: 'paid', billingStatus: 'unbilled', isPersonal: true, billable: false, isRecurring: false, isTaxExempt: false },
            ],
            expenseRecurrences: [],
            dailyGoals: [],
            plannerAttachments: [],
            timers: [{ projectId: 'project-1', taskId: 'task-active', timerInstanceId: 'timer-imported', startTime: Date.UTC(2026, 3, 1), paused: true, pausedElapsedTime: 120000, note: 'Imported timer', lastActive: Date.UTC(2026, 3, 1, 2) }],
            preferences: { currency: 'EUR' },
        })

        expect(store.emailTemplates.has('email-template-1')).toBe(true)
        expect(store.projects.get('project-1').get('notes')).toEqual(expect.objectContaining({
            type: 'tiptap-json',
            plainTextPreview: 'Imported note',
        }))
        expect(store.projects.get('project-1').get('taskView')).toBe('kanban')
        expect(store.projects.get('project-1').get('taskSort')).toBe('manual')
        expect(store.projects.get('project-1').toJSON()).toEqual(expect.objectContaining({
            statusMode: 'quote',
            deadline: '2026-05-31',
            budgetAmount: 1800,
        }))
        expect(store.tasks.has('task-active')).toBe(true)
        expect(store.tasks.get('task-active').get('sortOrder')).toBe(1000)
        expect(store.tasks.get('task-active').toJSON()).toEqual(expect.objectContaining({
            estimatedHours: 2.25,
            estimatedFlatAmount: 400,
        }))
        expect((await store.loadArchivedTasks()).has('task-archived')).toBe(true)
        expect((await store.loadArchivedTasks()).get('task-archived').get('sortOrder')).toBe(2000)
        expect((await store.loadArchivedTasks()).get('task-archived').toJSON()).toEqual(expect.objectContaining({
            estimatedHours: 1,
        }))
        expect(store.activeTimeEntries.has('entry-active')).toBe(true)
        expect((await store.loadEntriesForYear(2024)).has('entry-2024')).toBe(true)
        expect(store.invoices.has('invoice-active')).toBe(true)
        expect((await store.loadArchivedInvoices()).has('invoice-archived')).toBe(true)
        expect(store.expenses.has('expense-active')).toBe(true)
        expect((await store.loadArchivedExpenses()).has('expense-archived')).toBe(true)
        expect(store.timers.has('project-1')).toBe(false)

        store.destroy()
    })

    it('recovers the previous workspace and active timers when restore application fails', async () => {
        const store = new YjsStore()
        await store.initialize()

        store.projects.set('project-original', objectToYMap({
            id: 'project-original',
            title: 'Original project',
        }))
        store.tasks.set('task-original', objectToYMap({
            id: 'task-original',
            title: 'Original task',
            projectId: 'project-original',
        }))
        store.timers.set('project-original', objectToYMap({
            projectId: 'project-original',
            taskId: 'task-original',
            timerInstanceId: 'timer-original',
            startTime: Date.UTC(2026, 6, 10, 8),
            paused: true,
            pausedElapsedTime: 60_000,
            note: 'Protected timer',
            lastActive: Date.UTC(2026, 6, 10, 9),
        }))

        const originalImport = store.importBackupData.bind(store)
        vi.spyOn(store, 'importBackupData')
            .mockImplementationOnce(async () => {
                store.projects.set('project-partial', objectToYMap({
                    id: 'project-partial',
                    title: 'Partially imported project',
                }))
                throw new Error('simulated persistence failure')
            })
            .mockImplementation(originalImport)

        await expect(store.replaceAllDataWithBackup({
            projects: [{ id: 'project-replacement', title: 'Replacement project' }],
        })).rejects.toThrow('the previous workspace was recovered')

        expect(store.projects.has('project-original')).toBe(true)
        expect(store.projects.has('project-partial')).toBe(false)
        expect(store.projects.has('project-replacement')).toBe(false)
        expect(store.timers.has('project-original')).toBe(true)

        store.destroy()
    })

    it('rejects an invalid replacement before mutating the current workspace', async () => {
        const store = new YjsStore()
        await store.initialize()
        store.projects.set('project-protected', objectToYMap({
            id: 'project-protected',
            title: 'Protected project',
        }))
        store.tasks.set('task-protected', objectToYMap({
            id: 'task-protected',
            title: 'Protected task',
            projectId: 'project-protected',
        }))

        const coreBefore = Array.from(Y.encodeStateVector(store.coreDoc))

        await expect(store.replaceAllDataWithBackup({
            projects: [{ id: 'project-invalid', title: 'Invalid replacement' }],
            tasks: [{ id: 'task-invalid', title: 'Broken reference', projectId: 'missing-project' }],
        })).rejects.toThrow('references non-existent project')

        expect(Array.from(Y.encodeStateVector(store.coreDoc))).toEqual(coreBefore)
        expect(readStored(store.projects, 'project-protected')).toEqual(expect.objectContaining({
            title: 'Protected project',
        }))
        expect(readStored(store.tasks, 'task-protected')).toEqual(expect.objectContaining({
            projectId: 'project-protected',
        }))
        expect(restoreJournalState.record).toBeNull()

        store.destroy()
    })

    it('replacement-restores canceled invoices in core with retained project identity and no portable billing journal', async () => {
        const store = new YjsStore()
        await store.initialize()
        const canceledAt = Date.parse('2026-07-14T10:30:00Z')

        store.projects.set('project-original', objectToYMap({
            id: 'project-original',
            title: 'Original project',
        }))
        store.invoiceBillingOperations.set('operation-original', objectToYMap({
            version: 1,
            operationId: 'operation-original',
            invoiceId: 'invoice-original',
            kind: 'cancel',
            state: 'complete',
            lastCompletedPhase: 'complete',
            createdAt: 1,
            updatedAt: 1,
        }))

        await store.replaceAllDataWithBackup({
            projects: [{
                id: 'project-canceled',
                title: 'Canceled invoice project',
                invoiceIds: ['invoice-canceled'],
            }],
            clients: [{ id: 'client-canceled', title: 'Canceled invoice client' }],
            invoices: [{
                id: 'invoice-canceled',
                projectId: 'project-canceled',
                projectIds: ['project-canceled'],
                clientId: 'client-canceled',
                invoiceNumber: 'INV-CANCELED',
                date: '2025-01-01',
                dueDate: '2025-01-31',
                status: 'canceled',
                canceledAt,
                cancellationReason: 'Duplicate invoice',
                items: [],
                subtotal: 100,
                tax: 20,
                total: 120,
                currency: 'EUR',
            }],
        })

        expect(store.projects.has('project-original')).toBe(false)
        expect(store.projects.get('project-canceled').toJSON()).toEqual(expect.objectContaining({
            invoiceIds: ['invoice-canceled'],
        }))
        expect(store.invoices.get('invoice-canceled').toJSON()).toEqual(expect.objectContaining({
            invoiceNumber: 'INV-CANCELED',
            status: 'canceled',
            canceledAt,
            cancellationReason: 'Duplicate invoice',
            total: 120,
        }))
        expect((await store.loadArchivedInvoices()).has('invoice-canceled')).toBe(false)
        expect(store.invoiceBillingOperations.size).toBe(0)

        const exported = await store.exportBackupData({
            backupType: 'manual',
            exportDate: '2026-07-14T11:00:00.000Z',
        })
        expect(exported).toEqual(expect.objectContaining({
            version: '1.5',
            invoices: [expect.objectContaining({
                id: 'invoice-canceled',
                status: 'canceled',
                canceledAt,
                cancellationReason: 'Duplicate invoice',
            })],
        }))
        expect(exported).not.toHaveProperty('invoiceBillingOperations')

        store.destroy()
    })

    it('recovers a durably journaled workspace after the browser stopped mid-restore', async () => {
        const partialCore = new Y.Doc()
        partialCore.getMap('projects').set('project-partial', objectToYMap({
            id: 'project-partial',
            title: 'Partial replacement',
        }))
        docs.set('core', partialCore)
        docs.set('entries-active', new Y.Doc())

        restoreJournalState.record = {
            version: 1,
            operationId: 'restore-interrupted',
            createdAt: Date.now(),
            rollback: {
                version: '1.4',
                exportDate: new Date().toISOString(),
                backupType: 'manual',
                projects: [{ id: 'project-original', title: 'Original project' }],
                tasks: [{ id: 'task-original', title: 'Original task', projectId: 'project-original' }],
                timeEntries: [],
                invoices: [],
                paymentMethods: [],
                expenseCategories: [],
                taxReturnPeriods: [],
                businessInfos: [],
                businessBrandAssets: [],
                clients: [],
                invoiceTemplates: [],
                emailTemplates: [],
                expenses: [],
                expenseRecurrences: [],
                dailyGoals: [],
                plannerAttachments: [],
                preferences: {},
            },
            rollbackTimers: [{
                projectId: 'project-original',
                taskId: 'task-original',
                timerInstanceId: 'timer-original',
                startTime: Date.UTC(2026, 6, 10, 8),
            }],
            replacement: {
                projects: [{ id: 'project-replacement', title: 'Replacement project' }],
            },
        }

        const store = new YjsStore()
        await store.initialize()

        expect(store.projects.has('project-original')).toBe(true)
        expect(store.projects.has('project-partial')).toBe(false)
        expect(store.projects.has('project-replacement')).toBe(false)
        expect(store.tasks.has('task-original')).toBe(true)
        expect(store.timers.has('project-original')).toBe(true)
        expect(restoreJournalState.record).toBe(null)

        store.destroy()
    })

    it('refreshes connected cloud docs before manual export when requested', async () => {
        const store = new YjsStore()
        await store.initialize()
        await store.connectDrive('worker-placeholder', 'session-1')

        const provider = providerInstances[0]
        provider.getEntryYears.mockReturnValue([2024])

        await store.exportBackupData({
            backupType: 'manual',
            refreshFromCloud: true,
        })

        expect(provider.sync).toHaveBeenCalledWith(true, { allowPull: true, forceFullState: false })
        expect(provider.syncAndSubscribeDoc).toHaveBeenCalledWith('tasks-archived', { allowPull: true })
        expect(provider.syncAndSubscribeDoc).toHaveBeenCalledWith('invoices-archived', { allowPull: true })
        expect(provider.syncAndSubscribeDoc).toHaveBeenCalledWith('expenses-archived', { allowPull: true })
        expect(provider.syncAndSubscribeDoc).toHaveBeenCalledWith('entries-2024', { allowPull: true })

        store.destroy()
    })

    it('serializes lazy cloud refreshes while building a complete backup', async () => {
        const store = new YjsStore()
        await store.initialize()
        await store.connectDrive('worker-placeholder', 'session-1')

        const provider = providerInstances[0]
        provider.getEntryYears.mockReturnValue([2024])

        let activeRefreshes = 0
        let maximumConcurrentRefreshes = 0
        provider.syncAndSubscribeDoc.mockImplementation(async () => {
            activeRefreshes += 1
            maximumConcurrentRefreshes = Math.max(maximumConcurrentRefreshes, activeRefreshes)
            await new Promise((resolve) => setTimeout(resolve, 0))
            activeRefreshes -= 1
        })

        await store.exportBackupData({
            backupType: 'automatic',
            refreshLazyDocsFromCloud: true,
        })

        expect(provider.syncAndSubscribeDoc).toHaveBeenCalledTimes(4)
        expect(maximumConcurrentRefreshes).toBe(1)

        store.destroy()
    })
})

describe('YjsStore task hierarchy archiving', () => {
    beforeEach(() => {
        storage.clear()
        localStorage.getItem.mockImplementation((key) => storage.get(key))
        localStorage.setItem.mockImplementation((key, value) => {
            storage.set(key, String(value))
        })
        localStorage.removeItem.mockImplementation((key) => {
            storage.delete(key)
        })
        localStorage.clear.mockImplementation(() => {
            storage.clear()
        })

        localStorage.clear()

        docs.forEach((doc) => doc.destroy())
        docs.clear()
        providerInstances.length = 0
        providerMockState.hasLocalChangesToPush = false
    })

    it('archives a parent task together with descendant subtasks', async () => {
        const store = new YjsStore()
        await store.initialize()

        const coreDoc = docs.get('core')
        coreDoc.getMap('tasks').set('parent', objectToYMap({
            id: 'parent',
            title: 'Parent task',
            projectId: null,
            parentTaskId: null,
            archived: false,
        }))
        coreDoc.getMap('tasks').set('child', objectToYMap({
            id: 'child',
            title: 'Child task',
            projectId: null,
            parentTaskId: 'parent',
            archived: false,
        }))

        await store.archiveTask('parent')

        const archivedMap = await store.loadArchivedTasks()

        expect(coreDoc.getMap('tasks').has('parent')).toBe(false)
        expect(coreDoc.getMap('tasks').has('child')).toBe(false)
        expect(archivedMap.has('parent')).toBe(true)
        expect(archivedMap.has('child')).toBe(true)
        expect(archivedMap.get('parent').get('archived')).toBe(true)
        expect(archivedMap.get('child').get('parentTaskId')).toBe('parent')

        store.destroy()
    })

    it('unarchives a parent task together with descendant subtasks', async () => {
        const store = new YjsStore()
        await store.initialize()

        const archivedMap = await store.loadArchivedTasks()
        archivedMap.set('parent', objectToYMap({
            id: 'parent',
            title: 'Parent task',
            projectId: null,
            parentTaskId: null,
            archived: true,
            archivedOnDate: '2026-05-25',
        }))
        archivedMap.set('child', objectToYMap({
            id: 'child',
            title: 'Child task',
            projectId: null,
            parentTaskId: 'parent',
            archived: true,
            archivedOnDate: '2026-05-25',
        }))

        await store.unarchiveTask('parent')

        const coreDoc = docs.get('core')

        expect(archivedMap.has('parent')).toBe(false)
        expect(archivedMap.has('child')).toBe(false)
        expect(coreDoc.getMap('tasks').has('parent')).toBe(true)
        expect(coreDoc.getMap('tasks').has('child')).toBe(true)
        expect(coreDoc.getMap('tasks').get('parent').get('archived')).toBe(false)
        expect(coreDoc.getMap('tasks').get('child').get('parentTaskId')).toBe('parent')

        store.destroy()
    })

    it('deduplicates a legacy task move that stopped after writing the archive copy', async () => {
        const store = new YjsStore()
        await store.initialize()

        const activeMap = docs.get('core').getMap('tasks')
        activeMap.set('task-1', objectToYMap({
            id: 'task-1',
            title: 'Stale active copy',
            archived: false,
        }))

        const archivedDoc = new Y.Doc()
        docs.set('tasks-archived', archivedDoc)
        archivedDoc.getMap('tasks').set('task-1', objectToYMap({
            id: 'task-1',
            title: 'Archived copy',
            archived: true,
            archivedOnDate: '2026-07-01',
        }))

        const archivedMap = await store.loadArchivedTasks()

        expect(activeMap.has('task-1')).toBe(false)
        expect(archivedMap.get('task-1').get('title')).toBe('Archived copy')

        store.destroy()
    })

    it('finishes the newest task unarchive transition after a stale archive replay', async () => {
        const store = new YjsStore()
        await store.initialize()

        const activeMap = docs.get('core').getMap('tasks')
        activeMap.set('task-1', objectToYMap({
            id: 'task-1',
            title: 'Restored task',
            archived: false,
            _archiveTransition: {
                operationId: 'unarchive-new',
                targetDoc: 'core',
                changedAt: 200,
            },
        }))

        const archivedDoc = new Y.Doc()
        docs.set('tasks-archived', archivedDoc)
        archivedDoc.getMap('tasks').set('task-1', objectToYMap({
            id: 'task-1',
            title: 'Old archived copy',
            archived: true,
            _archiveTransition: {
                operationId: 'archive-old',
                targetDoc: 'tasks-archived',
                changedAt: 100,
            },
        }))

        const archivedMap = await store.loadArchivedTasks()

        expect(archivedMap.has('task-1')).toBe(false)
        expect(activeMap.get('task-1').get('title')).toBe('Restored task')
        expect(activeMap.get('task-1').get('archived')).toBe(false)

        store.destroy()
    })

    it('does not rewrite an already reconciled task archive transition', async () => {
        const store = new YjsStore()
        await store.initialize()

        const activeMap = docs.get('core').getMap('tasks')
        const archivedDoc = new Y.Doc()
        docs.set('tasks-archived', archivedDoc)
        const archivedMap = archivedDoc.getMap('tasks')

        activeMap.set('task-1', objectToYMap({
            id: 'task-1',
            title: 'Already restored',
            archived: false,
            archivedOnDate: null,
            _archiveTransition: {
                operationId: 'unarchive-stable',
                targetDoc: 'core',
                changedAt: 200,
            },
        }))

        const updates = []
        docs.get('core').on('update', (update) => updates.push(update))

        store.reconcileTaskArchiveTransitions(archivedMap)

        expect(updates).toEqual([])
        expect(activeMap.has('task-1')).toBe(true)
        expect(archivedMap.has('task-1')).toBe(false)

        store.destroy()
    })

    it('normalizes a legacy invoice only once', async () => {
        const store = new YjsStore()
        await store.initialize()

        const invoiceMap = docs.get('core').getMap('invoices')
        const nestedMap = objectToYMap({
            id: 'invoice-legacy',
            invoiceNumber: 'INV-LEGACY',
            date: '2026-07-01',
            project: { id: 'project-1', title: 'Legacy project' },
            client: { id: 'client-1', title: 'Legacy client' },
            status: 'sent',
            tasks: [],
            subtotal: 0,
            totalAmount: 0,
        })
        invoiceMap.set('invoice-legacy', nestedMap)

        store.normalizePersistedInvoiceMap(invoiceMap)

        // Preserves nested Y.Map CRDT identity (field-level diff, never full-map replacement)
        expect(invoiceMap.get('invoice-legacy')).toBe(nestedMap)

        const updates = []
        docs.get('core').on('update', (update) => updates.push(update))
        store.normalizePersistedInvoiceMap(invoiceMap)

        expect(updates).toEqual([])

        store.destroy()
    })

    it('deduplicates partial historical entry archival without losing the fresher record', async () => {
        const store = new YjsStore()
        await store.initialize()

        const activeMap = docs.get('entries-active').getMap('timeEntries')
        activeMap.set('entry-1', objectToYMap({
            id: 'entry-1',
            taskId: 'task-1',
            start: Date.UTC(2020, 0, 2),
            end: Date.UTC(2020, 0, 2, 1),
            note: 'stale',
            updatedAt: 100,
        }))

        const yearDoc = new Y.Doc()
        docs.set('entries-2020', yearDoc)
        yearDoc.getMap('timeEntries').set('entry-1', objectToYMap({
            id: 'entry-1',
            taskId: 'task-1',
            start: Date.UTC(2020, 0, 2),
            end: Date.UTC(2020, 0, 2, 2),
            note: 'fresh',
            updatedAt: 200,
        }))

        const yearEntries = await store.loadEntriesForYear(2020)

        expect(activeMap.has('entry-1')).toBe(false)
        expect(yearEntries.get('entry-1').get('note')).toBe('fresh')
        expect(yearEntries.get('entry-1').get('_archiveTransition').targetDoc).toBe('entries-2020')

        store.destroy()
    })

    it('keeps a fresher unarchived invoice active after a stale paid copy replays', async () => {
        const store = new YjsStore()
        await store.initialize()

        const activeMap = docs.get('core').getMap('invoices')
        activeMap.set('invoice-1', objectToYMap({
            id: 'invoice-1',
            projectId: null,
            clientId: 'client-1',
            invoiceNumber: 'INV-1',
            date: '2020-01-02',
            status: 'sent',
            items: [],
            subtotal: 0,
            total: 0,
            updatedAt: 200,
        }))

        const archivedDoc = new Y.Doc()
        docs.set('invoices-archived', archivedDoc)
        archivedDoc.getMap('invoices').set('invoice-1', objectToYMap({
            id: 'invoice-1',
            projectId: null,
            clientId: 'client-1',
            invoiceNumber: 'INV-1',
            date: '2020-01-02',
            status: 'paid',
            paidAt: Date.UTC(2020, 0, 10),
            items: [],
            subtotal: 0,
            total: 0,
            updatedAt: 100,
        }))

        const archivedMap = await store.loadArchivedInvoices()

        expect(archivedMap.has('invoice-1')).toBe(false)
        expect(activeMap.get('invoice-1').get('status')).toBe('sent')
        expect(activeMap.get('invoice-1').get('_archiveTransition').targetDoc).toBe('core')

        store.destroy()
    })

    it('keeps a journaled cancellation in core when a newer stale paid archive copy replays', async () => {
        const store = new YjsStore()
        await store.initialize()
        const originalInvoice = {
            id: 'invoice-canceled-archive-replay',
            projectId: null,
            clientId: 'client-1',
            invoiceNumber: 'INV-CANCELED-ARCHIVE',
            date: '2020-01-02',
            status: 'sent',
            items: [],
            subtotal: 100,
            total: 120,
            updatedAt: 100,
        }
        const desiredInvoice = {
            ...originalInvoice,
            status: 'canceled',
            canceledAt: 200,
            cancellationReason: 'Duplicate invoice',
            paidAt: null,
            paymentCurrencySnapshot: null,
            updatedAt: 200,
        }
        const invoiceUpdates = {
            status: 'canceled',
            canceledAt: 200,
            cancellationReason: 'Duplicate invoice',
            paidAt: null,
            paymentCurrencySnapshot: null,
            updatedAt: 200,
        }
        const application = {
            entriesToDelete: [],
            entriesToClear: [],
            expenseUpdatesToUnbill: [],
            quotedTaskUpdates: [],
            taskCutoffUpdates: [],
            invoiceUpdates,
            releasedTimeEntryCount: 0,
            deletedAdjustmentCount: 0,
            releasedExpenseCount: 0,
            releasedQuotedTaskCount: 0,
            restoredTaskCutoffCount: 0,
            retainedProjectLinkCount: 0,
        }

        store.invoiceBillingOperations.set('cancel-archive-replay', objectToYMap({
            version: 1,
            operationId: 'cancel-archive-replay',
            invoiceId: originalInvoice.id,
            kind: 'cancel',
            state: 'complete',
            invoice: originalInvoice,
            desiredInvoice,
            application,
            createdAt: 200,
            updatedAt: 200,
            lastCompletedPhase: 'complete',
        }))
        const activeMap = docs.get('core').getMap('invoices')
        activeMap.set(originalInvoice.id, objectToYMap(desiredInvoice))
        const archivedDoc = new Y.Doc()
        docs.set('invoices-archived', archivedDoc)
        archivedDoc.getMap('invoices').set(originalInvoice.id, objectToYMap({
            ...originalInvoice,
            status: 'paid',
            paidAt: Date.UTC(2020, 0, 10),
            paymentCurrencySnapshot: {
                capturedAt: 300,
                sourceCurrency: 'EUR',
                sourceAmount: 120,
                preferredCurrencyAtPayment: 'EUR',
                preferredCurrencyAmount: 120,
            },
            updatedAt: 300,
        }))

        const archivedMap = await store.loadArchivedInvoices()

        expect(archivedMap.has(originalInvoice.id)).toBe(false)
        expect(readStored(activeMap, originalInvoice.id)).toEqual(expect.objectContaining({
            status: 'canceled',
            canceledAt: 200,
            cancellationReason: 'Duplicate invoice',
            paidAt: null,
            paymentCurrencySnapshot: null,
            total: 120,
        }))

        store.destroy()
    })

    it('deduplicates a partial old-expense archival into the archive document', async () => {
        const store = new YjsStore()
        await store.initialize()

        const expense = {
            id: 'expense-1',
            title: 'Old paid expense',
            date: '2020-01-02',
            currency: 'EUR',
            amount: 20,
            paymentStatus: 'paid',
            isPersonal: false,
            billable: false,
            billingStatus: 'unbilled',
            isRecurring: false,
            isTaxExempt: false,
        }
        const activeMap = docs.get('core').getMap('expenses')
        activeMap.set('expense-1', objectToYMap({ ...expense, updatedAt: 100 }))

        const archivedDoc = new Y.Doc()
        docs.set('expenses-archived', archivedDoc)
        archivedDoc.getMap('expenses').set('expense-1', objectToYMap({
            ...expense,
            note: 'preserved archived details',
            updatedAt: 200,
        }))

        const archivedMap = await store.loadArchivedExpenses()

        expect(activeMap.has('expense-1')).toBe(false)
        expect(archivedMap.get('expense-1').get('note')).toBe('preserved archived details')
        expect(archivedMap.get('expense-1').get('_archiveTransition').targetDoc).toBe('expenses-archived')

        store.destroy()
    })

    it('deduplicates concurrent loadArchivedTasks calls until cloud sync completes and pulls after offline load (HIGH-05)', async () => {
        const store = new YjsStore()
        await store.initialize()

        let resolveSync
        let remoteReady = false
        const syncAndSubscribeDoc = vi.fn(() => new Promise((resolve) => {
            resolveSync = () => {
                remoteReady = true
                resolve()
            }
        }))
        store.driveProvider = {
            isConnected: () => true,
            isRemoteDocumentReady: () => remoteReady,
            markDocsForFullStateUpload: vi.fn(),
            syncAndSubscribeDoc,
            disconnect: vi.fn(),
        }

        const firstCall = store.loadArchivedTasks({ allowPullFromDrive: true })
        const secondCall = store.loadArchivedTasks({ allowPullFromDrive: true })

        let secondResolved = false
        secondCall.then(() => { secondResolved = true })
        await Promise.resolve()
        await Promise.resolve()
        expect(secondResolved).toBe(false)

        resolveSync()
        await Promise.all([firstCall, secondCall])
        expect(syncAndSubscribeDoc).toHaveBeenCalledTimes(1)

        // If remote later becomes unready, allowPullFromDrive pulls again even though loaded locally
        remoteReady = false
        const thirdCall = store.loadArchivedTasks({ allowPullFromDrive: true })
        await Promise.resolve()
        resolveSync()
        await thirdCall
        expect(syncAndSubscribeDoc).toHaveBeenCalledTimes(2)

        store.destroy()
    })

    it('deduplicates active and archived records in getAllTasks and getAllInvoices after reconciliation (HIGH-04)', async () => {
        const store = new YjsStore()
        await store.initialize()

        store.tasks.set('task-dup', objectToYMap({
            id: 'task-dup',
            projectId: 'proj-1',
            title: 'Active copy',
            updatedAt: 100,
        }))
        const archivedDoc = new Y.Doc()
        docs.set('tasks-archived', archivedDoc)
        archivedDoc.getMap('tasks').set('task-dup', objectToYMap({
            id: 'task-dup',
            projectId: 'proj-1',
            title: 'Archived copy',
            archived: true,
            updatedAt: 200,
            _archiveTransition: { operationId: 'op-1', targetDoc: 'tasks-archived', changedAt: 200 },
        }))

        const allTasks = await store.getAllTasks()
        expect(allTasks.filter(t => t.id === 'task-dup')).toHaveLength(1)
        expect(allTasks[0].title).toBe('Archived copy')

        store.destroy()
    })

    it('preserves a newer content edit over a later archive-move timestamp during reconciliation (CRIT-02)', async () => {
        const store = new YjsStore()
        await store.initialize()

        const activeMap = docs.get('core').getMap('tasks')
        activeMap.set('task-fresh', objectToYMap({
            id: 'task-fresh',
            title: 'Edited on device B',
            archived: false,
            updatedAt: 500,
        }))

        const archivedDoc = new Y.Doc()
        docs.set('tasks-archived', archivedDoc)
        archivedDoc.getMap('tasks').set('task-fresh', objectToYMap({
            id: 'task-fresh',
            title: 'Stale pre-edit copy',
            archived: true,
            updatedAt: 100,
            _archiveTransition: {
                operationId: 'archive-later',
                targetDoc: 'tasks-archived',
                changedAt: 900,
            },
        }))

        const archivedMap = await store.loadArchivedTasks()
        expect(activeMap.has('task-fresh')).toBe(false)
        expect(archivedMap.get('task-fresh').get('title')).toBe('Edited on device B')

        store.destroy()
    })

    it('persists edited draft fields and newly allocated invoiceNumber when finalizing a saved draft (CRIT-05)', async () => {
        const store = new YjsStore()
        await store.initialize()

        store.invoices.set('draft-1', objectToYMap({
            id: 'draft-1',
            projectId: 'proj-1',
            clientId: 'client-1',
            invoiceNumber: 'INV-2026-0001',
            date: '2026-04-01',
            status: 'draft',
            draftNumberMode: 'automatic',
            items: [{ description: 'Work', quantity: 5, rate: 100, amount: 500 }],
            subtotal: 500,
            total: 500,
            createdAt: 100,
        }))

        const desiredInvoice = {
            id: 'draft-1',
            projectId: 'proj-1',
            clientId: 'client-1',
            invoiceNumber: 'INV-2026-0002',
            date: '2026-04-01',
            status: 'sent',
            draftNumberMode: 'automatic',
            items: [{ description: 'Work', quantity: 8, rate: 100, amount: 800 }],
            subtotal: 800,
            total: 800,
            note: 'Edited before finalizing',
            createdAt: 100,
            updatedAt: 500,
        }
        const application = {
            adjustmentEntryIdsToDelete: [],
            adjustmentEntriesToUpdate: [],
            adjustmentEntriesToCreate: [],
            timeEntryUpdates: [],
            expenseUpdates: [],
            taskCutoffUpdates: [],
            quotedTaskUpdates: [],
            projectLinkUpdates: [],
            invoiceTemplateSequenceUpdate: null,
            invoiceUpdates: { status: 'sent', updatedAt: 500 },
            billedEntryCount: 0,
            billedExpenseCount: 0,
            updatedTaskCount: 0,
            updatedProjectInvoiceReferences: false,
            advancedInvoiceSequence: false,
        }

        const finalized = await store.commitInvoiceFinalization({
            operationId: 'op-finalize-draft',
            desiredInvoice,
            application,
            createdAt: 500,
        })

        expect(finalized.invoiceNumber).toBe('INV-2026-0002')
        expect(finalized.subtotal).toBe(800)
        expect(finalized.total).toBe(800)
        expect(finalized.note).toBe('Edited before finalizing')
        expect(finalized.status).toBe('sent')

        store.destroy()
    })

    it('clears active timers on archived task subtrees and unarchives legacy core-archived tasks (CRIT-13, HIGH-13)', async () => {
        const store = new YjsStore()
        await store.initialize()

        store.projects.set('proj-1', objectToYMap({ id: 'proj-1', title: 'Proj' }))
        store.tasks.set('parent-1', objectToYMap({ id: 'parent-1', title: 'Parent', projectId: 'proj-1', archived: false }))
        store.tasks.set('child-1', objectToYMap({ id: 'child-1', title: 'Child', projectId: 'proj-1', parentTaskId: 'parent-1', archived: false }))
        store.timers.set('proj-1', objectToYMap({
            projectId: 'proj-1',
            taskId: 'child-1',
            startTime: 1_000,
            paused: false,
            pausedElapsedTime: 0,
        }))

        await store.archiveTask('parent-1')

        expect(store.timers.has('proj-1')).toBe(false)
        expect(store.tasks.has('parent-1')).toBe(false)
        expect(store.tasks.has('child-1')).toBe(false)
        expect(store.archivedTasks.has('parent-1')).toBe(true)
        expect(store.archivedTasks.has('child-1')).toBe(true)

        // Legacy TaskTree-archived task still residing in core.tasks
        store.tasks.set('legacy-archived', objectToYMap({
            id: 'legacy-archived',
            title: 'Legacy Archived',
            projectId: 'proj-1',
            archived: true,
            archivedOnDate: '2026-01-01',
        }))

        await store.unarchiveTask('legacy-archived')

        expect(store.tasks.get('legacy-archived').get('archived')).toBe(false)
        expect(store.tasks.get('legacy-archived').get('archivedOnDate')).toBeNull()

        store.destroy()
    })
})
