import { describe, it, expect } from 'vitest';
import { buildEntityProfitabilitySnapshot } from './entityProfitability';

const HOUR_MS = 60 * 60 * 1000;

describe('entityProfitability', () => {
    const referenceDate = new Date(2026, 11, 20, 12, 0, 0);

    it('computes project profitability, effective rate, utilization, monthly series, and task breakdown', () => {
        const project = {
            id: 'proj-1',
            title: 'Lumina Web',
            preferredClientId: 'client-1',
            hourlyRate: 120,
            flatRate: false,
            color: '#2563eb',
        };
        const client = { id: 'client-1', title: 'Lumina', defaultCurrency: 'EUR' };
        const tasks = [
            { id: 'task-1', projectId: 'proj-1', title: 'Build charts', billable: true },
            { id: 'task-sub', projectId: 'proj-1', parentTaskId: 'task-1', title: 'Chart tooltips', billable: true },
            { id: 'task-2', projectId: 'proj-1', title: 'Internal planning', billable: false },
        ];
        const novStart = new Date(2026, 10, 10, 9, 0, 0).getTime();
        const decStart = new Date(2026, 11, 5, 9, 0, 0).getTime();
        const timeEntries = [
            { id: 'te-1', taskId: 'task-1', start: novStart, end: novStart + 6 * HOUR_MS },
            { id: 'te-2', taskId: 'task-sub', start: decStart, end: decStart + 2 * HOUR_MS },
            { id: 'te-3', taskId: 'task-2', start: decStart + 3 * HOUR_MS, end: decStart + 5 * HOUR_MS },
            // Adjustment entries must be ignored from tracked hours
            { id: 'te-adj', taskId: 'task-1', entryType: 'invoice-adjustment', start: decStart, end: decStart + 4 * HOUR_MS },
        ];
        const invoices = [
            {
                id: 'inv-1',
                projectId: 'proj-1',
                clientId: 'client-1',
                status: 'paid',
                date: '2026-11-12',
                paidAt: new Date(2026, 10, 22, 12, 0, 0).getTime(),
                total: 1000,
                currency: 'EUR',
            },
            {
                id: 'inv-2',
                projectId: 'proj-1',
                clientId: 'client-1',
                status: 'sent',
                date: '2026-11-01',
                dueDate: '2026-11-15',
                total: 400,
                currency: 'EUR',
            },
        ];
        const expenses = [
            { id: 'exp-1', projectId: 'proj-1', date: '2026-11-15', amount: 150, currency: 'EUR', billable: false },
            { id: 'exp-2', projectId: 'proj-1', date: '2026-12-06', amount: 50, currency: 'EUR', billable: true },
        ];

        const snapshot = buildEntityProfitabilitySnapshot({
            scope: 'project',
            currency: 'EUR',
            project,
            client,
            projects: [project],
            clients: [client],
            tasks,
            timeEntries,
            invoices,
            expenses,
            unbilledWorkAmount: 240,
            monthsCount: 6,
            referenceDate,
        });

        expect(snapshot.paidRevenue).toBe(1000);
        expect(snapshot.pendingRevenue).toBe(400);
        expect(snapshot.overdueCount).toBe(1);
        expect(snapshot.unbilledWorkAmount).toBe(240);
        expect(snapshot.totalExpenses).toBe(200);
        expect(snapshot.billableExpensesTotal).toBe(50);
        expect(snapshot.nonBillableExpensesTotal).toBe(150);
        expect(snapshot.netProfit).toBe(800);
        expect(snapshot.profitMarginPct).toBe(80);
        expect(snapshot.totalHours).toBe(10);
        expect(snapshot.billableHours).toBe(8);
        expect(snapshot.nonBillableHours).toBe(2);
        expect(snapshot.utilizationPct).toBe(80);
        expect(snapshot.effectiveHourlyRate).toBe(100);
        expect(snapshot.configuredHourlyRate).toBe(120);
        expect(snapshot.averageDaysToPay).toBe(10);
        expect(snapshot.hasUnconvertedCurrencies).toBe(false);

        // Monthly series has 6 trailing months (Jul..Dec 2026)
        expect(snapshot.monthlySeries).toHaveLength(6);
        const novBucket = snapshot.monthlySeries.find((m) => m.monthKey === '2026-11');
        const decBucket = snapshot.monthlySeries.find((m) => m.monthKey === '2026-12');
        expect(novBucket).toMatchObject({ revenue: 1000, expenses: 150, net: 850, billableHours: 6, nonBillableHours: 0 });
        expect(decBucket).toMatchObject({ revenue: 0, expenses: 50, net: -50, billableHours: 2, nonBillableHours: 2 });

        // Task breakdown merges subtask into parent task and ranks by hours
        expect(snapshot.breakdownRows).toHaveLength(2);
        expect(snapshot.breakdownRows[0]).toMatchObject({
            id: 'task-1',
            label: 'Build charts',
            hours: 8,
            sharePct: 80,
        });
        expect(snapshot.breakdownRows[1]).toMatchObject({
            id: 'task-2',
            label: 'Internal planning',
            hours: 2,
            sharePct: 20,
        });
    });

    it('computes client profitability across multiple projects including multi-project invoices and FX safety guards', () => {
        const client = { id: 'client-1', title: 'Nordic Grid', defaultCurrency: 'EUR' };
        const projects = [
            { id: 'proj-a', title: 'Portal', preferredClientId: 'client-1', color: '#10b981' },
            { id: 'proj-b', title: 'API', preferredClientId: 'client-1', color: '#8b5cf6' },
        ];
        const tasks = [
            { id: 't-a', projectId: 'proj-a', title: 'UI', billable: true },
            { id: 't-b', projectId: 'proj-b', title: 'Endpoints', billable: true },
        ];
        const start = new Date(2026, 11, 4, 10, 0, 0).getTime();
        const timeEntries = [
            { id: 'te-a', taskId: 't-a', start, end: start + 10 * HOUR_MS },
            { id: 'te-b', taskId: 't-b', start, end: start + 5 * HOUR_MS },
        ];
        const invoices = [
            {
                id: 'inv-multi',
                clientId: 'client-1',
                projectIds: ['proj-a', 'proj-b'],
                projectBreakdowns: [
                    { projectId: 'proj-a', projectTitle: 'Portal', subtotal: 1200 },
                    { projectId: 'proj-b', projectTitle: 'API', subtotal: 600 },
                ],
                status: 'paid',
                date: '2026-12-01',
                paidAt: new Date(2026, 11, 15, 12, 0, 0).getTime(),
                subtotal: 1800,
                total: 1800,
                currency: 'EUR',
            },
        ];
        const expenses = [
            { id: 'exp-usd', projectId: 'proj-b', clientId: 'client-1', date: '2026-12-05', amount: 100, currency: 'USD', billable: false },
        ];

        // Without FX rates, unconverted USD expense flags safety guard and sets netProfit to null
        const guarded = buildEntityProfitabilitySnapshot({
            scope: 'client',
            currency: 'EUR',
            client,
            projects,
            clients: [client],
            tasks,
            timeEntries,
            invoices,
            expenses,
            monthsCount: 12,
            referenceDate,
        });

        expect(guarded.hasUnconvertedCurrencies).toBe(true);
        expect(guarded.netProfit).toBeNull();
        expect(guarded.profitMarginPct).toBeNull();
        expect(guarded.effectiveHourlyRate).toBeNull();
        expect(guarded.expenseTotalsByCurrency).toEqual({ USD: 100 });
        expect(guarded.monthlySeries).toHaveLength(12);

        // With FX rates, USD converts cleanly and per-project net profits resolve accurately
        const converted = buildEntityProfitabilitySnapshot({
            scope: 'client',
            currency: 'EUR',
            client,
            projects,
            clients: [client],
            tasks,
            timeEntries,
            invoices,
            expenses,
            exchangeRates: { USD: 1, EUR: 0.9 },
            monthsCount: 6,
            referenceDate,
        });

        expect(converted.hasUnconvertedCurrencies).toBe(false);
        expect(converted.paidRevenue).toBe(1800);
        expect(converted.totalExpenses).toBe(90);
        expect(converted.netProfit).toBe(1710);
        expect(converted.breakdownRows.map((row) => row.id)).toEqual(['proj-a', 'proj-b']);
        expect(converted.breakdownRows[0]).toMatchObject({ revenue: 1200, expenses: 0, netProfit: 1200, hours: 10 });
        expect(converted.breakdownRows[1]).toMatchObject({ revenue: 600, expenses: 90, netProfit: 510, hours: 5 });
    });

    it('uses payment currency snapshots, supports hours-only client breakdown, and handles empty/edge records safely', () => {
        const client = { id: 'client-2', title: 'Snapshot Co', defaultCurrency: 'EUR' };
        const project = { id: 'proj-s', title: 'Advisory', preferredClientId: 'client-2', archived: true };
        const start = new Date(2026, 11, 2, 10, 0, 0).getTime();

        const snapshot = buildEntityProfitabilitySnapshot({
            scope: 'project',
            currency: 'EUR',
            project,
            client,
            projects: [project],
            clients: [client],
            tasks: [{ id: 't1', projectId: 'proj-s', title: 'Audit', billable: true }],
            timeEntries: [{ id: 'te1', taskId: 't1', start, end: start + 2 * HOUR_MS }],
            invoices: [
                {
                    id: 'inv-snap',
                    projectId: 'proj-s',
                    clientId: 'client-2',
                    status: 'paid',
                    date: '2026-12-01',
                    paidAt: start,
                    total: 1000,
                    currency: 'USD',
                    paymentCurrencySnapshot: {
                        capturedAt: start,
                        sourceCurrency: 'USD',
                        sourceAmount: 1000,
                        preferredCurrencyAtPayment: 'EUR',
                        preferredCurrencyAmount: 920,
                    },
                },
            ],
            expenses: [
                {
                    id: 'exp-snap',
                    projectId: 'proj-s',
                    date: '2026-12-02',
                    amount: 100,
                    currency: 'USD',
                    billable: false,
                    paymentCurrencySnapshot: {
                        preferredCurrencyAtPayment: 'EUR',
                        preferredCurrencyAmount: 92,
                    },
                },
            ],
            referenceDate,
        });

        expect(snapshot.hasUnconvertedCurrencies).toBe(false);
        expect(snapshot.paidRevenue).toBe(920);
        expect(snapshot.totalExpenses).toBe(92);
        expect(snapshot.netProfit).toBe(828);

        // Client hours-only breakdown (when revenue is 0) + unconverted client invoice branch
        const hoursOnlyClient = buildEntityProfitabilitySnapshot({
            scope: 'client',
            currency: 'EUR',
            client,
            projects: [project],
            clients: [client],
            tasks: [{ id: 't1', projectId: 'proj-s', title: 'Audit', billable: false }],
            timeEntries: [{ id: 'te1', taskId: 't1', start, end: start + 3 * HOUR_MS }],
            invoices: [
                { id: 'inv-usd-open', projectId: 'proj-s', clientId: 'client-2', status: 'sent', date: '2026-12-05', total: 500, currency: 'USD' },
            ],
            expenses: [],
            referenceDate,
        });

        expect(hoursOnlyClient.hasUnconvertedCurrencies).toBe(true);
        expect(hoursOnlyClient.breakdownRows[0]).toMatchObject({
            id: 'proj-s',
            hours: 3,
            sharePct: 100,
            subtitle: 'Archived',
            netProfit: null,
        });
    });
});
