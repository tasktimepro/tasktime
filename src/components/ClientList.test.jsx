import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ClientList from './ClientList'

const toastMocks = vi.hoisted(() => ({

    showError: vi.fn(),
    showSuccess: vi.fn()
}))

const clientsHookMocks = vi.hoisted(() => ({

    deleteClient: vi.fn(),
    updateClient: vi.fn(),
    updateClientWithPolicyLock: vi.fn(),
    clients: []
}))

const projectHookMocks = vi.hoisted(() => ({

    deleteProject: vi.fn(),
    updateProject: vi.fn(),
    projects: []
}))

const invoiceHookMocks = vi.hoisted(() => ({

    deleteInvoice: vi.fn(),
    invoices: []
}))

const expensesHookMocks = vi.hoisted(() => ({

    deleteExpense: vi.fn(),
    unbillExpensesForInvoice: vi.fn(),
    expenses: []
}))

const recurrencesHookMocks = vi.hoisted(() => ({

    deleteRecurrence: vi.fn(),
    recurrences: []
}))

vi.mock('../hooks/useToast.ts', () => ({

    useToast: () => ({
        showError: toastMocks.showError,
        showSuccess: toastMocks.showSuccess
    })
}))

vi.mock('../contexts/YjsContext', () => ({

    useYjs: () => ({
        store: {
            projects: { doc: { transact: (cb) => cb() } },
            activeEntriesDoc: { transact: (cb) => cb() }
        }
    })
}))

vi.mock('../hooks/useClients.ts', () => ({

    useClients: () => ({
        clients: clientsHookMocks.clients,
        updateClient: clientsHookMocks.updateClient,
        updateClientWithPolicyLock: clientsHookMocks.updateClientWithPolicyLock,
        deleteClient: clientsHookMocks.deleteClient
    })
}))

vi.mock('../hooks/useProjects.ts', () => ({

    useProjects: () => ({
        projects: projectHookMocks.projects,
        updateProject: projectHookMocks.updateProject,
        deleteProject: projectHookMocks.deleteProject
    })
}))

vi.mock('../hooks/useTasks.ts', () => ({

    useTasks: () => ({
        tasks: [],
        deleteTask: vi.fn()
    })
}))

vi.mock('../hooks/useTimeEntries.ts', () => ({

    useTimeEntries: () => ({
        entries: [],
        deleteEntry: vi.fn()
    })
}))

vi.mock('../hooks/useInvoices.ts', () => ({

    useInvoices: () => ({
        invoices: invoiceHookMocks.invoices,
        deleteInvoice: invoiceHookMocks.deleteInvoice
    })
}))

vi.mock('../hooks/useExpenses.ts', () => ({

    useExpenses: () => ({
        expenses: expensesHookMocks.expenses,
        deleteExpense: expensesHookMocks.deleteExpense,
        unbillExpensesForInvoice: expensesHookMocks.unbillExpensesForInvoice
    })
}))

vi.mock('../hooks/useExpenseRecurrences.ts', () => ({

    useExpenseRecurrences: () => ({
        recurrences: recurrencesHookMocks.recurrences,
        deleteRecurrence: recurrencesHookMocks.deleteRecurrence
    })
}))

vi.mock('../hooks/usePreferences.ts', () => ({

    usePreferences: () => ({
        preferences: { clientSort: 'createdAt' },
        updatePreferences: vi.fn()
    })
}))

describe('ClientList', () => {

    beforeEach(() => {
        clientsHookMocks.deleteClient.mockClear()
        clientsHookMocks.updateClientWithPolicyLock.mockReset()
        projectHookMocks.deleteProject.mockClear()
        projectHookMocks.updateProject.mockClear()
        invoiceHookMocks.deleteInvoice.mockClear()
        expensesHookMocks.deleteExpense.mockClear()
        expensesHookMocks.unbillExpensesForInvoice.mockClear()
        recurrencesHookMocks.deleteRecurrence.mockClear()

        clientsHookMocks.clients = [
            { id: 'client-1', title: 'Client One', createdAt: Date.now() }
        ]

        projectHookMocks.projects = []
        invoiceHookMocks.invoices = []

        expensesHookMocks.expenses = [
            { id: 'expense-1', clientId: 'client-1', projectId: null }
        ]

        recurrencesHookMocks.recurrences = [
            { id: 'recurrence-1', clientId: 'client-1', projectId: null }
        ]
    })

    it('requires confirmation and delegates the client cascade to the complete deletion hook', async () => {
        const user = userEvent.setup()

        render(
            <ClientList
                onSelectClient={vi.fn()}
                openClientModal={vi.fn()}
                editClientModal={vi.fn()}
            />
        )

        await user.click(screen.getByLabelText('More actions'))
        await user.click(screen.getByText('Delete'))

        expect(clientsHookMocks.deleteClient).not.toHaveBeenCalled()
        await user.click(screen.getByText('Delete Client'))
        expect(clientsHookMocks.deleteClient).toHaveBeenCalledWith('client-1', { alsoDeleteProjects: false, includeInvoiceDeletion: false })
        expect(expensesHookMocks.deleteExpense).not.toHaveBeenCalled()
    })

    it('keeps the header actions inline with flexible wrapping instead of forcing a mobile stack', () => {
        render(
            <ClientList
                onSelectClient={vi.fn()}
                openClientModal={vi.fn()}
                editClientModal={vi.fn()}
            />
        )

        const header = screen.getByText(/Clients/).parentElement
        const actions = screen.getByRole('button', { name: 'New Client' }).parentElement

        expect(header?.className).toContain('flex-wrap')
        expect(header?.className).toContain('items-center')
        expect(header?.className).not.toContain('flex-col')
        expect(actions?.className).toContain('ml-auto')
        expect(actions?.className).toContain('flex-wrap')
    })

    it('identifies the page with the shared clients icon and hides the count on phones', () => {
        render(
            <ClientList
                onSelectClient={vi.fn()}
                openClientModal={vi.fn()}
                editClientModal={vi.fn()}
            />
        )

        const pageHeading = screen.getByRole('heading', { name: 'Clients (1)' })
        const count = pageHeading.querySelector('span')

        expect(pageHeading.querySelector('svg')).toHaveClass('lucide-users', 'text-muted-foreground')
        expect(pageHeading.querySelector('svg')).not.toHaveClass('status-info-text-strong')
        expect(count).toHaveClass('hidden', 'sm:inline')
    })

    it('renders archived client menu triggers with the same styling as active client cards', async () => {
        const user = userEvent.setup()

        clientsHookMocks.clients = [
            { id: 'client-1', title: 'Active Client', createdAt: Date.now(), archived: false },
            { id: 'client-2', title: 'Archived Client', createdAt: Date.now(), archived: true },
        ]

        render(
            <ClientList
                onSelectClient={vi.fn()}
                openClientModal={vi.fn()}
                editClientModal={vi.fn()}
            />
        )

        await user.click(screen.getByRole('button', { name: /Archived Clients/i }))

        const menuButtons = screen.getAllByRole('button', { name: 'More actions' })

        expect(menuButtons).toHaveLength(2)
        expect(menuButtons[0].className).toBe(menuButtons[1].className)
        expect(screen.getByRole('heading', { name: 'Active Client' }).closest('.grid')).toHaveClass('gap-5')
        expect(screen.getByRole('heading', { name: 'Archived Client' }).closest('.grid')).toHaveClass('gap-5')
    })

    it('explains the Free active-client limit when an archived client cannot be restored', async () => {
        const user = userEvent.setup()
        clientsHookMocks.clients = [
            { id: 'client-1', title: 'Active Client', createdAt: Date.now(), archived: false },
            { id: 'client-2', title: 'Archived Client', createdAt: Date.now(), archived: true },
        ]
        clientsHookMocks.updateClientWithPolicyLock.mockRejectedValue({
            decision: { code: 'ENTITLEMENT_REQUIRED' },
        })

        render(
            <ClientList
                onSelectClient={vi.fn()}
                openClientModal={vi.fn()}
                editClientModal={vi.fn()}
            />
        )

        await user.click(screen.getByRole('button', { name: /Archived Clients/i }))
        await user.click(screen.getAllByRole('button', { name: 'More actions' })[1])
        await user.click(screen.getByText('Unarchive'))

        expect(toastMocks.showError).toHaveBeenCalledWith(
            'Free includes one active client. Unlock unlimited clients to restore another.'
        )
    })

    it('deletes both project-linked and client-only invoices when deleting a client with projects', async () => {
        const user = userEvent.setup()

        projectHookMocks.projects = [
            { id: 'project-1', title: 'Project One', preferredClientId: 'client-1' }
        ]
        invoiceHookMocks.invoices = [
            { id: 'invoice-project', clientId: 'client-1', projectIds: ['project-1'] },
            { id: 'invoice-client-only', clientId: 'client-1', projectId: null },
            { id: 'invoice-other', clientId: 'client-2', projectId: null },
        ]

        render(
            <ClientList
                onSelectClient={vi.fn()}
                openClientModal={vi.fn()}
                editClientModal={vi.fn()}
            />
        )

        await user.click(screen.getByLabelText('More actions'))
        await user.click(screen.getByText('Delete'))
        await user.click(screen.getByText('Delete Client & All Projects'))

        expect(clientsHookMocks.deleteClient).toHaveBeenCalledWith('client-1', { alsoDeleteProjects: true, includeInvoiceDeletion: true })
        expect(invoiceHookMocks.deleteInvoice).not.toHaveBeenCalled()
    })

})
