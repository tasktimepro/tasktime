import { isBillableTask } from '@/domain/time/taskBillability';
import { getInvoicePaidAtTimestamp, isInvoicePaid, isInvoiceRevenueBearing } from '@/utils/invoiceUtils';
import { getExpenseReportAmount, getInvoiceReportAmount } from '@/utils/reportCalculations';
import { formatCurrency } from '@/utils/currencyUtils';
import { toStorageDate } from '@/utils/dateUtils';
import { getActualDurationMs } from '@/utils/timeEntryDurationUtils';
import type { ReportTrendMonth } from '@/utils/reportDateUtils';

export type CurrencyAmountMap = Record<string, number>;

export type CurrencyConversionResult = {
    amounts: CurrencyAmountMap;
    hadConversionError: boolean;
};

export type ConvertToCurrencyFn = (amountsByCurrency: CurrencyAmountMap) => CurrencyConversionResult;

export type ComparisonDelta = {
    direction: 'up' | 'down' | 'flat' | 'new' | 'unavailable';
    label: string;
    comparisonLabel: string;
};

export type ChartCurrencyResolution = {
    canChart: boolean;
    currency: string | null;
    reason: 'multiple-currencies' | 'conversion-unavailable' | null;
};

export type MonthlyCashflowDatum = {
    key: string;
    date: string;
    label: string;
    fullLabel: string;
    receivedByCurrency: CurrencyAmountMap;
    issuedByCurrency: CurrencyAmountMap;
    expensesByCurrency: CurrencyAmountMap;
    receivedValue: number;
    issuedValue: number;
    expensesValue: number;
    profitPaidValue: number;
    profitIssuedValue: number;
};

export type MonthlyCashflowSeries = {
    months: MonthlyCashflowDatum[];
    currencyResolution: ChartCurrencyResolution;
    receivedSparkline: number[];
    issuedSparkline: number[];
    expensesSparkline: number[];
};

export type MonthlyHoursDatum = {
    key: string;
    date: string;
    label: string;
    fullLabel: string;
    billableMs: number;
    nonBillableMs: number;
    totalMs: number;
};

export type MonthlyHoursSeries = {
    months: MonthlyHoursDatum[];
    totalMs: number;
    billableMs: number;
    utilizationPercent: number;
};

export type RankedShareItem = {
    id: string;
    label: string;
    color?: string | null;
    amountsByCurrency: CurrencyAmountMap;
    formattedValue: string;
    percentage: number | null;
    count: number;
};

export type AgingDistributionSegment = {
    bucketLabel: string;
    tone: 'neutral' | 'warning' | 'danger' | 'muted';
    count: number;
    amount: number;
    formattedAmount: string;
    percentage: number;
};

export type AgingDistributionResult = {
    canVisualize: boolean;
    currency: string | null;
    totalAmount: number;
    segments: AgingDistributionSegment[];
};

export type VatVisualComparison = {
    canVisualize: boolean;
    currency: string | null;
    outputAmount: number;
    inputAmount: number;
    netAmount: number;
    outputShare: number;
    inputShare: number;
};

const roundMoney = (value: number): number => Math.round(value * 100) / 100;

const addAmount = (target: CurrencyAmountMap, currency: string | null | undefined, amount: number): void => {
    if (!currency || !Number.isFinite(amount) || amount === 0) {
        return;
    }

    target[currency] = roundMoney((target[currency] || 0) + amount);
};

const getNonZeroCurrencies = (amountsByCurrency: CurrencyAmountMap): string[] => {
    return Object.entries(amountsByCurrency)
        .filter(([, amount]) => Number.isFinite(amount) && amount !== 0)
        .map(([currency]) => currency);
};

/**
 * Format compact currency labels for chart Y-axes with safe fallback for non-ISO codes.
 */
export const formatCompactChartCurrency = (value: number, currency: string): string => {
    try {
        return new Intl.NumberFormat(undefined, {
            style: 'currency',
            currency,
            notation: 'compact',
            maximumFractionDigits: 1,
        }).format(value);
    } catch {
        return formatCurrency(value, currency, 0);
    }
};

/**
 * Format a count with grammatically correct singular or plural noun.
 */
export const pluralize = (count: number, singular: string, plural?: string): string => {
    const resolvedPlural = plural ?? `${singular}s`;
    return `${count} ${count === 1 ? singular : resolvedPlural}`;
};

/**
 * Determine whether a collection of currency maps can safely be plotted on one numeric axis.
 * Never sums incompatible currencies when viewing source currencies or when FX conversion fails.
 */
export const resolveSingleChartCurrency = ({
    amountsByCurrencyList,
    convertToCurrency,
    currencyDisplayMode,
    preferredCurrency,
}: {
    amountsByCurrencyList: CurrencyAmountMap[];
    convertToCurrency: ConvertToCurrencyFn;
    currencyDisplayMode: 'preferred' | 'source';
    preferredCurrency: string;
}): ChartCurrencyResolution => {
    if (currencyDisplayMode === 'source') {
        const currencies = new Set<string>();

        amountsByCurrencyList.forEach((amounts) => {
            getNonZeroCurrencies(amounts).forEach((code) => currencies.add(code));
        });

        if (currencies.size > 1) {
            return {
                canChart: false,
                currency: null,
                reason: 'multiple-currencies',
            };
        }

        return {
            canChart: true,
            currency: [...currencies][0] || preferredCurrency,
            reason: null,
        };
    }

    const resolvedCurrencies = new Set<string>();

    for (const amounts of amountsByCurrencyList) {
        if (getNonZeroCurrencies(amounts).length === 0) {
            continue;
        }

        const converted = convertToCurrency(amounts);

        if (converted.hadConversionError) {
            return {
                canChart: false,
                currency: null,
                reason: 'conversion-unavailable',
            };
        }

        getNonZeroCurrencies(converted.amounts).forEach((code) => resolvedCurrencies.add(code));
    }

    if (resolvedCurrencies.size > 1) {
        return {
            canChart: false,
            currency: null,
            reason: 'conversion-unavailable',
        };
    }

    return {
        canChart: true,
        currency: [...resolvedCurrencies][0] || preferredCurrency,
        reason: null,
    };
};

const resolveSingleNumericAmount = ({
    amountsByCurrency,
    convertToCurrency,
    currencyDisplayMode,
}: {
    amountsByCurrency: CurrencyAmountMap;
    convertToCurrency: ConvertToCurrencyFn;
    currencyDisplayMode: 'preferred' | 'source';
}): number => {
    const activeEntries = Object.entries(amountsByCurrency).filter(([, amount]) => Number.isFinite(amount) && amount !== 0);

    if (activeEntries.length === 0) {
        return 0;
    }

    if (currencyDisplayMode === 'source') {
        return roundMoney(activeEntries.reduce((sum, [, amount]) => sum + amount, 0));
    }

    const converted = convertToCurrency(amountsByCurrency);
    return roundMoney(Object.values(converted.amounts).reduce((sum, amount) => sum + (Number.isFinite(amount) ? amount : 0), 0));
};

const formatPercentageChange = (current: number, previous: number, comparisonLabel: string): ComparisonDelta => {
    if (!Number.isFinite(current) || !Number.isFinite(previous)) {
        return { direction: 'unavailable', label: 'N/A', comparisonLabel };
    }

    if (current === previous) {
        return { direction: 'flat', label: 'No change', comparisonLabel };
    }

    if (previous === 0) {
        return { direction: 'new', label: 'New', comparisonLabel };
    }

    const change = Math.abs(((current - previous) / Math.abs(previous)) * 100);
    const prefix = current > previous ? '+' : '−';
    const formatted = change < 0.1 ? '<0.1' : Number(change.toFixed(1)).toString();

    return {
        direction: current > previous ? 'up' : 'down',
        label: `${prefix}${formatted}%`,
        comparisonLabel,
    };
};

/**
 * Compute a period-over-period delta for monetary totals respecting multi-currency safety.
 */
export const buildComparisonDelta = ({
    currentByCurrency,
    previousByCurrency,
    convertToCurrency,
    currencyDisplayMode,
    preferredCurrency,
    comparisonLabel,
}: {
    currentByCurrency: CurrencyAmountMap;
    previousByCurrency: CurrencyAmountMap;
    convertToCurrency: ConvertToCurrencyFn;
    currencyDisplayMode: 'preferred' | 'source';
    preferredCurrency: string;
    comparisonLabel: string;
}): ComparisonDelta => {
    const resolution = resolveSingleChartCurrency({
        amountsByCurrencyList: [currentByCurrency, previousByCurrency],
        convertToCurrency,
        currencyDisplayMode,
        preferredCurrency,
    });

    if (!resolution.canChart) {
        return { direction: 'unavailable', label: 'N/A', comparisonLabel };
    }

    const currentTotal = resolveSingleNumericAmount({
        amountsByCurrency: currentByCurrency,
        convertToCurrency,
        currencyDisplayMode,
    });
    const previousTotal = resolveSingleNumericAmount({
        amountsByCurrency: previousByCurrency,
        convertToCurrency,
        currencyDisplayMode,
    });

    return formatPercentageChange(currentTotal, previousTotal, comparisonLabel);
};

/**
 * Compute a period-over-period delta for tracked durations.
 */
export const buildDurationDelta = ({
    currentMs,
    previousMs,
    comparisonLabel,
}: {
    currentMs: number;
    previousMs: number;
    comparisonLabel: string;
}): ComparisonDelta => {
    return formatPercentageChange(currentMs, previousMs, comparisonLabel);
};

/**
 * Build monthly cashflow series (Received, Issued, Expenses, Estimated Profit)
 * over the resolved trend months using the same financial scoping rules as Reports.
 */
export const buildMonthlyCashflowSeries = ({
    months,
    invoices,
    expenses,
    expenseDateBasis,
    convertToCurrency,
    currencyDisplayMode,
    preferredCurrency,
}: {
    months: ReportTrendMonth[];
    invoices: Array<Record<string, any>>;
    expenses: Array<Record<string, any>>;
    expenseDateBasis: 'expense-date' | 'paid-date';
    convertToCurrency: ConvertToCurrencyFn;
    currencyDisplayMode: 'preferred' | 'source';
    preferredCurrency: string;
}): MonthlyCashflowSeries => {
    const buckets = new Map<string, {
        month: ReportTrendMonth;
        receivedByCurrency: CurrencyAmountMap;
        issuedByCurrency: CurrencyAmountMap;
        expensesByCurrency: CurrencyAmountMap;
    }>();

    months.forEach((month) => {
        buckets.set(month.key, {
            month,
            receivedByCurrency: {},
            issuedByCurrency: {},
            expensesByCurrency: {},
        });
    });

    invoices.forEach((invoice) => {
        if (!isInvoiceRevenueBearing(invoice as any)) {
            return;
        }

        const reportAmount = getInvoiceReportAmount(invoice as any, preferredCurrency);

        if (typeof invoice.date === 'string' && invoice.date.length >= 7) {
            const issuedBucket = buckets.get(invoice.date.slice(0, 7));

            if (issuedBucket) {
                addAmount(issuedBucket.issuedByCurrency, reportAmount.currency, reportAmount.amount);
            }
        }

        if (isInvoicePaid(invoice as any)) {
            const paidAt = getInvoicePaidAtTimestamp(invoice as any);
            const paidDate = typeof paidAt === 'number' ? toStorageDate(paidAt) : null;
            const paidMonthKey = paidDate ? paidDate.slice(0, 7) : null;
            const paidBucket = paidMonthKey ? buckets.get(paidMonthKey) : null;

            if (paidBucket) {
                addAmount(paidBucket.receivedByCurrency, reportAmount.currency, reportAmount.amount);
            }
        }
    });

    expenses.forEach((expense) => {
        const relevantDate = expenseDateBasis === 'paid-date' ? expense.paidOn : expense.date;

        if (typeof relevantDate !== 'string' || relevantDate.length < 7) {
            return;
        }

        const bucket = buckets.get(relevantDate.slice(0, 7));

        if (!bucket) {
            return;
        }

        const reportAmount = getExpenseReportAmount(expense as any, preferredCurrency);
        addAmount(bucket.expensesByCurrency, reportAmount.currency, reportAmount.amount);
    });

    const allCurrencyMaps: CurrencyAmountMap[] = [];

    buckets.forEach((bucket) => {
        allCurrencyMaps.push(bucket.receivedByCurrency, bucket.issuedByCurrency, bucket.expensesByCurrency);
    });

    const currencyResolution = resolveSingleChartCurrency({
        amountsByCurrencyList: allCurrencyMaps,
        convertToCurrency,
        currencyDisplayMode,
        preferredCurrency,
    });

    const data: MonthlyCashflowDatum[] = months.map((month) => {
        const bucket = buckets.get(month.key)!;
        const receivedValue = currencyResolution.canChart
            ? resolveSingleNumericAmount({
                amountsByCurrency: bucket.receivedByCurrency,
                convertToCurrency,
                currencyDisplayMode,
            })
            : 0;
        const issuedValue = currencyResolution.canChart
            ? resolveSingleNumericAmount({
                amountsByCurrency: bucket.issuedByCurrency,
                convertToCurrency,
                currencyDisplayMode,
            })
            : 0;
        const expensesValue = currencyResolution.canChart
            ? resolveSingleNumericAmount({
                amountsByCurrency: bucket.expensesByCurrency,
                convertToCurrency,
                currencyDisplayMode,
            })
            : 0;

        return {
            key: month.key,
            date: month.date,
            label: month.label,
            fullLabel: month.fullLabel,
            receivedByCurrency: bucket.receivedByCurrency,
            issuedByCurrency: bucket.issuedByCurrency,
            expensesByCurrency: bucket.expensesByCurrency,
            receivedValue,
            issuedValue,
            expensesValue,
            profitPaidValue: roundMoney(receivedValue - expensesValue),
            profitIssuedValue: roundMoney(issuedValue - expensesValue),
        };
    });

    return {
        months: data,
        currencyResolution,
        receivedSparkline: data.map((item) => item.receivedValue),
        issuedSparkline: data.map((item) => item.issuedValue),
        expensesSparkline: data.map((item) => item.expensesValue),
    };
};

/**
 * Build monthly stacked billable vs non-billable hours series across the resolved trend months.
 */
export const buildMonthlyHoursSeries = ({
    months,
    timeEntries,
}: {
    months: ReportTrendMonth[];
    timeEntries: Array<Record<string, any>>;
}): MonthlyHoursSeries => {
    const buckets = new Map<string, MonthlyHoursDatum>();

    months.forEach((month) => {
        buckets.set(month.key, {
            key: month.key,
            date: month.date,
            label: month.label,
            fullLabel: month.fullLabel,
            billableMs: 0,
            nonBillableMs: 0,
            totalMs: 0,
        });
    });

    timeEntries.forEach((entry) => {
        if (entry.source === 'invoice-adjustment' || entry.deletedAt) {
            return;
        }

        const actualMs = getActualDurationMs(entry as any);

        if (actualMs <= 0) {
            return;
        }

        const entryDate = toStorageDate(entry.start);
        const monthKey = entryDate ? entryDate.slice(0, 7) : null;
        const bucket = monthKey ? buckets.get(monthKey) : null;

        if (!bucket) {
            return;
        }

        if (isBillableTask(entry.task, entry.project, entry.client)) {
            bucket.billableMs += actualMs;
        } else {
            bucket.nonBillableMs += actualMs;
        }

        bucket.totalMs += actualMs;
    });

    const data = months.map((month) => buckets.get(month.key)!);
    const totalMs = data.reduce((sum, item) => sum + item.totalMs, 0);
    const billableMs = data.reduce((sum, item) => sum + item.billableMs, 0);

    return {
        months: data,
        totalMs,
        billableMs,
        utilizationPercent: totalMs > 0 ? Math.round((billableMs / totalMs) * 100) : 0,
    };
};

const formatCurrencyBreakdownInline = ({
    amountsByCurrency,
    convertToCurrency,
    currencyDisplayMode,
    preferredCurrency,
}: {
    amountsByCurrency: CurrencyAmountMap;
    convertToCurrency: ConvertToCurrencyFn;
    currencyDisplayMode: 'preferred' | 'source';
    preferredCurrency: string;
}): string => {
    const entries = Object.entries(amountsByCurrency).filter(([, amount]) => Number.isFinite(amount) && amount !== 0);

    if (entries.length === 0) {
        return formatCurrency(0, preferredCurrency);
    }

    if (currencyDisplayMode === 'source') {
        return entries
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([currency, amount]) => formatCurrency(amount, currency))
            .join(' + ');
    }

    const converted = convertToCurrency(amountsByCurrency);

    if (converted.hadConversionError) {
        return entries
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([currency, amount]) => formatCurrency(amount, currency))
            .join(' + ');
    }

    const total = Object.values(converted.amounts).reduce((sum, amount) => sum + amount, 0);
    return formatCurrency(total, preferredCurrency);
};

/**
 * Build ranked horizontal share-bar items for Clients, Projects, or Expense Categories.
 * Shares are computed only when items resolve cleanly to one comparable positive total.
 */
export const buildRankedShareItems = <T>({
    items,
    getId,
    getLabel,
    getColor,
    getAmount,
    getCurrency,
    convertToCurrency,
    currencyDisplayMode,
    preferredCurrency,
}: {
    items: T[];
    getId: (item: T) => string;
    getLabel: (item: T) => string;
    getColor?: (item: T) => string | null | undefined;
    getAmount: (item: T) => number;
    getCurrency: (item: T) => string;
    convertToCurrency: ConvertToCurrencyFn;
    currencyDisplayMode: 'preferred' | 'source';
    preferredCurrency: string;
}): RankedShareItem[] => {
    const grouped = new Map<string, {
        id: string;
        label: string;
        color?: string | null;
        amountsByCurrency: CurrencyAmountMap;
        count: number;
    }>();

    items.forEach((item) => {
        const id = getId(item);
        const label = getLabel(item);
        const currency = getCurrency(item);
        const amount = getAmount(item);

        if (!grouped.has(id)) {
            grouped.set(id, {
                id,
                label,
                color: getColor?.(item) ?? null,
                amountsByCurrency: {},
                count: 0,
            });
        }

        const group = grouped.get(id)!;
        addAmount(group.amountsByCurrency, currency, amount);
        group.count += 1;
    });

    const groups = [...grouped.values()].filter((group) => getNonZeroCurrencies(group.amountsByCurrency).length > 0);

    if (groups.length === 0) {
        return [];
    }

    const currencyResolution = resolveSingleChartCurrency({
        amountsByCurrencyList: groups.map((group) => group.amountsByCurrency),
        convertToCurrency,
        currencyDisplayMode,
        preferredCurrency,
    });

    const numericTotals = groups.map((group) => (
        currencyResolution.canChart
            ? resolveSingleNumericAmount({
                amountsByCurrency: group.amountsByCurrency,
                convertToCurrency,
                currencyDisplayMode,
            })
            : 0
    ));
    const grandTotal = roundMoney(numericTotals.reduce((sum, value) => sum + value, 0));
    const canRank = currencyResolution.canChart && grandTotal > 0 && numericTotals.every((value) => value >= 0);

    return groups
        .map((group, index) => ({
            id: group.id,
            label: group.label,
            color: group.color,
            amountsByCurrency: group.amountsByCurrency,
            formattedValue: formatCurrencyBreakdownInline({
                amountsByCurrency: group.amountsByCurrency,
                convertToCurrency,
                currencyDisplayMode,
                preferredCurrency,
            }),
            percentage: canRank ? (numericTotals[index] / grandTotal) * 100 : null,
            sortTotal: canRank ? numericTotals[index] : 0,
            count: group.count,
        }))
        .sort((a, b) => (canRank ? b.sortTotal - a.sortTotal || a.label.localeCompare(b.label) : a.label.localeCompare(b.label)))
        .map((item): RankedShareItem => ({
            id: item.id,
            label: item.label,
            color: item.color,
            amountsByCurrency: item.amountsByCurrency,
            formattedValue: item.formattedValue,
            percentage: item.percentage,
            count: item.count,
        }));
};

const AGING_TONES: Record<string, AgingDistributionSegment['tone']> = {
    'Not due': 'neutral',
    '1-30 days': 'warning',
    '31-60 days': 'warning',
    '61-90 days': 'danger',
    '90+ days': 'danger',
    'Needs review': 'muted',
};

const AGING_ORDER = ['Not due', '1-30 days', '31-60 days', '61-90 days', '90+ days', 'Needs review'];

/**
 * Aggregate aging buckets into horizontal bar segments when single-currency or converted.
 */
export const buildAgingDistribution = ({
    outstandingSummary,
    convertToCurrency,
    currencyDisplayMode,
    preferredCurrency,
}: {
    outstandingSummary: Array<{ bucketLabel: string; currency: string; total: number; count: number }>;
    convertToCurrency: ConvertToCurrencyFn;
    currencyDisplayMode: 'preferred' | 'source';
    preferredCurrency: string;
}): AgingDistributionResult => {
    const grouped = new Map<string, { amountsByCurrency: CurrencyAmountMap; count: number }>();

    outstandingSummary.forEach((row) => {
        if (!grouped.has(row.bucketLabel)) {
            grouped.set(row.bucketLabel, { amountsByCurrency: {}, count: 0 });
        }

        const bucket = grouped.get(row.bucketLabel)!;
        addAmount(bucket.amountsByCurrency, row.currency, row.total);
        bucket.count += row.count;
    });

    const resolution = resolveSingleChartCurrency({
        amountsByCurrencyList: [...grouped.values()].map((item) => item.amountsByCurrency),
        convertToCurrency,
        currencyDisplayMode,
        preferredCurrency,
    });

    if (!resolution.canChart || !resolution.currency) {
        return {
            canVisualize: false,
            currency: null,
            totalAmount: 0,
            segments: [],
        };
    }

    const orderedEntries = [...grouped.entries()]
        .sort(([a], [b]) => {
            const indexA = AGING_ORDER.indexOf(a);
            const indexB = AGING_ORDER.indexOf(b);
            return (indexA === -1 ? 99 : indexA) - (indexB === -1 ? 99 : indexB);
        })
        .map(([bucketLabel, bucket]) => ({
            bucketLabel,
            count: bucket.count,
            amount: resolveSingleNumericAmount({
                amountsByCurrency: bucket.amountsByCurrency,
                convertToCurrency,
                currencyDisplayMode,
            }),
        }))
        .filter((entry) => entry.amount > 0);

    const totalAmount = roundMoney(orderedEntries.reduce((sum, entry) => sum + entry.amount, 0));

    if (totalAmount <= 0) {
        return {
            canVisualize: false,
            currency: resolution.currency,
            totalAmount: 0,
            segments: [],
        };
    }

    return {
        canVisualize: true,
        currency: resolution.currency,
        totalAmount,
        segments: orderedEntries.map((entry) => ({
            bucketLabel: entry.bucketLabel,
            tone: AGING_TONES[entry.bucketLabel] || 'muted',
            count: entry.count,
            amount: entry.amount,
            formattedAmount: formatCurrency(entry.amount, resolution.currency),
            percentage: (entry.amount / totalAmount) * 100,
        })),
    };
};

/**
 * Compute normalized Output Tax vs Input Tax bar shares for the Tax summary strip.
 */
export const buildVatVisualComparison = ({
    outputTaxByCurrency,
    inputTaxByCurrency,
    netVatByCurrency,
    convertToCurrency,
    currencyDisplayMode,
    preferredCurrency,
}: {
    outputTaxByCurrency: CurrencyAmountMap;
    inputTaxByCurrency: CurrencyAmountMap;
    netVatByCurrency: CurrencyAmountMap;
    convertToCurrency: ConvertToCurrencyFn;
    currencyDisplayMode: 'preferred' | 'source';
    preferredCurrency: string;
}): VatVisualComparison => {
    const resolution = resolveSingleChartCurrency({
        amountsByCurrencyList: [outputTaxByCurrency, inputTaxByCurrency, netVatByCurrency],
        convertToCurrency,
        currencyDisplayMode,
        preferredCurrency,
    });

    if (!resolution.canChart || !resolution.currency) {
        return {
            canVisualize: false,
            currency: null,
            outputAmount: 0,
            inputAmount: 0,
            netAmount: 0,
            outputShare: 0,
            inputShare: 0,
        };
    }

    const outputAmount = resolveSingleNumericAmount({
        amountsByCurrency: outputTaxByCurrency,
        convertToCurrency,
        currencyDisplayMode,
    });
    const inputAmount = resolveSingleNumericAmount({
        amountsByCurrency: inputTaxByCurrency,
        convertToCurrency,
        currencyDisplayMode,
    });
    const netAmount = resolveSingleNumericAmount({
        amountsByCurrency: netVatByCurrency,
        convertToCurrency,
        currencyDisplayMode,
    });
    const maxMagnitude = Math.max(Math.abs(outputAmount), Math.abs(inputAmount), 0);

    if (maxMagnitude <= 0) {
        return {
            canVisualize: false,
            currency: resolution.currency,
            outputAmount,
            inputAmount,
            netAmount,
            outputShare: 0,
            inputShare: 0,
        };
    }

    return {
        canVisualize: true,
        currency: resolution.currency,
        outputAmount,
        inputAmount,
        netAmount,
        outputShare: Math.min(100, (Math.abs(outputAmount) / maxMagnitude) * 100),
        inputShare: Math.min(100, (Math.abs(inputAmount) / maxMagnitude) * 100),
    };
};
