import { describe, expect, it } from 'vitest';

import { buildBasicCurrentMonthDailyHours, buildBasicReportsOverview } from './basicReportsOverview';

describe('Free current-month Reports overview', () => {
    it('uses the local half-open month, payment snapshot source values, all expenses, and actual time', () => {
        const now = new Date(2026, 7, 15, 12, 0, 0).getTime();
        const augustStart = new Date(2026, 7, 1).getTime();
        const septemberStart = new Date(2026, 8, 1).getTime();
        const overview = buildBasicReportsOverview({
            nowMs: now,
            timeZone: 'Europe/Ljubljana',
            invoices: [{
                id: 'paid',
                status: 'paid',
                date: '2026-08-02',
                paidAt: augustStart,
                total: 120,
                currency: 'USD',
                paymentCurrencySnapshot: {
                    capturedAt: augustStart,
                    sourceCurrency: 'USD',
                    sourceAmount: 120,
                    preferredCurrencyAtPayment: 'EUR',
                    preferredCurrencyAmount: 105,
                },
            }, {
                id: 'boundary', status: 'paid', date: '2026-09-01', paidAt: septemberStart,
                total: 50, currency: 'EUR',
            }] as never,
            expenses: [{
                id: 'expense', date: '2026-08-03', amount: 25, currency: 'eur',
                paymentStatus: 'unpaid', billingStatus: 'unbilled', billable: false,
            }] as never,
            entries: [
                { id: 'entry', taskId: 'missing-is-fine', start: augustStart, end: augustStart + 3_600_000 },
                { id: 'adjustment', taskId: 'missing-is-fine', start: augustStart, end: augustStart + 1_800_000, source: 'invoice-adjustment' },
                { id: 'open', taskId: 'task', start: augustStart, end: Number.NaN },
            ] as never,
        });

        expect(overview).toMatchObject({
            version: 1,
            scope: 'basic-current-month',
            received: [{ currency: 'USD', amount: 120 }],
            expenses: [{ currency: 'EUR', amount: 25 }],
            trackedTimeMs: 3_600_000,
        });
        expect(Date.parse(overview.period.startAt)).toBe(augustStart);
        expect(Date.parse(overview.period.endBefore)).toBe(septemberStart);
    });

    it('buckets current-month active entries into daily points while ignoring adjustments and out-of-month entries', () => {
        const now = new Date(2026, 7, 15, 12, 0, 0).getTime();
        const day3 = new Date(2026, 7, 3, 9, 0, 0).getTime();
        const prevMonth = new Date(2026, 6, 30, 9, 0, 0).getTime();

        const points = buildBasicCurrentMonthDailyHours({
            nowMs: now,
            entries: [
                { id: 'e1', taskId: 't1', start: day3, end: day3 + 5_400_000 },
                { id: 'e2', taskId: 't1', start: day3 + 7_200_000, end: day3 + 9_000_000 },
                { id: 'adj', taskId: 't1', start: day3, end: day3 + 3_600_000, source: 'invoice-adjustment' },
                { id: 'old', taskId: 't1', start: prevMonth, end: prevMonth + 3_600_000 },
            ] as never,
        });

        expect(points).toHaveLength(31);
        expect(points[2]).toEqual({ day: 3, durationMs: 7_200_000 });
        expect(points[0]).toEqual({ day: 1, durationMs: 0 });
    });
});
