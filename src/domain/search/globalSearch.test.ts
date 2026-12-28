import { describe, it, expect } from 'vitest';
import {
    buildGlobalSearchResults,
    getInvoiceListTabForSearch,
    splitSearchHighlightSegments,
    type GlobalSearchCorpus,
} from './globalSearch';

const makeCorpus = (overrides: Partial<GlobalSearchCorpus> = {}): GlobalSearchCorpus => ({
    projects: [
        {
            id: 'proj-1',
            title: 'Acme Website Redesign',
            preferredClientId: 'client-1',
            color: '#2563eb',
            archived: false,
            updatedAt: 300,
        },
        {
            id: 'proj-2',
            title: 'Legacy Migration',
            preferredClientId: 'client-2',
            archived: true,
            updatedAt: 500,
        },
        {
            id: 'proj-3',
            title: 'Internal Admin',
            color: '#10b981',
            statusMode: 'quote',
            archived: false,
            updatedAt: 400,
        },
    ],
    clients: [
        {
            id: 'client-1',
            title: 'Acme Studio',
            contactPerson: 'Elena Novak',
            email: 'billing@acme.test',
            vat: 'SI12345678',
            color: '#2563eb',
            archived: false,
        },
        {
            id: 'client-2',
            title: 'Café Müller GmbH',
            email: 'hello@muller.de',
            archived: false,
        },
    ],
    tasks: [
        {
            id: 'task-1',
            title: 'Build hero section',
            projectId: 'proj-1',
            completed: false,
            updatedAt: 250,
        },
        {
            id: 'task-2',
            title: 'Audit responsive nav',
            projectId: 'proj-1',
            parentTaskId: 'task-1',
            completed: false,
            updatedAt: 260,
        },
        {
            id: 'task-3',
            title: 'File quarterly VAT return',
            projectId: null,
            completed: false,
            updatedAt: 240,
        },
        {
            id: 'task-4',
            title: 'Build old prototype',
            projectId: 'proj-1',
            completed: true,
            updatedAt: 100,
        },
    ],
    invoices: [
        {
            id: 'inv-1',
            invoiceNumber: 'INV-2026-041',
            clientId: 'client-1',
            projectId: 'proj-1',
            status: 'paid',
            total: 2400,
            currency: 'EUR',
            date: '2026-11-10',
            createdAt: 1000,
        },
        {
            id: 'inv-2',
            invoiceNumber: 'INV-2026-042',
            clientId: 'client-2',
            projectId: 'proj-2',
            status: 'sent',
            dueDate: '2020-01-01',
            total: 950,
            currency: 'USD',
            date: '2026-11-15',
            createdAt: 1100,
        },
        {
            id: 'inv-3',
            invoiceNumber: 'DRAFT-001',
            clientId: 'client-1',
            status: 'draft',
            total: 500,
            currency: 'EUR',
            date: '2026-11-20',
            createdAt: 1200,
        },
    ],
    expenses: [
        {
            id: 'exp-1',
            title: 'Figma Team Seat',
            supplierName: 'Figma Inc.',
            receiptNumber: 'RCPT-8841',
            categoryId: 'cat-1',
            projectId: 'proj-1',
            clientId: 'client-1',
            paymentStatus: 'paid',
            amount: 45,
            currency: 'EUR',
            date: '2026-11-09',
            updatedAt: 900,
        },
        {
            id: 'exp-2',
            title: 'Train ticket to Munich',
            supplierName: 'Deutsche Bahn',
            categoryId: 'cat-2',
            paymentStatus: 'unpaid',
            amount: 120,
            currency: 'EUR',
            date: '2026-11-12',
            updatedAt: 950,
        },
    ],
    categories: [
        { id: 'cat-1', name: 'Software & SaaS' },
        { id: 'cat-2', name: 'Travel' },
    ],
    timers: [
        {
            projectId: 'proj-1',
            taskId: 'task-1',
            paused: false,
            lastActive: 5000,
        },
    ],
    darkMode: false,
    totalsHidden: false,
    preferredCurrency: 'EUR',
    ...overrides,
});

describe('globalSearch', () => {
    it('builds quick-jump groups for an empty query with active timers and active projects first', () => {
        const result = buildGlobalSearchResults(makeCorpus(), '');
        const groupIds = result.groups.map((group) => group.id);

        expect(groupIds).toEqual(['timers', 'projects', 'actions', 'pages']);
        expect(result.groups[0].items[0]).toMatchObject({
            id: 'timer:task-1',
            kind: 'task',
            title: 'Build hero section',
            badge: { label: 'Running', tone: 'success' },
        });
        // Active projects only in default quick jump; active-timer project comes first, then by recency
        expect(result.groups[1].items.map((item) => item.entityId)).toEqual(['proj-1', 'proj-3']);
        expect(result.groups[1].items.some((item) => item.entityId === 'proj-2')).toBe(false);
        expect(result.groups[2].items.map((item) => item.actionId)).toContain('create-task');
        expect(result.groups[2].items.map((item) => item.actionId)).toContain('toggle-dark-mode');

        // Without active timers, quick-jump projects sort by recency descending
        const noTimerResult = buildGlobalSearchResults(makeCorpus({ timers: [] }), '');
        expect(noTimerResult.groups[0].id).toBe('projects');
        expect(noTimerResult.groups[0].items.map((item) => item.entityId)).toEqual(['proj-3', 'proj-1']);
    });

    it('matches multi-token and accent-folded queries across entities and ranks active items ahead of archived or completed ones', () => {
        const cafeResult = buildGlobalSearchResults(makeCorpus(), 'cafe muller');
        expect(cafeResult.flatItems[0]).toMatchObject({
            kind: 'client',
            entityId: 'client-2',
            title: 'Café Müller GmbH',
        });

        const buildResult = buildGlobalSearchResults(makeCorpus(), 'build');
        const taskGroup = buildResult.groups.find((group) => group.id === 'tasks');
        // Direct open match first, direct completed match second, subtask matching parent title third
        expect(taskGroup?.items.map((item) => item.entityId)).toEqual(['task-1', 'task-4', 'task-2']);

        const invoiceResult = buildGlobalSearchResults(makeCorpus(), 'acme 041');
        const invoiceGroup = invoiceResult.groups.find((group) => group.id === 'invoices');
        expect(invoiceGroup?.items).toHaveLength(1);
        expect(invoiceGroup?.items[0]).toMatchObject({
            kind: 'invoice',
            entityId: 'inv-1',
            title: 'INV-2026-041',
            invoiceTab: 'paid',
            statusBadge: 'paid',
        });
        expect(invoiceGroup?.items[0].subtitle).toContain('Acme Studio');
        expect(invoiceGroup?.items[0].subtitle).toContain('€2400.00');
    });

    it('matches subtasks with parent context, expenses by vendor or category, and report shortcuts', () => {
        const subtaskResult = buildGlobalSearchResults(makeCorpus(), 'responsive nav');
        const taskItem = subtaskResult.flatItems.find((item) => item.entityId === 'task-2');
        expect(taskItem?.subtitle).toContain('Build hero section');
        expect(taskItem?.subtitle).toContain('Acme Website Redesign');

        const expenseResult = buildGlobalSearchResults(makeCorpus(), 'RCPT-8841');
        const expenseItem = expenseResult.flatItems.find((item) => item.entityId === 'exp-1');
        expect(expenseItem).toMatchObject({
            kind: 'expense',
            title: 'Figma Team Seat',
            statusBadge: 'paid',
        });
        expect(expenseItem?.subtitle).toContain('Figma Inc.');
        expect(expenseItem?.subtitle).toContain('Software & SaaS');
        expect(expenseItem?.subtitle).toContain('€45.00');

        const quoteProjectResult = buildGlobalSearchResults(makeCorpus(), 'Internal Admin');
        expect(quoteProjectResult.flatItems[0]?.badge).toEqual({ label: 'Quote', tone: 'warning' });

        const reportResult = buildGlobalSearchResults(makeCorpus(), 'tax');
        expect(reportResult.flatItems.some((item) => item.kind === 'page' && item.route?.view === 'reports' && item.route?.section === 'tax')).toBe(true);
    });

    it('redacts monetary amounts when totalsHidden is enabled', () => {
        const result = buildGlobalSearchResults(makeCorpus({ totalsHidden: true }), 'figma');
        const expenseItem = result.flatItems.find((item) => item.entityId === 'exp-1');
        expect(expenseItem?.subtitle).not.toContain('45');

        const invResult = buildGlobalSearchResults(makeCorpus({ totalsHidden: true }), 'INV-2026-041');
        const invoiceItem = invResult.flatItems.find((item) => item.entityId === 'inv-1');
        expect(invoiceItem?.subtitle).not.toContain('2,400');
    });

    it('labels dynamic toggle actions based on current darkMode and totalsHidden state', () => {
        const result = buildGlobalSearchResults(makeCorpus({ darkMode: true, totalsHidden: true }), '');
        const actionsGroup = result.groups.find((group) => group.id === 'actions');
        const labels = actionsGroup?.items.map((item) => item.title) || [];

        expect(labels).toContain('Switch to light mode');
        expect(labels).toContain('Show totals');
    });

    it('maps invoice statuses to the corresponding InvoicesList tab', () => {
        expect(getInvoiceListTabForSearch({ status: 'draft' })).toBe('draft');
        expect(getInvoiceListTabForSearch({ status: 'paid' })).toBe('paid');
        expect(getInvoiceListTabForSearch({ status: 'canceled' })).toBe('canceled');
        expect(getInvoiceListTabForSearch({ status: 'sent', dueDate: '2020-01-01' })).toBe('overdue');
        expect(getInvoiceListTabForSearch({ status: 'sent', dueDate: '2099-01-01' })).toBe('outstanding');
    });

    it('splits highlight segments safely for matched query tokens', () => {
        expect(splitSearchHighlightSegments('Acme Website Redesign', 'web red')).toEqual([
            { text: 'Acme ', matched: false },
            { text: 'Web', matched: true },
            { text: 'site ', matched: false },
            { text: 'Red', matched: true },
            { text: 'esign', matched: false },
        ]);

        expect(splitSearchHighlightSegments('Acme Studio', '')).toEqual([
            { text: 'Acme Studio', matched: false },
        ]);

        expect(splitSearchHighlightSegments('Café Müller GmbH', 'cafe muller')).toEqual([
            { text: 'Café', matched: true },
            { text: ' ', matched: false },
            { text: 'Müller', matched: true },
            { text: ' GmbH', matched: false },
        ]);

        expect(splitSearchHighlightSegments('', 'acme')).toEqual([]);
    });

    it('returns zero results for unmatched queries and supports action search', () => {
        const emptyResult = buildGlobalSearchResults(makeCorpus(), 'zzzz-nonexistent');
        expect(emptyResult.groups).toEqual([]);
        expect(emptyResult.flatItems).toEqual([]);
        expect(emptyResult.totalMatches).toBe(0);

        const actionResult = buildGlobalSearchResults(makeCorpus(), 'new expense');
        expect(actionResult.flatItems[0]).toMatchObject({
            kind: 'action',
            actionId: 'create-expense',
            title: 'New expense',
        });
    });

    it('handles paused timers, archived clients, string timestamps, tie-breakers, and maxPerGroup limits', () => {
        const corpus = makeCorpus({
            timers: [
                { projectId: 'proj-1', taskId: 'task-1', isPaused: true },
                { projectId: 'proj-1', taskId: 'missing-task', isPaused: false },
            ],
            projects: [
                { id: 'p-b', title: 'Beta', updatedAt: '2026-10-01T00:00:00Z', archived: false },
                { id: 'p-a', title: 'Alpha', updatedAt: '2026-10-01T00:00:00Z', archived: false },
                { id: 'p-c', title: 'Gamma', archived: false },
                { id: 'proj-1', title: 'Acme Website Redesign', preferredClientId: 'client-1', archived: false },
            ],
            clients: [
                { id: 'client-1', title: 'Acme Studio', archived: false },
                { id: 'client-arch', title: 'Archived Partner', archived: true },
            ],
            expenses: [
                {
                    id: 'exp-same',
                    title: 'Linear',
                    vendor: 'Linear',
                    status: 'unpaid',
                    amount: Number.NaN,
                },
            ],
        });

        // Empty query exercises paused timer badge, ISO string timestamp parsing, and alphabetical tie-break
        const emptyQuery = buildGlobalSearchResults(corpus, '', { maxQuickProjects: 3 });
        expect(emptyQuery.groups[0].items[0].badge).toEqual({ label: 'Paused', tone: 'warning' });
        expect(emptyQuery.groups[1].items.map((item) => item.entityId)).toEqual(['proj-1', 'p-a', 'p-b']);
        expect(emptyQuery.groups[1].totalCount).toBe(4);

        // Archived client badge + exact match scoring + maxPerGroup cap
        const archivedClient = buildGlobalSearchResults(corpus, 'Archived Partner');
        expect(archivedClient.flatItems[0]).toMatchObject({
            kind: 'client',
            entityId: 'client-arch',
            badge: { label: 'Archived', tone: 'neutral' },
        });

        // Expense where vendor equals title + non-finite amount fallback
        const expenseMatch = buildGlobalSearchResults(corpus, 'linear');
        expect(expenseMatch.flatItems[0]).toMatchObject({
            kind: 'expense',
            entityId: 'exp-same',
            title: 'Linear',
        });

        // Empty corpus edge case
        const minimal = buildGlobalSearchResults({}, '');
        expect(minimal.groups.map((group) => group.id)).toEqual(['actions', 'pages']);
    });
});
