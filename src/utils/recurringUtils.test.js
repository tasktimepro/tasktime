import { describe, it, expect } from 'vitest';
import { endOfMonth } from 'date-fns';
import { getOrdinalSuffix, formatRecurringLabel, isRecurringTaskDueOnDate, findPreviousRecurringDueDate, findNextRecurringDueDate } from './recurringUtils';

describe('recurringUtils', () => {

    describe('getOrdinalSuffix', () => {

        it('handles typical suffixes', () => {

            expect(getOrdinalSuffix(1)).toBe('st');
            expect(getOrdinalSuffix(2)).toBe('nd');
            expect(getOrdinalSuffix(3)).toBe('rd');
            expect(getOrdinalSuffix(4)).toBe('th');
        });

        it('handles teen exceptions', () => {

            expect(getOrdinalSuffix(11)).toBe('th');
            expect(getOrdinalSuffix(12)).toBe('th');
            expect(getOrdinalSuffix(13)).toBe('th');
        });
    });

    describe('formatRecurringLabel', () => {

        it('returns empty string for missing config', () => {

            expect(formatRecurringLabel(null)).toBe('');
            expect(formatRecurringLabel(undefined)).toBe('');
        });

        it('formats weekly configs', () => {

            expect(formatRecurringLabel({ type: 'weekly', weeklyDays: [0, 1, 2, 3, 4, 5, 6] })).toBe('Every day');
            expect(formatRecurringLabel({ type: 'weekly', weeklyDays: [] })).toBe('Every week');
            expect(formatRecurringLabel({ type: 'weekly', weeklyDays: [1, 3, 5] })).toBe('Every Mo, We, Fr');
            expect(formatRecurringLabel({ type: 'weekly', weeklyDays: [1, 2, 3, 4, 5] })).toBe('Mo, Tu, We, Th, Fr');
        });

        it('formats monthly configs', () => {

            expect(formatRecurringLabel({ type: 'monthly', monthlyType: 'first' })).toBe('Monthly (1st)');
            expect(formatRecurringLabel({ type: 'monthly', monthlyType: 'last' })).toBe('Monthly (last)');
            expect(formatRecurringLabel({ type: 'monthly', monthlyType: 'specific', monthlyDay: 22 })).toBe('Monthly (22nd)');
        });

        it('formats yearly configs', () => {

            expect(formatRecurringLabel({ type: 'yearly', yearlyDate: '2025-02-10' })).toBe('Yearly (Feb 10)');
            expect(formatRecurringLabel({ type: 'yearly', yearlyDate: 'invalid' })).toBe('Yearly');
        });

        it('returns empty string for unknown type', () => {

            expect(formatRecurringLabel({ type: 'unknown' })).toBe('');
        });
    });

    describe('isRecurringTaskDueOnDate', () => {

        it('returns false for missing config', () => {

            expect(isRecurringTaskDueOnDate(new Date(), null)).toBe(false);
            expect(isRecurringTaskDueOnDate(new Date(), undefined)).toBe(false);
        });

        it('checks weekly schedules', () => {

            const monday = new Date(2025, 0, 6);
            expect(isRecurringTaskDueOnDate(monday, { type: 'weekly', weeklyDays: [1, 3] })).toBe(true);
            expect(isRecurringTaskDueOnDate(monday, { type: 'weekly', weeklyDays: [2, 4] })).toBe(false);
        });

        it('checks monthly schedules', () => {

            const firstDay = new Date(2025, 1, 1);
            const lastDay = endOfMonth(firstDay);

            expect(isRecurringTaskDueOnDate(firstDay, { type: 'monthly', monthlyType: 'first' })).toBe(true);
            expect(isRecurringTaskDueOnDate(firstDay, { type: 'monthly', monthlyType: 'last' })).toBe(false);
            expect(isRecurringTaskDueOnDate(lastDay, { type: 'monthly', monthlyType: 'last' })).toBe(true);
            expect(isRecurringTaskDueOnDate(new Date(2025, 1, 14), { type: 'monthly', monthlyType: 'specific', monthlyDay: 14 })).toBe(true);
            expect(isRecurringTaskDueOnDate(new Date(2025, 1, 14), { type: 'monthly', monthlyType: 'specific', monthlyDay: 15 })).toBe(false);
        });

        it('returns false for unknown type', () => {

            expect(isRecurringTaskDueOnDate(new Date(2025, 0, 6), { type: 'unknown' })).toBe(false);
        });

        it('checks yearly schedules', () => {

            const date = new Date(2025, 1, 10);
            expect(isRecurringTaskDueOnDate(date, { type: 'yearly', yearlyDate: '2025-02-10' })).toBe(true);
            expect(isRecurringTaskDueOnDate(date, { type: 'yearly', yearlyDate: 'invalid' })).toBe(false);
        });
    });

    describe('previous/next recurring dates', () => {

        it('finds previous and next weekly dates', () => {
            const baseDate = new Date('2025-01-08T00:00:00Z');
            const config = { type: 'weekly', weeklyDays: [1] };

            const previous = findPreviousRecurringDueDate(baseDate, config, 10);
            const next = findNextRecurringDueDate(baseDate, config, 10);

            expect(previous).toBeTruthy();
            expect(next).toBeTruthy();
        });

        it('returns null without config', () => {
            expect(findPreviousRecurringDueDate(new Date(), null)).toBeNull();
            expect(findNextRecurringDueDate(new Date(), undefined)).toBeNull();
        });
    });
});


describe('paused recurrence scheduling', () => {
    it.each([
        { type: 'weekly', weeklyDays: [1] },
        { type: 'monthly', monthlyType: 'specific', monthlyDay: 7 },
        { type: 'yearly', yearlyDate: '2026-09-07' },
    ])('suppresses due, previous, and next dates while paused for $type', schedule => {
        const date = new Date(2026, 8, 7);
        const config = { ...schedule, paused: true };
        expect(isRecurringTaskDueOnDate(date, config)).toBe(false);
        expect(findPreviousRecurringDueDate(date, config)).toBeNull();
        expect(findNextRecurringDueDate(date, config)).toBeNull();
    });

    it('resumes on the current schedule without reviving missed occurrences', () => {
        const config = { type: 'weekly', weeklyDays: [1], paused: false, resumeFrom: '2026-09-08' };
        expect(isRecurringTaskDueOnDate(new Date(2026, 8, 7), config)).toBe(false);
        expect(findPreviousRecurringDueDate(new Date(2026, 8, 8), config)).toBeNull();
        expect(findNextRecurringDueDate(new Date(2026, 8, 8), config)).toEqual(new Date(2026, 8, 14));
        expect(isRecurringTaskDueOnDate(new Date(2026, 8, 14), config)).toBe(true);
        expect(findPreviousRecurringDueDate(new Date(2026, 8, 15), config)).toEqual(new Date(2026, 8, 14));
    });

    it('clamps monthly specific days 29-31 to end of short months and Feb 29 yearly schedules to Feb 28 in non-leap years', () => {
        const monthly31 = { type: 'monthly', monthlyType: 'specific', monthlyDay: 31 };
        expect(isRecurringTaskDueOnDate(new Date(2025, 1, 28), monthly31)).toBe(true);
        expect(isRecurringTaskDueOnDate(new Date(2024, 1, 28), monthly31)).toBe(false);
        expect(isRecurringTaskDueOnDate(new Date(2024, 1, 29), monthly31)).toBe(true);
        expect(isRecurringTaskDueOnDate(new Date(2025, 3, 30), monthly31)).toBe(true);

        const leapYearly = { type: 'yearly', yearlyDate: '2024-02-29' };
        expect(isRecurringTaskDueOnDate(new Date(2025, 1, 28), leapYearly)).toBe(true);
        expect(isRecurringTaskDueOnDate(new Date(2028, 1, 28), leapYearly)).toBe(false);
        expect(isRecurringTaskDueOnDate(new Date(2028, 1, 29), leapYearly)).toBe(true);
        expect(findPreviousRecurringDueDate(new Date(2025, 2, 1), leapYearly)).toEqual(new Date(2025, 1, 28));
    });
});
