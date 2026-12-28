import {
    convertCurrency,
    DEFAULT_CURRENCY,
    normalizeCurrencyCode,
} from '@/utils/currencyUtils';
import {
    millisecondsToHours,
    parseStoredDate,
} from '@/utils/dateUtils';
import {
    getInvoicePaidAtTimestamp,
    getInvoiceProjectFinancials,
    getInvoiceTotal,
    getPaidInvoiceConvertedAmount,
    invoiceBelongsToProject,
    isInvoiceOutstanding,
    isInvoiceOverdue,
    isInvoicePaid,
} from '@/utils/invoiceUtils';
import { getBillableDurationMs } from '@/utils/timeEntryDurationUtils';
import { isBillableTask } from '@/domain/time/taskBillability';

export type EntityProfitabilityScope = 'project' | 'client';

export interface EntityProfitabilityMonthPoint {
    monthKey: string;
    label: string;
    revenue: number;
    expenses: number;
    net: number;
    billableHours: number;
    nonBillableHours: number;
    totalHours: number;
}

export interface EntityProfitabilityBreakdownRow {
    id: string;
    label: string;
    subtitle?: string;
    color?: string | null;
    hours: number;
    billableHours: number;
    revenue: number;
    expenses: number;
    netProfit: number | null;
    sharePct: number;
}

export interface EntityProfitabilitySnapshot {
    scope: EntityProfitabilityScope;
    currency: string;
    paidRevenue: number;
    pendingRevenue: number;
    overdueCount: number;
    unbilledWorkAmount: number;
    totalExpenses: number;
    billableExpensesTotal: number;
    nonBillableExpensesTotal: number;
    expenseTotalsByCurrency: Record<string, number>;
    hasUnconvertedCurrencies: boolean;
    netProfit: number | null;
    profitMarginPct: number | null;
    totalHours: number;
    billableHours: number;
    nonBillableHours: number;
    utilizationPct: number | null;
    effectiveHourlyRate: number | null;
    configuredHourlyRate: number | null;
    averageDaysToPay: number | null;
    monthlySeries: EntityProfitabilityMonthPoint[];
    breakdownRows: EntityProfitabilityBreakdownRow[];
}

export interface BuildEntityProfitabilityParams {
    scope: EntityProfitabilityScope;
    currency?: string | null;
    project?: any | null;
    client?: any | null;
    projects?: any[];
    clients?: any[];
    tasks?: any[];
    timeEntries?: any[];
    invoices?: any[];
    expenses?: any[];
    unbilledWorkAmount?: number;
    exchangeRates?: Record<string, number> | null;
    monthsCount?: number;
    referenceDate?: Date;
}

const MONTH_SHORT_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function round2(value: number): number {
    return Math.round(value * 100) / 100;
}

function getMonthKeyFromDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    return `${year}-${month}`;
}

function resolveDateForRecord(dateValue: unknown, timestampFallback?: number | null): Date | null {
    if (typeof timestampFallback === 'number' && Number.isFinite(timestampFallback) && timestampFallback > 0) {
        return new Date(timestampFallback);
    }

    if (typeof dateValue === 'string' && dateValue.trim()) {
        const parsed = parseStoredDate(dateValue);
        if (parsed) {
            return parsed;
        }
    }

    if (typeof dateValue === 'number' && Number.isFinite(dateValue) && dateValue > 0) {
        return new Date(dateValue);
    }

    return null;
}

function buildTrailingMonthBuckets(monthsCount: number, referenceDate: Date): EntityProfitabilityMonthPoint[] {
    const count = Math.max(1, Math.min(24, Math.floor(monthsCount || 6)));
    const buckets: EntityProfitabilityMonthPoint[] = [];

    for (let offset = count - 1; offset >= 0; offset -= 1) {
        const date = new Date(referenceDate.getFullYear(), referenceDate.getMonth() - offset, 1, 12, 0, 0, 0);
        const monthKey = getMonthKeyFromDate(date);
        const shortMonth = MONTH_SHORT_LABELS[date.getMonth()];
        const label = count > 6
            ? `${shortMonth} '${String(date.getFullYear()).slice(-2)}`
            : shortMonth;

        buckets.push({
            monthKey,
            label,
            revenue: 0,
            expenses: 0,
            net: 0,
            billableHours: 0,
            nonBillableHours: 0,
            totalHours: 0,
        });
    }

    return buckets;
}

function resolveConvertedAmount(
    amount: number,
    sourceCurrency: string,
    targetCurrency: string,
    exchangeRates?: Record<string, number> | null,
    snapshot?: {
        preferredCurrencyAtPayment?: string;
        preferredCurrencyAmount?: number;
        convertedAmount?: number;
        targetCurrency?: string;
    } | null
): { amount: number | null; unconverted: boolean } {
    if (!Number.isFinite(amount)) {
        return { amount: 0, unconverted: false };
    }

    if (sourceCurrency === targetCurrency) {
        return { amount, unconverted: false };
    }

    if (
        snapshot
        && normalizeCurrencyCode(snapshot.preferredCurrencyAtPayment || snapshot.targetCurrency) === targetCurrency
    ) {
        const snapAmount = snapshot.preferredCurrencyAmount ?? snapshot.convertedAmount;
        if (typeof snapAmount === 'number' && Number.isFinite(snapAmount)) {
            return { amount: snapAmount, unconverted: false };
        }
    }

    if (exchangeRates) {
        const conversion = convertCurrency(amount, sourceCurrency, targetCurrency, exchangeRates);
        if (conversion.success && Number.isFinite(conversion.amount)) {
            return { amount: conversion.amount, unconverted: false };
        }
    }

    return { amount: null, unconverted: true };
}

function resolveInvoiceAmountInCurrency(
    invoice: any,
    targetCurrency: string,
    projectId: string | null,
    exchangeRates?: Record<string, number> | null
): { amount: number | null; unconverted: boolean } {
    const invoiceCurrency = normalizeCurrencyCode(invoice?.currency || targetCurrency);

    if (projectId) {
        const financials = getInvoiceProjectFinancials(invoice, projectId);
        const rawAmount = financials ? financials.allocatedTotal : getInvoiceTotal(invoice);

        if (invoiceCurrency === targetCurrency) {
            return { amount: rawAmount, unconverted: false };
        }

        if (isInvoicePaid(invoice)) {
            const fullTotal = getInvoiceTotal(invoice);
            const fullConverted = getPaidInvoiceConvertedAmount(invoice, targetCurrency);
            if (fullConverted.success && Number.isFinite(fullConverted.amount) && fullTotal > 0) {
                return { amount: fullConverted.amount * (rawAmount / fullTotal), unconverted: false };
            }
        }

        return resolveConvertedAmount(rawAmount, invoiceCurrency, targetCurrency, exchangeRates, null);
    }

    const rawAmount = getInvoiceTotal(invoice);
    if (invoiceCurrency === targetCurrency) {
        return { amount: rawAmount, unconverted: false };
    }

    if (isInvoicePaid(invoice)) {
        const converted = getPaidInvoiceConvertedAmount(invoice, targetCurrency);
        if (converted.success && Number.isFinite(converted.amount)) {
            return { amount: converted.amount, unconverted: false };
        }
    }

    return resolveConvertedAmount(rawAmount, invoiceCurrency, targetCurrency, exchangeRates, null);
}

/**
 * Compute per-project or per-client profitability, effective rate, utilization,
 * monthly cashflow/hours series, and ranked breakdown rows.
 */
export function buildEntityProfitabilitySnapshot(
    params: BuildEntityProfitabilityParams
): EntityProfitabilitySnapshot {
    const {
        scope,
        project = null,
        client = null,
        projects = [],
        clients = [],
        tasks = [],
        timeEntries = [],
        invoices = [],
        expenses = [],
        unbilledWorkAmount = 0,
        exchangeRates = null,
        monthsCount = 6,
        referenceDate = new Date(),
    } = params;

    const currency = normalizeCurrencyCode(params.currency || DEFAULT_CURRENCY);
    const scopedProjectId = scope === 'project' ? (project?.id || null) : null;

    const projectsById = new Map<string, any>();
    projects.forEach((item) => {
        if (item?.id) projectsById.set(item.id, item);
    });
    if (project?.id) {
        projectsById.set(project.id, project);
    }

    const clientsById = new Map<string, any>();
    clients.forEach((item) => {
        if (item?.id) clientsById.set(item.id, item);
    });
    if (client?.id) {
        clientsById.set(client.id, client);
    }

    const tasksById = new Map<string, any>();
    tasks.forEach((item) => {
        if (item?.id) tasksById.set(item.id, item);
    });

    const monthlySeries = buildTrailingMonthBuckets(monthsCount, referenceDate);
    const monthBucketByKey = new Map(monthlySeries.map((bucket) => [bucket.monthKey, bucket]));

    let paidRevenue = 0;
    let pendingRevenue = 0;
    let overdueCount = 0;
    let hasUnconvertedCurrencies = false;
    let paymentDaysTotal = 0;
    let paymentDaysCount = 0;

    // Track per-project metrics for client breakdown
    const revenueByProjectId = new Map<string, number>();
    const expensesByProjectId = new Map<string, number>();
    const unconvertedByProjectId = new Set<string>();

    invoices.forEach((invoice) => {
        if (!invoice) return;

        const resolved = resolveInvoiceAmountInCurrency(invoice, currency, scopedProjectId, exchangeRates);
        if (resolved.unconverted) {
            hasUnconvertedCurrencies = true;
            if (scope === 'client') {
                projects.forEach((proj) => {
                    if (proj?.id && invoiceBelongsToProject(invoice, proj.id)) {
                        unconvertedByProjectId.add(proj.id);
                    }
                });
            }
            return;
        }

        const amount = resolved.amount || 0;

        if (isInvoicePaid(invoice)) {
            paidRevenue += amount;

            const paidAt = getInvoicePaidAtTimestamp(invoice);
            const bucketDate = resolveDateForRecord(invoice.date, paidAt);
            if (bucketDate) {
                const bucket = monthBucketByKey.get(getMonthKeyFromDate(bucketDate));
                if (bucket) {
                    bucket.revenue += amount;
                }
            }

            const issuedDate = resolveDateForRecord(invoice.date);
            if (issuedDate && paidAt) {
                const paidDay = new Date(paidAt);
                const issuedMidnight = Date.UTC(issuedDate.getFullYear(), issuedDate.getMonth(), issuedDate.getDate());
                const paidMidnight = Date.UTC(paidDay.getFullYear(), paidDay.getMonth(), paidDay.getDate());
                const diffDays = Math.max(0, Math.round((paidMidnight - issuedMidnight) / (24 * 60 * 60 * 1000)));
                paymentDaysTotal += diffDays;
                paymentDaysCount += 1;
            }

            if (scope === 'client') {
                projects.forEach((proj) => {
                    if (!proj?.id || !invoiceBelongsToProject(invoice, proj.id)) return;
                    const projResolved = resolveInvoiceAmountInCurrency(invoice, currency, proj.id, exchangeRates);
                    if (projResolved.unconverted) {
                        unconvertedByProjectId.add(proj.id);
                    } else {
                        revenueByProjectId.set(
                            proj.id,
                            (revenueByProjectId.get(proj.id) || 0) + (projResolved.amount || 0)
                        );
                    }
                });
            }
        } else if (isInvoiceOutstanding(invoice, referenceDate)) {
            pendingRevenue += amount;
            if (isInvoiceOverdue(invoice, referenceDate)) {
                overdueCount += 1;
            }
        }
    });

    let totalExpenses = 0;
    let billableExpensesTotal = 0;
    let nonBillableExpensesTotal = 0;
    const expenseTotalsByCurrency: Record<string, number> = {};

    expenses.forEach((expense) => {
        if (!expense) return;
        const rawAmount = typeof expense.amount === 'number' && Number.isFinite(expense.amount) ? expense.amount : 0;
        const expenseCurrency = normalizeCurrencyCode(expense.currency || currency);

        expenseTotalsByCurrency[expenseCurrency] = round2((expenseTotalsByCurrency[expenseCurrency] || 0) + rawAmount);

        const converted = resolveConvertedAmount(
            rawAmount,
            expenseCurrency,
            currency,
            exchangeRates,
            expense.paymentCurrencySnapshot || null
        );

        if (converted.unconverted) {
            hasUnconvertedCurrencies = true;
            if (expense.projectId) {
                unconvertedByProjectId.add(expense.projectId);
            }
            return;
        }

        const amount = converted.amount || 0;
        totalExpenses += amount;

        if (expense.billable) {
            billableExpensesTotal += amount;
        } else {
            nonBillableExpensesTotal += amount;
        }

        if (scope === 'client' && expense.projectId) {
            expensesByProjectId.set(
                expense.projectId,
                (expensesByProjectId.get(expense.projectId) || 0) + amount
            );
        }

        const expenseDate = resolveDateForRecord(expense.date || expense.paidOn);
        if (expenseDate) {
            const bucket = monthBucketByKey.get(getMonthKeyFromDate(expenseDate));
            if (bucket) {
                bucket.expenses += amount;
            }
        }
    });

    let totalMs = 0;
    let billableMs = 0;
    let nonBillableMs = 0;
    const hoursByTaskId = new Map<string, { totalMs: number; billableMs: number }>();
    const hoursByProjectId = new Map<string, { totalMs: number; billableMs: number }>();

    timeEntries.forEach((entry) => {
        if (!entry || entry.entryType === 'invoice-adjustment') return;
        const durationMs = getBillableDurationMs(entry);
        if (durationMs <= 0) return;

        const task = entry.taskId ? tasksById.get(entry.taskId) : null;
        const entryProject = task?.projectId ? projectsById.get(task.projectId) : project;
        const entryClient = entryProject?.preferredClientId
            ? clientsById.get(entryProject.preferredClientId)
            : client;
        const billable = isBillableTask(task, entryProject, entryClient);

        totalMs += durationMs;
        if (billable) {
            billableMs += durationMs;
        } else {
            nonBillableMs += durationMs;
        }

        const entryDate = resolveDateForRecord(null, entry.start || entry.startTime || entry.end);
        if (entryDate) {
            const bucket = monthBucketByKey.get(getMonthKeyFromDate(entryDate));
            if (bucket) {
                const entryHours = millisecondsToHours(durationMs);
                bucket.totalHours += entryHours;
                if (billable) {
                    bucket.billableHours += entryHours;
                } else {
                    bucket.nonBillableHours += entryHours;
                }
            }
        }

        if (task?.id) {
            const rootTaskId = task.parentTaskId && tasksById.has(task.parentTaskId)
                ? task.parentTaskId
                : task.id;
            const current = hoursByTaskId.get(rootTaskId) || { totalMs: 0, billableMs: 0 };
            current.totalMs += durationMs;
            if (billable) current.billableMs += durationMs;
            hoursByTaskId.set(rootTaskId, current);
        }

        if (entryProject?.id) {
            const current = hoursByProjectId.get(entryProject.id) || { totalMs: 0, billableMs: 0 };
            current.totalMs += durationMs;
            if (billable) current.billableMs += durationMs;
            hoursByProjectId.set(entryProject.id, current);
        }
    });

    monthlySeries.forEach((bucket) => {
        bucket.revenue = round2(bucket.revenue);
        bucket.expenses = round2(bucket.expenses);
        bucket.net = round2(bucket.revenue - bucket.expenses);
        bucket.billableHours = round2(bucket.billableHours);
        bucket.nonBillableHours = round2(bucket.nonBillableHours);
        bucket.totalHours = round2(bucket.totalHours);
    });

    const totalHours = round2(millisecondsToHours(totalMs));
    const billableHours = round2(millisecondsToHours(billableMs));
    const nonBillableHours = round2(millisecondsToHours(nonBillableMs));

    const roundedPaidRevenue = round2(paidRevenue);
    const roundedPendingRevenue = round2(pendingRevenue);
    const roundedTotalExpenses = round2(totalExpenses);
    const netProfit = hasUnconvertedCurrencies ? null : round2(roundedPaidRevenue - roundedTotalExpenses);
    const profitMarginPct = (netProfit !== null && roundedPaidRevenue > 0)
        ? round2((netProfit / roundedPaidRevenue) * 100)
        : null;
    const utilizationPct = totalHours > 0 ? round2((billableHours / totalHours) * 100) : null;
    const effectiveHourlyRate = (!hasUnconvertedCurrencies && totalHours > 0 && roundedPaidRevenue > 0)
        ? round2(roundedPaidRevenue / totalHours)
        : null;
    const configuredHourlyRate = scope === 'project' && project && !project.flatRate && typeof project.hourlyRate === 'number' && project.hourlyRate > 0
        ? project.hourlyRate
        : null;
    const averageDaysToPay = paymentDaysCount > 0 ? Math.round(paymentDaysTotal / paymentDaysCount) : null;

    let breakdownRows: EntityProfitabilityBreakdownRow[] = [];

    if (scope === 'project') {
        const taskEntries = Array.from(hoursByTaskId.entries())
            .map(([taskId, stat]) => {
                const task = tasksById.get(taskId);
                const hours = round2(millisecondsToHours(stat.totalMs));
                const bHours = round2(millisecondsToHours(stat.billableMs));
                return {
                    id: taskId,
                    label: task?.title || 'Untitled task',
                    subtitle: bHours === hours
                        ? 'Billable'
                        : bHours === 0
                            ? 'Non-billable'
                            : `${bHours}h billable`,
                    color: project?.color || client?.color || null,
                    hours,
                    billableHours: bHours,
                    revenue: 0,
                    expenses: 0,
                    netProfit: null,
                    sharePct: totalHours > 0 ? round2((hours / totalHours) * 100) : 0,
                };
            })
            .sort((left, right) => right.hours - left.hours || left.label.localeCompare(right.label));

        breakdownRows = taskEntries.slice(0, 6);
    } else {
        const clientProjectRows = projects.map((proj) => {
            const projHoursStat = hoursByProjectId.get(proj.id) || { totalMs: 0, billableMs: 0 };
            const hours = round2(millisecondsToHours(projHoursStat.totalMs));
            const bHours = round2(millisecondsToHours(projHoursStat.billableMs));
            const rev = round2(revenueByProjectId.get(proj.id) || 0);
            const exp = round2(expensesByProjectId.get(proj.id) || 0);
            const projUnconverted = unconvertedByProjectId.has(proj.id);
            const projNet = projUnconverted ? null : round2(rev - exp);

            return {
                id: proj.id,
                label: proj.title || 'Untitled project',
                subtitle: proj.archived ? 'Archived' : undefined,
                color: proj.color || client?.color || null,
                hours,
                billableHours: bHours,
                revenue: rev,
                expenses: exp,
                netProfit: projNet,
                sharePct: 0,
            };
        }).filter((row) => row.revenue > 0 || row.expenses > 0 || row.hours > 0);

        const useRevenueBasis = clientProjectRows.some((row) => row.revenue > 0);
        const totalBasis = clientProjectRows.reduce(
            (sum, row) => sum + (useRevenueBasis ? row.revenue : row.hours),
            0
        );

        breakdownRows = clientProjectRows
            .map((row) => ({
                ...row,
                sharePct: totalBasis > 0
                    ? round2(((useRevenueBasis ? row.revenue : row.hours) / totalBasis) * 100)
                    : 0,
            }))
            .sort((left, right) => (
                useRevenueBasis
                    ? right.revenue - left.revenue || right.hours - left.hours
                    : right.hours - left.hours || left.label.localeCompare(right.label)
            ))
            .slice(0, 8);
    }

    return {
        scope,
        currency,
        paidRevenue: roundedPaidRevenue,
        pendingRevenue: roundedPendingRevenue,
        overdueCount,
        unbilledWorkAmount: round2(unbilledWorkAmount || 0),
        totalExpenses: roundedTotalExpenses,
        billableExpensesTotal: round2(billableExpensesTotal),
        nonBillableExpensesTotal: round2(nonBillableExpensesTotal),
        expenseTotalsByCurrency,
        hasUnconvertedCurrencies,
        netProfit,
        profitMarginPct,
        totalHours,
        billableHours,
        nonBillableHours,
        utilizationPct,
        effectiveHourlyRate,
        configuredHourlyRate,
        averageDaysToPay,
        monthlySeries,
        breakdownRows,
    };
}
