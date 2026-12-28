import {
    addMonths,
    differenceInCalendarDays,
    endOfDay,
    endOfMonth,
    endOfQuarter,
    endOfYear,
    format,
    startOfDay,
    startOfMonth,
    startOfQuarter,
    startOfYear,
    subDays,
    subMonths,
    subQuarters,
    subYears,
} from 'date-fns';
import { parseStoredDate, toStorageDate } from './dateUtils';

export const REPORT_PERIOD_OPTIONS = [
    { value: 'this-month', label: 'This Month' },
    { value: 'last-month', label: 'Last Month' },
    { value: 'this-quarter', label: 'This Quarter' },
    { value: 'last-quarter', label: 'Last Quarter' },
    { value: 'last-6-months', label: 'Last 6 Months' },
    { value: 'last-12-months', label: 'Last 12 Months' },
    { value: 'this-year', label: 'This Year' },
    { value: 'last-year', label: 'Last Year' },
    { value: 'custom', label: 'Custom Range' },
] as const;

export type ReportPeriodValue = typeof REPORT_PERIOD_OPTIONS[number]['value'];

export type ReportDateRange = {
    startDate: string;
    endDate: string;
    startTimestamp: number;
    endTimestamp: number;
};

export type ReportTrendMonth = {
    key: string;
    date: string;
    endDate: string;
    label: string;
    fullLabel: string;
};

export type ReportTrendWindow = {
    months: ReportTrendMonth[];
    startDate: string;
    endDate: string;
    startTimestamp: number;
    endTimestamp: number;
    isTrailingWindow: boolean;
    subtitle: string;
};

const MAX_TREND_MONTHS = 24;

const buildRange = (startDate: Date, endDate: Date): ReportDateRange => ({
    startDate: toStorageDate(startDate) || '',
    endDate: toStorageDate(endDate) || '',
    startTimestamp: startOfDay(startDate).getTime(),
    endTimestamp: endOfDay(endDate).getTime(),
});

export const getDefaultReportPeriod = (): ReportPeriodValue => 'last-month';

export const getDefaultCustomRange = (referenceDate = new Date()) => {
    return {
        customStart: toStorageDate(startOfMonth(referenceDate)) || '',
        customEnd: toStorageDate(endOfMonth(referenceDate)) || '',
    };
};

export const resolveReportDateRange = ({
    period,
    customStart,
    customEnd,
    referenceDate = new Date(),
}: {
    period: ReportPeriodValue;
    customStart?: string | null;
    customEnd?: string | null;
    referenceDate?: Date;
}): ReportDateRange => {
    switch (period) {
        case 'this-month':
            return buildRange(startOfMonth(referenceDate), endOfMonth(referenceDate));
        case 'last-month': {
            const lastMonth = subMonths(referenceDate, 1);
            return buildRange(startOfMonth(lastMonth), endOfMonth(lastMonth));
        }
        case 'this-quarter':
            return buildRange(startOfQuarter(referenceDate), endOfQuarter(referenceDate));
        case 'last-quarter': {
            const lastQuarter = subQuarters(referenceDate, 1);
            return buildRange(startOfQuarter(lastQuarter), endOfQuarter(lastQuarter));
        }
        case 'last-6-months': {
            const start = startOfMonth(subMonths(referenceDate, 5));
            return buildRange(start, endOfMonth(referenceDate));
        }
        case 'last-12-months': {
            const start = startOfMonth(subMonths(referenceDate, 11));
            return buildRange(start, endOfMonth(referenceDate));
        }
        case 'this-year':
            return buildRange(startOfYear(referenceDate), endOfYear(referenceDate));
        case 'last-year': {
            const lastYear = subYears(referenceDate, 1);
            return buildRange(startOfYear(lastYear), endOfYear(lastYear));
        }
        case 'custom':
        default: {
            const parsedStart = parseStoredDate(customStart);
            const parsedEnd = parseStoredDate(customEnd);
            const fallback = getDefaultCustomRange(referenceDate);
            const safeStart = parsedStart || parseStoredDate(fallback.customStart) || startOfMonth(referenceDate);
            const safeEnd = parsedEnd || parseStoredDate(fallback.customEnd) || endOfMonth(referenceDate);

            return buildRange(safeStart <= safeEnd ? safeStart : safeEnd, safeStart <= safeEnd ? safeEnd : safeStart);
        }
    }
};

/**
 * Resolve the calendar-aligned comparison period immediately preceding a selected report range.
 */
export const resolvePreviousReportDateRange = ({
    period,
    range,
}: {
    period: ReportPeriodValue;
    range: Pick<ReportDateRange, 'startDate' | 'endDate'>;
}): (ReportDateRange & { label: string }) | null => {
    const start = parseStoredDate(range.startDate);
    const end = parseStoredDate(range.endDate);

    if (!start || !end || start > end) {
        return null;
    }

    switch (period) {
        case 'this-month':
        case 'last-month': {
            const prevStart = startOfMonth(subMonths(start, 1));
            return {
                ...buildRange(prevStart, endOfMonth(prevStart)),
                label: 'vs prior month',
            };
        }
        case 'this-quarter':
        case 'last-quarter': {
            const prevStart = startOfQuarter(subQuarters(start, 1));
            return {
                ...buildRange(prevStart, endOfQuarter(prevStart)),
                label: 'vs prior quarter',
            };
        }
        case 'last-6-months': {
            const prevStart = startOfMonth(subMonths(start, 6));
            const prevEnd = endOfMonth(subMonths(start, 1));
            return {
                ...buildRange(prevStart, prevEnd),
                label: 'vs prior 6 months',
            };
        }
        case 'last-12-months': {
            const prevStart = startOfMonth(subMonths(start, 12));
            const prevEnd = endOfMonth(subMonths(start, 1));
            return {
                ...buildRange(prevStart, prevEnd),
                label: 'vs prior 12 months',
            };
        }
        case 'this-year':
        case 'last-year': {
            const prevStart = startOfYear(subYears(start, 1));
            return {
                ...buildRange(prevStart, endOfYear(prevStart)),
                label: 'vs prior year',
            };
        }
        case 'custom':
        default: {
            const spanDays = differenceInCalendarDays(end, start) + 1;
            const prevEnd = subDays(start, 1);
            const prevStart = subDays(start, spanDays);
            return {
                ...buildRange(prevStart, prevEnd),
                label: 'vs prior period',
            };
        }
    }
};

/**
 * Build the monthly timeline used by overview charts.
 * Single-month selections expand to a trailing 6- or 12-month window ending in that month;
 * multi-month selections span the selected range (capped at 24 months).
 */
export const resolveReportTrendMonths = ({
    range,
    preferredWindowMonths = 6,
    referenceDate = new Date(),
}: {
    range: Pick<ReportDateRange, 'startDate' | 'endDate'>;
    preferredWindowMonths?: 6 | 12;
    referenceDate?: Date;
}): ReportTrendWindow => {
    const parsedStart = parseStoredDate(range.startDate) || startOfMonth(referenceDate);
    const parsedEnd = parseStoredDate(range.endDate) || endOfMonth(referenceDate);
    const normalizedStart = startOfMonth(parsedStart <= parsedEnd ? parsedStart : parsedEnd);
    const normalizedEnd = startOfMonth(parsedStart <= parsedEnd ? parsedEnd : parsedStart);

    const monthCountInRange = ((normalizedEnd.getFullYear() - normalizedStart.getFullYear()) * 12)
        + (normalizedEnd.getMonth() - normalizedStart.getMonth())
        + 1;

    const isTrailingWindow = monthCountInRange <= 1;
    const windowMonths = isTrailingWindow
        ? preferredWindowMonths
        : Math.min(MAX_TREND_MONTHS, monthCountInRange);

    const firstMonth = startOfMonth(subMonths(normalizedEnd, windowMonths - 1));
    const months: ReportTrendMonth[] = [];

    for (let index = 0; index < windowMonths; index += 1) {
        const monthDate = addMonths(firstMonth, index);
        const startDate = toStorageDate(startOfMonth(monthDate)) || '';
        const endDate = toStorageDate(endOfMonth(monthDate)) || '';

        months.push({
            key: startDate.slice(0, 7),
            date: startDate,
            endDate,
            label: format(monthDate, 'MMM'),
            fullLabel: format(monthDate, 'MMMM yyyy'),
        });
    }

    const windowStartDate = months[0]?.date || range.startDate;
    const windowEndDate = months[months.length - 1]?.endDate || range.endDate;
    const startObj = parseStoredDate(windowStartDate) || firstMonth;
    const endObj = parseStoredDate(windowEndDate) || endOfMonth(normalizedEnd);
    const subtitle = isTrailingWindow
        ? `${windowMonths} months to ${format(normalizedEnd, 'MMM yyyy')}`
        : `${format(firstMonth, 'MMM yyyy')} – ${format(normalizedEnd, 'MMM yyyy')}`;

    return {
        months,
        startDate: windowStartDate,
        endDate: windowEndDate,
        startTimestamp: startOfDay(startObj).getTime(),
        endTimestamp: endOfDay(endObj).getTime(),
        isTrailingWindow,
        subtitle,
    };
};

export const getDateRangeLabel = ({ startDate, endDate }: Pick<ReportDateRange, 'startDate' | 'endDate'>) => {
    if (!startDate || !endDate) {
        return '';
    }

    return `${startDate} to ${endDate}`;
};

/**
 * Format a report date range for compact human-readable display in UI badges and subtitles.
 */
export const formatDisplayDateRange = ({ startDate, endDate }: Pick<ReportDateRange, 'startDate' | 'endDate'>) => {
    const start = parseStoredDate(startDate);
    const end = parseStoredDate(endDate);

    if (!start || !end) {
        return getDateRangeLabel({ startDate, endDate });
    }

    if (start.getFullYear() === end.getFullYear()) {
        return `${format(start, 'd MMM')} – ${format(end, 'd MMM yyyy')}`;
    }

    return `${format(start, 'd MMM yyyy')} – ${format(end, 'd MMM yyyy')}`;
};
