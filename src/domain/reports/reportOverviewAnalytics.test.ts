import { describe, expect, it } from 'vitest';
import { resolveReportTrendMonths } from '@/utils/reportDateUtils';
import {
    buildAgingDistribution,
    buildComparisonDelta,
    buildDurationDelta,
    buildMonthlyCashflowSeries,
    buildMonthlyHoursSeries,
    buildRankedShareItems,
    buildVatVisualComparison,
    pluralize,
    resolveSingleChartCurrency,
} from './reportOverviewAnalytics';

const identityConvert = (amounts: Record<string, number>) => ({
    amounts,
    hadConversionError: false,
});

const usdHalfConvert = (amounts: Record<string, number>) => ({
    amounts: {
        EUR: (amounts.EUR || 0) + ((amounts.USD || 0) * 0.5),
    },
    hadConversionError: false,
});

const failingConvert = (amounts: Record<string, number>) => ({
    amounts,
    hadConversionError: true,
});

describe('reportOverviewAnalytics', () => {
    it('pluralizes singular and plural counts cleanly', () => {
        expect(pluralize(1, 'invoice')).toBe('1 invoice');
        expect(pluralize(0, 'invoice')).toBe('0 invoices');
        expect(pluralize(3, 'invoice')).toBe('3 invoices');
        expect(pluralize(1, 'entry', 'entries')).toBe('1 entry');
        expect(pluralize(2, 'entry', 'entries')).toBe('2 entries');
    });

    it('enforces multi-currency safety for charts', () => {
        expect(resolveSingleChartCurrency({
            amountsByCurrencyList: [{ EUR: 100 }, { USD: 200 }],
            convertToCurrency: identityConvert,
            currencyDisplayMode: 'source',
            preferredCurrency: 'EUR',
        })).toEqual({
            canChart: false,
            currency: null,
            reason: 'multiple-currencies',
        });

        expect(resolveSingleChartCurrency({
            amountsByCurrencyList: [{ USD: 200 }, { USD: 50 }],
            convertToCurrency: identityConvert,
            currencyDisplayMode: 'source',
            preferredCurrency: 'EUR',
        })).toEqual({
            canChart: true,
            currency: 'USD',
            reason: null,
        });

        expect(resolveSingleChartCurrency({
            amountsByCurrencyList: [{ EUR: 100 }, { USD: 200 }],
            convertToCurrency: usdHalfConvert,
            currencyDisplayMode: 'preferred',
            preferredCurrency: 'EUR',
        })).toEqual({
            canChart: true,
            currency: 'EUR',
            reason: null,
        });

        expect(resolveSingleChartCurrency({
            amountsByCurrencyList: [{ USD: 200 }],
            convertToCurrency: failingConvert,
            currencyDisplayMode: 'preferred',
            preferredCurrency: 'EUR',
        })).toEqual({
            canChart: false,
            currency: null,
            reason: 'conversion-unavailable',
        });
    });

    it('computes monetary and duration period-over-period deltas', () => {
        expect(buildComparisonDelta({
            currentByCurrency: { EUR: 120 },
            previousByCurrency: { EUR: 100 },
            convertToCurrency: identityConvert,
            currencyDisplayMode: 'preferred',
            preferredCurrency: 'EUR',
            comparisonLabel: 'vs prior month',
        })).toEqual({
            direction: 'up',
            label: '+20%',
            comparisonLabel: 'vs prior month',
        });

        expect(buildComparisonDelta({
            currentByCurrency: { EUR: 80 },
            previousByCurrency: { EUR: 100 },
            convertToCurrency: identityConvert,
            currencyDisplayMode: 'preferred',
            preferredCurrency: 'EUR',
            comparisonLabel: 'vs prior month',
        })).toEqual({
            direction: 'down',
            label: '−20%',
            comparisonLabel: 'vs prior month',
        });

        expect(buildComparisonDelta({
            currentByCurrency: { EUR: 100 },
            previousByCurrency: { EUR: 100 },
            convertToCurrency: identityConvert,
            currencyDisplayMode: 'preferred',
            preferredCurrency: 'EUR',
            comparisonLabel: 'vs prior month',
        })).toEqual({
            direction: 'flat',
            label: 'No change',
            comparisonLabel: 'vs prior month',
        });

        expect(buildComparisonDelta({
            currentByCurrency: { EUR: 100 },
            previousByCurrency: {},
            convertToCurrency: identityConvert,
            currencyDisplayMode: 'preferred',
            preferredCurrency: 'EUR',
            comparisonLabel: 'vs prior month',
        })).toEqual({
            direction: 'new',
            label: 'New',
            comparisonLabel: 'vs prior month',
        });

        expect(buildComparisonDelta({
            currentByCurrency: { EUR: 100 },
            previousByCurrency: { USD: 100 },
            convertToCurrency: identityConvert,
            currencyDisplayMode: 'source',
            preferredCurrency: 'EUR',
            comparisonLabel: 'vs prior month',
        })).toEqual({
            direction: 'unavailable',
            label: 'N/A',
            comparisonLabel: 'vs prior month',
        });

        expect(buildDurationDelta({
            currentMs: 3_600_000,
            previousMs: 7_200_000,
            comparisonLabel: 'vs prior month',
        })).toEqual({
            direction: 'down',
            label: '−50%',
            comparisonLabel: 'vs prior month',
        });
    });

    it('builds monthly cashflow and profit series while excluding canceled invoices and respecting snapshots', () => {
        const trend = resolveReportTrendMonths({
            range: { startDate: '2026-04-01', endDate: '2026-04-30' },
            preferredWindowMonths: 6,
        });

        const series = buildMonthlyCashflowSeries({
            months: trend.months,
            invoices: [
                {
                    id: 'inv-mar',
                    date: '2026-03-10',
                    status: 'paid',
                    total: 1000,
                    currency: 'EUR',
                    paidAt: new Date('2026-03-15T12:00:00Z').getTime(),
                },
                {
                    id: 'inv-apr-usd',
                    date: '2026-04-05',
                    status: 'paid',
                    total: 200,
                    currency: 'USD',
                    paidAt: new Date('2026-04-20T12:00:00Z').getTime(),
                    paymentCurrencySnapshot: {
                        capturedAt: new Date('2026-04-20T12:00:00Z').getTime(),
                        sourceCurrency: 'USD',
                        sourceAmount: 200,
                        preferredCurrencyAtPayment: 'EUR',
                        preferredCurrencyAmount: 180,
                    },
                },
                {
                    id: 'inv-canceled',
                    date: '2026-04-12',
                    status: 'canceled',
                    total: 5000,
                    currency: 'EUR',
                },
            ],
            expenses: [
                {
                    id: 'exp-mar',
                    date: '2026-03-12',
                    paidOn: '2026-03-14',
                    amount: 250,
                    currency: 'EUR',
                    paymentStatus: 'paid',
                },
                {
                    id: 'exp-apr',
                    date: '2026-04-10',
                    paidOn: '2026-04-12',
                    amount: 80,
                    currency: 'EUR',
                    paymentStatus: 'paid',
                },
            ],
            expenseDateBasis: 'expense-date',
            convertToCurrency: usdHalfConvert,
            currencyDisplayMode: 'preferred',
            preferredCurrency: 'EUR',
        });

        expect(series.currencyResolution).toEqual({
            canChart: true,
            currency: 'EUR',
            reason: null,
        });

        const mar = series.months.find((m) => m.key === '2026-03')!;
        const apr = series.months.find((m) => m.key === '2026-04')!;

        expect(mar).toMatchObject({
            receivedValue: 1000,
            issuedValue: 1000,
            expensesValue: 250,
            profitPaidValue: 750,
        });
        expect(apr).toMatchObject({
            receivedValue: 180,
            issuedValue: 180,
            expensesValue: 80,
            profitPaidValue: 100,
        });
        expect(series.receivedSparkline).toEqual([0, 0, 0, 0, 1000, 180]);
        expect(series.expensesSparkline).toEqual([0, 0, 0, 0, 250, 80]);
    });

    it('builds monthly stacked billable and non-billable hours series', () => {
        const trend = resolveReportTrendMonths({
            range: { startDate: '2026-03-01', endDate: '2026-04-30' },
        });
        const billableProject = { id: 'p1', preferredClientId: 'c1', isPersonal: false };
        const internalProject = { id: 'p2', preferredClientId: null, isPersonal: true };
        const client = { id: 'c1', title: 'Acme' };

        const hours = buildMonthlyHoursSeries({
            months: trend.months,
            timeEntries: [
                {
                    start: new Date('2026-03-10T09:00:00Z').getTime(),
                    end: new Date('2026-03-10T11:00:00Z').getTime(),
                    task: { id: 't1', projectId: 'p1', billable: true },
                    project: billableProject,
                    client,
                },
                {
                    start: new Date('2026-03-11T09:00:00Z').getTime(),
                    end: new Date('2026-03-11T10:00:00Z').getTime(),
                    task: { id: 't2', projectId: 'p2', billable: true },
                    project: internalProject,
                    client: null,
                },
                {
                    start: new Date('2026-04-02T09:00:00Z').getTime(),
                    end: new Date('2026-04-02T10:00:00Z').getTime(),
                    source: 'invoice-adjustment',
                    task: { id: 't1', projectId: 'p1', billable: true },
                    project: billableProject,
                    client,
                },
            ],
        });

        expect(hours.months[0]).toMatchObject({
            key: '2026-03',
            billableMs: 7_200_000,
            nonBillableMs: 3_600_000,
            totalMs: 10_800_000,
        });
        expect(hours.months[1].totalMs).toBe(0);
        expect(hours.utilizationPercent).toBe(67);
    });

    it('builds ranked horizontal share items and suppresses percentages when unconvertible', () => {
        const ranked = buildRankedShareItems({
            items: [
                { id: 'c1', name: 'Acme', amount: 300, currency: 'EUR' },
                { id: 'c2', name: 'Globex', amount: 100, currency: 'EUR' },
            ],
            getId: (item) => item.id,
            getLabel: (item) => item.name,
            getAmount: (item) => item.amount,
            getCurrency: (item) => item.currency,
            convertToCurrency: identityConvert,
            currencyDisplayMode: 'preferred',
            preferredCurrency: 'EUR',
        });

        expect(ranked).toHaveLength(2);
        expect(ranked[0]).toMatchObject({ label: 'Acme', formattedValue: '€300.00', percentage: 75 });
        expect(ranked[1]).toMatchObject({ label: 'Globex', formattedValue: '€100.00', percentage: 25 });

        const mixedSource = buildRankedShareItems({
            items: [
                { id: 'c1', name: 'Acme', amount: 300, currency: 'EUR' },
                { id: 'c2', name: 'Globex', amount: 100, currency: 'USD' },
            ],
            getId: (item) => item.id,
            getLabel: (item) => item.name,
            getAmount: (item) => item.amount,
            getCurrency: (item) => item.currency,
            convertToCurrency: identityConvert,
            currencyDisplayMode: 'source',
            preferredCurrency: 'EUR',
        });

        expect(mixedSource[0].percentage).toBeNull();
        expect(mixedSource[1].percentage).toBeNull();
    });

    it('builds aging distribution and VAT comparison segments safely', () => {
        const aging = buildAgingDistribution({
            outstandingSummary: [
                { bucketLabel: '1-30 days', currency: 'EUR', total: 200, count: 1 },
                { bucketLabel: 'Not due', currency: 'EUR', total: 600, count: 2 },
            ],
            convertToCurrency: identityConvert,
            currencyDisplayMode: 'preferred',
            preferredCurrency: 'EUR',
        });

        expect(aging.canVisualize).toBe(true);
        expect(aging.segments.map((segment) => [segment.bucketLabel, segment.percentage])).toEqual([
            ['Not due', 75],
            ['1-30 days', 25],
        ]);

        const vat = buildVatVisualComparison({
            outputTaxByCurrency: { EUR: 300 },
            inputTaxByCurrency: { EUR: 150 },
            netVatByCurrency: { EUR: 150 },
            convertToCurrency: identityConvert,
            currencyDisplayMode: 'preferred',
            preferredCurrency: 'EUR',
        });

        expect(vat).toMatchObject({
            canVisualize: true,
            currency: 'EUR',
            outputShare: 100,
            inputShare: 50,
            netAmount: 150,
        });
    });
});
