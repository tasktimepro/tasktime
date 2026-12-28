import { describe, expect, it } from 'vitest';
import {
    formatDisplayDateRange,
    getDateRangeLabel,
    getDefaultCustomRange,
    getDefaultReportPeriod,
    REPORT_PERIOD_OPTIONS,
    resolvePreviousReportDateRange,
    resolveReportDateRange,
    resolveReportTrendMonths,
} from './reportDateUtils';

describe('reportDateUtils', () => {
    it.each([
        ['this-month', '2026-05-01', '2026-05-31'],
        ['last-month', '2026-04-01', '2026-04-30'],
        ['this-quarter', '2026-04-01', '2026-06-30'],
        ['last-quarter', '2026-01-01', '2026-03-31'],
        ['last-6-months', '2025-12-01', '2026-05-31'],
        ['last-12-months', '2025-06-01', '2026-05-31'],
        ['this-year', '2026-01-01', '2026-12-31'],
        ['last-year', '2025-01-01', '2025-12-31'],
    ])('resolves %s from the reference date', (period, startDate, endDate) => {
        expect(resolveReportDateRange({
            period,
            referenceDate: new Date('2026-05-20T10:00:00Z'),
        })).toMatchObject({
            startDate,
            endDate,
        });
    });

    it('includes multi-month presets in REPORT_PERIOD_OPTIONS', () => {
        expect(REPORT_PERIOD_OPTIONS.map((option) => option.value)).toEqual([
            'this-month',
            'last-month',
            'this-quarter',
            'last-quarter',
            'last-6-months',
            'last-12-months',
            'this-year',
            'last-year',
            'custom',
        ]);
    });

    it('defaults reports to last month', () => {
        expect(getDefaultReportPeriod()).toBe('last-month');
    });

    it('builds a month-based default custom range from the reference date', () => {
        expect(getDefaultCustomRange(new Date('2026-05-20T10:00:00Z'))).toEqual({
            customStart: '2026-05-01',
            customEnd: '2026-05-31',
        });
    });

    it('resolves a custom range and normalizes reversed dates', () => {
        expect(resolveReportDateRange({
            period: 'custom',
            customStart: '2026-05-20',
            customEnd: '2026-05-01',
            referenceDate: new Date('2026-05-20T10:00:00Z'),
        })).toMatchObject({
            startDate: '2026-05-01',
            endDate: '2026-05-20',
            startTimestamp: new Date(2026, 4, 1, 0, 0, 0, 0).getTime(),
            endTimestamp: new Date(2026, 4, 20, 23, 59, 59, 999).getTime(),
        });
    });

    it('falls back to the reference month when custom dates are missing or invalid', () => {
        expect(resolveReportDateRange({
            period: 'custom',
            customStart: 'not-a-date',
            customEnd: null,
            referenceDate: new Date('2026-05-20T10:00:00Z'),
        })).toMatchObject({
            startDate: '2026-05-01',
            endDate: '2026-05-31',
        });
    });

    it.each([
        ['this-month', { startDate: '2026-05-01', endDate: '2026-05-31' }, '2026-04-01', '2026-04-30', 'vs prior month'],
        ['last-month', { startDate: '2026-04-01', endDate: '2026-04-30' }, '2026-03-01', '2026-03-31', 'vs prior month'],
        ['this-quarter', { startDate: '2026-04-01', endDate: '2026-06-30' }, '2026-01-01', '2026-03-31', 'vs prior quarter'],
        ['last-quarter', { startDate: '2026-01-01', endDate: '2026-03-31' }, '2025-10-01', '2025-12-31', 'vs prior quarter'],
        ['last-6-months', { startDate: '2025-12-01', endDate: '2026-05-31' }, '2025-06-01', '2025-11-30', 'vs prior 6 months'],
        ['last-12-months', { startDate: '2025-06-01', endDate: '2026-05-31' }, '2024-06-01', '2025-05-31', 'vs prior 12 months'],
        ['this-year', { startDate: '2026-01-01', endDate: '2026-12-31' }, '2025-01-01', '2025-12-31', 'vs prior year'],
        ['last-year', { startDate: '2025-01-01', endDate: '2025-12-31' }, '2024-01-01', '2024-12-31', 'vs prior year'],
        ['custom', { startDate: '2026-05-10', endDate: '2026-05-19' }, '2026-04-30', '2026-05-09', 'vs prior period'],
    ])('resolves previous comparison period for %s', (period, range, expectedStart, expectedEnd, expectedLabel) => {
        expect(resolvePreviousReportDateRange({
            period: period as never,
            range,
        })).toMatchObject({
            startDate: expectedStart,
            endDate: expectedEnd,
            label: expectedLabel,
        });
    });

    it('returns null for invalid comparison ranges', () => {
        expect(resolvePreviousReportDateRange({
            period: 'custom',
            range: { startDate: '2026-05-20', endDate: '2026-05-01' },
        })).toBeNull();
        expect(resolvePreviousReportDateRange({
            period: 'custom',
            range: { startDate: '', endDate: '' },
        })).toBeNull();
    });

    it('expands single-month ranges into trailing 6- or 12-month trend windows', () => {
        const sixMonths = resolveReportTrendMonths({
            range: { startDate: '2026-04-01', endDate: '2026-04-30' },
            preferredWindowMonths: 6,
        });

        expect(sixMonths.isTrailingWindow).toBe(true);
        expect(sixMonths.months).toHaveLength(6);
        expect(sixMonths.startDate).toBe('2025-11-01');
        expect(sixMonths.endDate).toBe('2026-04-30');
        expect(sixMonths.subtitle).toBe('6 months to Apr 2026');

        const twelveMonths = resolveReportTrendMonths({
            range: { startDate: '2026-04-01', endDate: '2026-04-30' },
            preferredWindowMonths: 12,
        });

        expect(twelveMonths.months).toHaveLength(12);
        expect(twelveMonths.startDate).toBe('2025-05-01');
        expect(twelveMonths.endDate).toBe('2026-04-30');
        expect(twelveMonths.subtitle).toBe('12 months to Apr 2026');
    });

    it('spans selected multi-month ranges and caps extreme custom spans at 24 months', () => {
        const quarter = resolveReportTrendMonths({
            range: { startDate: '2026-01-01', endDate: '2026-03-31' },
        });

        expect(quarter.isTrailingWindow).toBe(false);
        expect(quarter.months.map((m) => m.key)).toEqual(['2026-01', '2026-02', '2026-03']);
        expect(quarter.subtitle).toBe('Jan 2026 – Mar 2026');

        const longSpan = resolveReportTrendMonths({
            range: { startDate: '2022-01-01', endDate: '2026-04-30' },
        });

        expect(longSpan.months).toHaveLength(24);
        expect(longSpan.months[0].key).toBe('2024-05');
        expect(longSpan.months[23].key).toBe('2026-04');
    });

    it('builds an ISO-like label from the resolved range', () => {
        expect(getDateRangeLabel({
            startDate: '2026-04-01',
            endDate: '2026-04-30',
        })).toBe('2026-04-01 to 2026-04-30');
    });

    it('returns an empty label when the range is incomplete', () => {
        expect(getDateRangeLabel({
            startDate: '2026-04-01',
            endDate: '',
        })).toBe('');
    });

    it('formats human-readable display date ranges for same-year, cross-year, and fallback inputs', () => {
        expect(formatDisplayDateRange({
            startDate: '2026-04-01',
            endDate: '2026-04-30',
        })).toBe('1 Apr – 30 Apr 2026');

        expect(formatDisplayDateRange({
            startDate: '2025-11-01',
            endDate: '2026-04-30',
        })).toBe('1 Nov 2025 – 30 Apr 2026');

        expect(formatDisplayDateRange({
            startDate: 'invalid',
            endDate: '2026-04-30',
        })).toBe('invalid to 2026-04-30');
    });
});
