/**
 * Recurring task utilities
 */

import { addDays, endOfMonth, format, parseISO, startOfDay } from 'date-fns';
import type { RecurringConfig } from '@/stores/yjs/types';
import { parseStoredDate } from './dateUtils';

const parseYearlyRecurringDate = (yearlyDate: string): Date | null => {
    const localParsed = parseStoredDate(yearlyDate);
    if (localParsed) return localParsed;
    const isoParsed = parseISO(yearlyDate);
    return Number.isNaN(isoParsed.getTime()) ? null : isoParsed;
};

const DAY_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

/**
 * Get ordinal suffix for a day number.
 * @param {number} day
 * @returns {string}
 */
export const getOrdinalSuffix = (day: number): string => {
    const mod10 = day % 10;
    const mod100 = day % 100;

    if (mod10 === 1 && mod100 !== 11) return 'st';
    if (mod10 === 2 && mod100 !== 12) return 'nd';
    if (mod10 === 3 && mod100 !== 13) return 'rd';
    return 'th';
};

/**
 * Format a recurring config into a human readable label.
 * @param {RecurringConfig | null | undefined} config
 * @returns {string}
 */
export const formatRecurringLabel = (config?: RecurringConfig | null): string => {
    if (!config) return '';

    if (config.type === 'weekly') {
        const sortedDays = (config.weeklyDays || [])
            .slice()
            .sort((a, b) => a - b);

        if (sortedDays.length === 7) {
            return 'Every day';
        }

        const days = sortedDays
            .map((day) => DAY_LABELS[day])
            .filter(Boolean);

        if (days.length === 0) {
            return 'Every week';
        }

        if (days.length > 4) {
            return days.join(', ');
        }

        return `Every ${days.join(', ')}`;
    }

    if (config.type === 'monthly') {
        if (config.monthlyType === 'first') return 'Monthly (1st)';
        if (config.monthlyType === 'last') return 'Monthly (last)';

        const day = config.monthlyDay || 1;
        return `Monthly (${day}${getOrdinalSuffix(day)})`;
    }

    if (config.type === 'yearly') {
        if (!config.yearlyDate) return 'Yearly';
        const parsed = parseYearlyRecurringDate(config.yearlyDate);
        if (!parsed) return 'Yearly';
        return `Yearly (${format(parsed, 'MMM d')})`;
    }

    return '';
};

/**
 * Check if a recurring task should appear on the provided date.
 * @param {Date} date
 * @param {RecurringConfig | null | undefined} config
 * @returns {boolean}
 */
export const isRecurringTaskDueOnDate = (
    date: Date,
    config?: RecurringConfig | null
): boolean => {
    if (!config || config.paused) return false;
    if (config.resumeFrom && format(date, 'yyyy-MM-dd') < config.resumeFrom) return false;

    if (config.type === 'weekly') {
        const dayIndex = date.getDay();
        return (config.weeklyDays || []).includes(dayIndex);
    }

    if (config.type === 'monthly') {
        const dayOfMonth = date.getDate();

        if (config.monthlyType === 'first') {
            return dayOfMonth === 1;
        }

        if (config.monthlyType === 'last') {
            const lastDay = endOfMonth(date).getDate();
            return dayOfMonth === lastDay;
        }

        if (config.monthlyType === 'specific') {
            const lastDay = endOfMonth(date).getDate();
            const targetDay = Math.min(config.monthlyDay || 1, lastDay);
            return dayOfMonth === targetDay;
        }
    }

    if (config.type === 'yearly') {
        if (!config.yearlyDate) return false;
        const parsed = parseYearlyRecurringDate(config.yearlyDate);
        if (!parsed) return false;
        if (date.getMonth() !== parsed.getMonth()) return false;
        const lastDay = endOfMonth(date).getDate();
        const targetDay = Math.min(parsed.getDate(), lastDay);
        return date.getDate() === targetDay;
    }

    return false;
};

/**
 * Find the most recent recurring due date before the provided date.
 * @param {Date} date
 * @param {RecurringConfig | null | undefined} config
 * @param {number} maxDays
 * @returns {Date | null}
 */
export const findPreviousRecurringDueDate = (
    date: Date,
    config?: RecurringConfig | null,
    maxDays = 366
): Date | null => {
    if (!config || config.paused) return null;

    const base = startOfDay(date);

    for (let offset = 1; offset <= maxDays; offset += 1) {
        const checkDate = addDays(base, -offset);
        if (isRecurringTaskDueOnDate(checkDate, config)) {
            return checkDate;
        }
    }

    return null;
};

/**
 * Find the next recurring due date after the provided date.
 * @param {Date} date
 * @param {RecurringConfig | null | undefined} config
 * @param {number} maxDays
 * @returns {Date | null}
 */
export const findNextRecurringDueDate = (
    date: Date,
    config?: RecurringConfig | null,
    maxDays = 366
): Date | null => {
    if (!config || config.paused) return null;

    const base = startOfDay(date);

    for (let offset = 1; offset <= maxDays; offset += 1) {
        const checkDate = addDays(base, offset);
        if (isRecurringTaskDueOnDate(checkDate, config)) {
            return checkDate;
        }
    }

    return null;
};
