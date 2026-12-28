import { CategoryLabel, getExpenseCategoryColor } from '@/components/expenses/CategoryLabel';
import { getCanonicalInvoiceHours } from '@/domain/invoices/invoiceTimePrecision';
import { getInvoiceEligibleTimeEntries } from '@/domain/invoices/invoiceEligibility';
import { isBillableTask } from '@/domain/time/taskBillability';
import { useEffect, useMemo, useState } from 'react';
import { endOfDay, startOfDay } from 'date-fns';
import { useUrlState } from '@/hooks/useUrlState.ts';
import { useInvoices } from '@/hooks/useInvoices.ts';
import { useExpenses } from '@/hooks/useExpenses.ts';
import { useTimeEntries } from '@/hooks/useTimeEntries.ts';
import { useTasks } from '@/hooks/useTasks.ts';
import { useProjects } from '@/hooks/useProjects.ts';
import { useClients } from '@/hooks/useClients.ts';
import { useBusinessInfos } from '@/hooks/useBusinessInfos.ts';
import { useBusinessBrandAssets } from '@/hooks/useBusinessBrandAssets.ts';
import { useExpenseCategories } from '@/hooks/useExpenseCategories.ts';
import { useTaxReturnPeriods } from '@/hooks/useTaxReturnPeriods.ts';
import { useToast } from '@/hooks/useToast.ts';
import { Badge, badgeVariants } from '@/components/ui/badge';
import { StatusBadge } from '@/components/ui/status-badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import CustomCheckbox from '@/components/CustomCheckbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeDateInput } from '@/components/ui/native-date-input';
import { Notice } from '@/components/ui/notice';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { ArrowDownTrayIcon, ExclamationTriangleIcon, ProjectIcon, UserGroupIcon } from '@/components/ui/icons';
import { cn } from '@/lib/utils';
import useIsMobileLayout from '@/hooks/useIsMobileLayout';
import useCurrencyConversion from '@/components/dashboard/hooks/useCurrencyConversion';
import ReportFilters from '@/components/reports/ReportFilters';
import ReportsOverviewExecutive from '@/components/reports/ReportsOverviewExecutive';
import ReportExportMenu from '@/components/reports/ReportExportMenu';
import { AgingDistributionBar, VatComparisonBar } from '@/components/reports/ReportMicroVisuals';
import {
    CompactSummaryCard,
    HoursWorkedTable,
    InvoicesRegisterTable,
    OutstandingInvoicesTable,
    ToInvoiceTable,
    WorkSummaryTasksTable,
} from '@/components/reports/ReportCompactTables';
import {
    REPORT_PRIMARY_TABS,
    getReportSubTabs,
    normalizeReportSection,
    resolveDefaultSectionForPrimaryTab,
    resolvePrimaryReportTab,
} from '@/components/reports/reportNavigation';
import {
    buildAgingDistribution,
    buildComparisonDelta,
    buildDurationDelta,
    buildMonthlyCashflowSeries,
    buildMonthlyHoursSeries,
    buildRankedShareItems,
    buildVatVisualComparison,
    pluralize,
} from '@/domain/reports/reportOverviewAnalytics';
import { buildClientStatementSummary, buildExpenseTotalsSummary, buildInvoiceRegisterSummary, buildOutstandingInvoiceSummary, buildProjectWorkSummary, buildVatReportSummary, getExpenseNetAmount, getExpenseReportAmount, getExpenseTaxAmount, getExpenseTaxClaimStatus, getExpenseTaxClaimStatusLabel, getInvoiceDaysOverdue, getInvoiceReportAmount, sumExpenseReportAmountsByCurrency, sumInvoiceReportAmountsByCurrency } from '@/utils/reportCalculations';
import { buildCsvContent, downloadCsvFile } from '@/utils/reportCsvUtils';
import {
    REPORT_PERIOD_OPTIONS,
    formatDisplayDateRange,
    getDateRangeLabel,
    getDefaultCustomRange,
    getDefaultReportPeriod,
    resolvePreviousReportDateRange,
    resolveReportDateRange,
    resolveReportTrendMonths,
} from '@/utils/reportDateUtils';
import { ACCOUNTANT_PACK_MANIFEST_COLUMNS, buildAccountantPackManifestRows } from '@/utils/reportPackUtils';
import { downloadZipFile } from '@/utils/reportZipUtils';
import { formatCurrency, getProjectCurrency, roundMinorUnits } from '@/utils/currencyUtils';
import { formatDuration, parseStoredDate, toDisplayDate, toStorageDate } from '@/utils/dateUtils';
import { getClientHourlyRate } from '@/utils/projectPlanningUtils';
import { getInvoicePaidAtTimestamp, getInvoiceProjectFinancials, getInvoiceProjectRevenueBreakdown, getInvoiceProjectTitle, getInvoiceStatus, getInvoiceTotal, invoiceBelongsToProject, isInvoiceOverdue, isInvoicePaid, isInvoiceRevenueBearing, matchesInvoiceStatusFilter } from '@/utils/invoiceUtils';
import { buildMonthlyReportHtml, exportClientStatementPdf, exportExpensesReportPdf, exportInvoicesReportPdf, exportMonthlyReportPdf, exportOutstandingReportPdf, exportProjectWorkSummaryPdf } from '@/utils/reportPdfUtils';
import { generatePDFBlob, getCurrentInvoiceHtmlContent } from '@/utils/pdfUtils.ts';
import { getBillableDurationMs } from '@/utils/timeEntryDurationUtils';
import { isTimestampStartWithinStoredDateRange } from '@/utils/reportDateBoundary';

const REPORT_HEADER_CONTENT = {
    overview: {
        title: 'Reports',
        description: 'Track cashflow, profitability, billable hours, and key breakdowns at a glance.',
    },
    monthly: {
        title: 'Monthly Summary',
        description: 'Review the period summary, spot missing data, and export the monthly accounting pack.',
    },
    statement: {
        title: 'Client Statement',
        description: 'See opening balance, activity, payments, and closing balance for the selected client.',
    },
    'work-summary': {
        title: 'Project Work Summary',
        description: 'Summarize worked time by task so you can share a clear project activity report with a client.',
    },
    tax: {
        title: 'VAT / Tax Summary',
        description: 'Review sales tax, expense tax, claim status, and geography breakdowns for the current slice.',
    },
    invoices: {
        title: 'Issued Invoices',
        description: 'Inspect invoice totals, statuses, and register summaries, then export the filtered invoice list.',
    },
    outstanding: {
        title: 'Outstanding / Aging',
        description: 'Track open invoices, overdue balances, and aging buckets as of the selected report date.',
    },
    expenses: {
        title: 'Expenses',
        description: 'Review categorized expenses, tax treatment, and claim state, then mark selected items as claimed.',
    },
    hours: {
        title: 'Hours Worked',
        description: 'Analyze logged time by project and client, including billable and still-unbilled hours.',
    },
    'to-invoice': {
        title: 'To Invoice',
        description: 'Review uninvoiced time and billable expenses ready to include on future invoices.',
    },
};

const EMPTY_BUSINESS = 'Unassigned';
const EMPTY_CLIENT = 'No client';
const EMPTY_PROJECT = 'No project';
const EMPTY_CATEGORY = 'No category';
const NEW_TAX_RETURN_PERIOD_VALUE = '__new_tax_return_period__';
const REPORTS_LOADER_SETTLE_DELAY_MS = 120;

const formatPercent = (value) => `${value.toFixed(0)}%`;
const slugifyFilePart = (value) => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'statement';
const sanitizeInvoiceFilePart = (value) => String(value)
    .normalize('NFKC')
    .split('')
    .map((character) => character.charCodeAt(0) < 32 ? '-' : character)
    .join('')
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/(^-|-$)/g, '') || 'invoice';
const createTaxReturnPeriodDraft = (resolvedRange) => ({
    title: `${getDateRangeLabel(resolvedRange)} VAT return`,
    type: 'vat',
    startDate: resolvedRange.startDate,
    endDate: resolvedRange.endDate,
    notes: '',
});

const sumAmountsByCurrency = (items, getCurrency, getAmount) => {
    return items.reduce((totals, item) => {
        const currency = getCurrency(item);
        const amount = getAmount(item);

        if (!currency || !Number.isFinite(amount) || amount === 0) {
            return totals;
        }

        totals[currency] = (totals[currency] || 0) + amount;
        return totals;
    }, {});
};

const addCurrencyAmount = (totals, currency, amount) => {
    if (!currency || !Number.isFinite(amount) || amount === 0) {
        return;
    }

    totals[currency] = (totals[currency] || 0) + amount;
};

const subtractCurrencyTotals = (leftTotals, rightTotals) => {
    const result = {};

    Object.entries(leftTotals).forEach(([currency, amount]) => {
        addCurrencyAmount(result, currency, amount);
    });

    Object.entries(rightTotals).forEach(([currency, amount]) => {
        addCurrencyAmount(result, currency, -amount);
    });

    return result;
};

const addCurrencyTotals = (...currencyTotals) => {
    const result = {};

    currencyTotals.forEach((totals) => {
        Object.entries(totals).forEach(([currency, amount]) => {
            addCurrencyAmount(result, currency, amount);
        });
    });

    return result;
};

const matchesStoredDateRange = (dateValue, startDate, endDate) => {
    if (!dateValue) {
        return false;
    }

    return dateValue >= startDate && dateValue <= endDate;
};

const getTimestampDateString = (timestamp) => {
    return typeof timestamp === 'number' ? toStorageDate(timestamp) : null;
};

const getInvoicePaymentDateString = (invoice) => {
    return getTimestampDateString(getInvoicePaidAtTimestamp(invoice));
};

const getInvoicePaymentDisplayDate = (invoice) => {
    const paidAt = getInvoicePaidAtTimestamp(invoice);

    return typeof paidAt === 'number' ? toDisplayDate(paidAt) : '';
};

const formatCurrencyBreakdown = ({ amountsByCurrency, convertToCurrency, currencyDisplayMode, preferredCurrency }) => {
    const entries = Object.entries(amountsByCurrency).filter(([, amount]) => Number.isFinite(amount) && amount !== 0);

    if (entries.length === 0) {
        return formatCurrency(0, preferredCurrency);
    }

    if (currencyDisplayMode === 'source') {
        return entries
            .sort(([currencyA], [currencyB]) => currencyA.localeCompare(currencyB))
            .map(([currency, amount]) => formatCurrency(amount, currency))
            .join(' + ');
    }

    const converted = convertToCurrency(amountsByCurrency);
    if (converted.hadConversionError) {
        return entries
            .sort(([currencyA], [currencyB]) => currencyA.localeCompare(currencyB))
            .map(([currency, amount]) => formatCurrency(amount, currency))
            .join(' + ');
    }

    const total = Object.values(converted.amounts).reduce((sum, amount) => sum + amount, 0);
    return formatCurrency(total, preferredCurrency);
};

const getCurrencyBreakdownSortTotal = ({ amountsByCurrency, convertToCurrency }) => {
    const converted = convertToCurrency(amountsByCurrency);
    const amounts = converted.hadConversionError ? amountsByCurrency : converted.amounts;

    return Object.values(amounts).reduce((sum, amount) => sum + (Number.isFinite(amount) ? amount : 0), 0);
};

const renderSensitiveValue = (value, className = '') => {
    return <span className={cn('sensitive-data', className)}>{value}</span>;
};

const downloadReport = ({ filename, columns, rows }) => {
    const content = buildCsvContent(columns, rows);
    downloadCsvFile(filename, content);
};

const buildCsvZipEntries = (reports) => {
    return reports.map(({ filename, columns, rows }) => ({
        filename,
        content: buildCsvContent(columns, rows),
    }));
};

const scopeInvoiceToProject = (invoice, projectId, projectsById) => {
    if (!projectId || projectId === 'all') {
        return invoice;
    }

    const projectFinancials = getInvoiceProjectFinancials(invoice, projectId);

    if (!projectFinancials) {
        return null;
    }

    const project = projectsById.get(projectId);
    const originalTotal = getInvoiceTotal(invoice);
    const allocatedTotal = projectFinancials.allocatedTotal || 0;
    const ratio = originalTotal !== 0 ? allocatedTotal / originalTotal : 0;
    const scaledPaymentSnapshot = invoice.paymentCurrencySnapshot
        ? {
            ...invoice.paymentCurrencySnapshot,
            sourceAmount: roundMinorUnits(invoice.paymentCurrencySnapshot.sourceAmount * ratio),
            preferredCurrencyAmount: roundMinorUnits(invoice.paymentCurrencySnapshot.preferredCurrencyAmount * ratio),
        }
        : undefined;

    return {
        ...invoice,
        projectId,
        projectIds: [projectId],
        project: project ? { ...(invoice.project || {}), id: projectId, title: project.title } : invoice.project,
        projectBreakdowns: [{
            projectId,
            projectTitle: projectFinancials.projectTitle || project?.title || '',
            clientId: invoice.clientId,
            pricingMode: 'mixed',
            totalHours: projectFinancials.totalHours || 0,
            subtotal: projectFinancials.subtotal || 0,
            allocatedDiscount: projectFinancials.allocatedDiscount || 0,
            allocatedShipping: projectFinancials.allocatedShipping || 0,
            allocatedTax: projectFinancials.allocatedTax || 0,
            allocatedTotal,
        }],
        subtotal: projectFinancials.subtotal || 0,
        discount: projectFinancials.allocatedDiscount || 0,
        shipping: projectFinancials.allocatedShipping || 0,
        tax: projectFinancials.allocatedTax || 0,
        total: allocatedTotal,
        totalHours: projectFinancials.totalHours || 0,
        ...(scaledPaymentSnapshot ? { paymentCurrencySnapshot: scaledPaymentSnapshot } : {}),
    };
};

const buildExportFileName = (prefix, startDate, endDate) => `${prefix}-${startDate}-to-${endDate}.csv`;

const MONTHLY_SUMMARY_EXPORT_COLUMNS = [
    { key: 'metric', header: 'Metric' },
    { key: 'value', header: 'Value' },
];

const TAX_EXPORT_COLUMNS = [
    { key: 'section', header: 'Section' },
    { key: 'label', header: 'Label' },
    { key: 'currency', header: 'Currency' },
    { key: 'grossAmount', header: 'Gross Amount' },
    { key: 'netAmount', header: 'Net Amount' },
    { key: 'taxAmount', header: 'Tax Amount' },
    { key: 'count', header: 'Count' },
];

const INVOICES_EXPORT_COLUMNS = [
    { key: 'invoiceNumber', header: 'Invoice Number' },
    { key: 'client', header: 'Client' },
    { key: 'business', header: 'Business' },
    { key: 'invoiceDate', header: 'Invoice Date' },
    { key: 'dueDate', header: 'Due Date' },
    { key: 'paidDate', header: 'Paid Date' },
    { key: 'canceledAt', header: 'Canceled At' },
    { key: 'cancellationReason', header: 'Cancellation Reason' },
    { key: 'status', header: 'Status' },
    { key: 'currency', header: 'Currency' },
    { key: 'subtotal', header: 'Subtotal' },
    { key: 'tax', header: 'Tax' },
    { key: 'total', header: 'Total' },
    { key: 'project', header: 'Project' },
];

const OUTSTANDING_EXPORT_COLUMNS = [
    { key: 'invoiceNumber', header: 'Invoice Number' },
    { key: 'client', header: 'Client' },
    { key: 'business', header: 'Business' },
    { key: 'project', header: 'Project' },
    { key: 'invoiceDate', header: 'Invoice Date' },
    { key: 'dueDate', header: 'Due Date' },
    { key: 'status', header: 'Status' },
    { key: 'daysOverdue', header: 'Days Overdue' },
    { key: 'currency', header: 'Currency' },
    { key: 'total', header: 'Total' },
];

const EXPENSES_EXPORT_COLUMNS = [
    { key: 'date', header: 'Date' },
    { key: 'paidDate', header: 'Paid Date' },
    { key: 'title', header: 'Title' },
    { key: 'supplier', header: 'Supplier' },
    { key: 'category', header: 'Category' },
    { key: 'business', header: 'Business' },
    { key: 'client', header: 'Client' },
    { key: 'project', header: 'Project' },
    { key: 'currency', header: 'Currency' },
    { key: 'amount', header: 'Amount' },
    { key: 'taxAmount', header: 'Tax Amount' },
    { key: 'paymentStatus', header: 'Payment Status' },
    { key: 'billingStatus', header: 'Billing Status' },
    { key: 'claimStatus', header: 'Claim Status' },
    { key: 'claimPeriod', header: 'Claim Period' },
];

const HOURS_EXPORT_COLUMNS = [
    { key: 'project', header: 'Project' },
    { key: 'client', header: 'Client' },
    { key: 'entries', header: 'Entries' },
    { key: 'totalHours', header: 'Total Hours' },
    { key: 'billableHours', header: 'Billable Hours' },
    { key: 'unbilledBillableHours', header: 'Unbilled Billable Hours' },
];

const TIME_ENTRIES_EXPORT_COLUMNS = [
    { key: 'date', header: 'Date' },
    { key: 'startTime', header: 'Start Time' },
    { key: 'endTime', header: 'End Time' },
    { key: 'task', header: 'Task' },
    { key: 'project', header: 'Project' },
    { key: 'client', header: 'Client' },
    { key: 'billable', header: 'Billable' },
    { key: 'durationHours', header: 'Duration Hours' },
    { key: 'billableHours', header: 'Billable Hours' },
    { key: 'billedInvoiceNumber', header: 'Billed Invoice Number' },
    { key: 'note', header: 'Note' },
];

const TO_INVOICE_EXPORT_COLUMNS = [
    { key: 'client', header: 'Client' },
    { key: 'project', header: 'Project' },
    { key: 'uninvoicedHours', header: 'Uninvoiced Hours' },
    { key: 'expenseCount', header: 'Expense Count' },
    { key: 'expenseAmount', header: 'Expense Amount' },
    { key: 'estimatedAmount', header: 'Estimated Amount' },
];

const REVIEW_CHECKLIST_EXPORT_COLUMNS = [
    { key: 'issue', header: 'Issue' },
    { key: 'scope', header: 'Scope' },
    { key: 'count', header: 'Count' },
];

const REPORT_FILTER_DEFAULTS = {
    businessId: 'all',
    clientId: 'all',
    projectId: 'all',
    categoryId: 'all',
    invoiceStatus: 'non-draft',
    expenseStatus: 'all',
    incomeDateBasis: 'invoice-date',
    expenseDateBasis: 'expense-date',
    currencyDisplayMode: 'preferred',
};

const buildSectionClassName = (isMobileLayout) => cn(isMobileLayout ? 'space-y-4' : 'space-y-5');

const buildBreakdownRows = ({
    items,
    getLabel,
    getAmount,
    getCurrency,
    convertToCurrency,
    currencyDisplayMode,
    preferredCurrency,
    limit = 5,
}) => {
    const grouped = items.reduce((map, item) => {
        const label = getLabel(item);
        const amount = getAmount(item);
        const currency = getCurrency(item);

        if (!label || !currency || !Number.isFinite(amount) || amount === 0) {
            return map;
        }

        const totals = map.get(label) || {};
        addCurrencyAmount(totals, currency, amount);
        map.set(label, totals);

        return map;
    }, new Map());

    return Array.from(grouped.entries())
        .sort(([, totalsA], [, totalsB]) => {
            return getCurrencyBreakdownSortTotal({ amountsByCurrency: totalsB, convertToCurrency })
                - getCurrencyBreakdownSortTotal({ amountsByCurrency: totalsA, convertToCurrency });
        })
        .slice(0, limit)
        .map(([label, amountsByCurrency]) => ({
            label,
            value: formatCurrencyBreakdown({
                amountsByCurrency,
                convertToCurrency,
                currencyDisplayMode,
                preferredCurrency,
            }),
        }));
};

function AdvancedReportsWorkspace({ onReadyChange = null }) {
    const isMobileLayout = useIsMobileLayout();
    const { urlParams, updateUrl } = useUrlState();
    const { showError, showSuccess } = useToast();
    const { invoices, isLoading: loadingInvoices } = useInvoices({ includeArchived: true });
    const {
        expenses,
        isLoading: loadingExpenses,
        markManyAsClaimed,
        markManyAsUnclaimed,
    } = useExpenses({ includeArchived: true });
    const { projects } = useProjects();
    const { clients } = useClients();
    const { businessInfos } = useBusinessInfos();
    const { businessBrandAssets } = useBusinessBrandAssets();
    const { allExpenseCategories } = useExpenseCategories();
    const {
        taxReturnPeriods,
        createTaxReturnPeriod,
    } = useTaxReturnPeriods();
    const { activeTasks, archivedTasks, isLoading: loadingTasks } = useTasks({ includeArchived: true });
    const [period, setPeriod] = useState(getDefaultReportPeriod);
    const [customRange] = useState(() => getDefaultCustomRange());
    const [customStart, setCustomStart] = useState(customRange.customStart);
    const [customEnd, setCustomEnd] = useState(customRange.customEnd);
    const [businessId, setBusinessId] = useState(REPORT_FILTER_DEFAULTS.businessId);
    const [clientId, setClientId] = useState(REPORT_FILTER_DEFAULTS.clientId);
    const [projectId, setProjectId] = useState(REPORT_FILTER_DEFAULTS.projectId);
    const [categoryId, setCategoryId] = useState(REPORT_FILTER_DEFAULTS.categoryId);
    const [invoiceStatus, setInvoiceStatus] = useState(REPORT_FILTER_DEFAULTS.invoiceStatus);
    const [expenseStatus, setExpenseStatus] = useState(REPORT_FILTER_DEFAULTS.expenseStatus);
    const [incomeDateBasis, setIncomeDateBasis] = useState(REPORT_FILTER_DEFAULTS.incomeDateBasis);
    const [expenseDateBasis, setExpenseDateBasis] = useState(REPORT_FILTER_DEFAULTS.expenseDateBasis);
    const [currencyDisplayMode, setCurrencyDisplayMode] = useState(REPORT_FILTER_DEFAULTS.currencyDisplayMode);
    const [selectedExpenseIds, setSelectedExpenseIds] = useState([]);
    const [isClaimDialogOpen, setIsClaimDialogOpen] = useState(false);
    const [trendWindowMonths, setTrendWindowMonths] = useState(6);

    const resolvedRange = useMemo(() => {
        return resolveReportDateRange({
            period,
            customStart,
            customEnd,
        });
    }, [period, customStart, customEnd]);
    const previousRange = useMemo(() => {
        return resolvePreviousReportDateRange({
            period,
            range: resolvedRange,
        });
    }, [period, resolvedRange]);
    const trendWindow = useMemo(() => {
        return resolveReportTrendMonths({
            range: resolvedRange,
            preferredWindowMonths: trendWindowMonths,
        });
    }, [resolvedRange, trendWindowMonths]);
    const [claimPeriodDraft, setClaimPeriodDraft] = useState(() => createTaxReturnPeriodDraft(resolvedRange));
    const [selectedTaxReturnPeriodId, setSelectedTaxReturnPeriodId] = useState(NEW_TAX_RETURN_PERIOD_VALUE);

    const reportReferenceDate = useMemo(() => {
        return endOfDay(parseStoredDate(resolvedRange.endDate) || new Date());
    }, [resolvedRange.endDate]);

    const {
        preferredCurrency,
        convertToCurrency,
        exchangeRatesError,
        missingExchangeRates,
    } = useCurrencyConversion({ projects, invoices, clients, expenses });

    const billingSourceRange = useMemo(() => {
        let startDate = startOfDay(parseStoredDate(resolvedRange.startDate) || new Date()).getTime();
        let endDate = endOfDay(parseStoredDate(resolvedRange.endDate) || new Date()).getTime();

        if (Number.isFinite(trendWindow.startTimestamp)) {
            startDate = Math.min(startDate, trendWindow.startTimestamp);
        }

        if (Number.isFinite(trendWindow.endTimestamp)) {
            endDate = Math.max(endDate, trendWindow.endTimestamp);
        }

        if (previousRange && Number.isFinite(previousRange.startTimestamp)) {
            startDate = Math.min(startDate, previousRange.startTimestamp);
        }

        invoices.forEach(invoice => {
            if (invoice.status === 'draft' || invoice.status === 'canceled' || invoice.billingSelectionSnapshot) return;
            const start = parseStoredDate(invoice.billingPeriodStart);
            const end = parseStoredDate(invoice.billingPeriodEnd);
            if (start && end) {
                startDate = Math.min(startDate, startOfDay(start).getTime());
                endDate = Math.max(endDate, endOfDay(end).getTime());
            }
        });
        return { startDate, endDate };
    }, [invoices, previousRange, resolvedRange.endDate, resolvedRange.startDate, trendWindow.endTimestamp, trendWindow.startTimestamp]);

    const {
        entries: timeEntries,
        isLoading: loadingTimeEntries,
        isLoadingMore: loadingHistoricalEntries,
    } = useTimeEntries(billingSourceRange);
    const loadingReportData = loadingInvoices
        || loadingExpenses
        || loadingTasks
        || loadingTimeEntries
        || loadingHistoricalEntries;
    const [hasCompletedInitialReady, setHasCompletedInitialReady] = useState(false);

    useEffect(() => {
        if (hasCompletedInitialReady || loadingReportData) {
            return;
        }

        const scheduleFrame = globalThis.requestAnimationFrame
            ? globalThis.requestAnimationFrame.bind(globalThis)
            : (callback) => window.setTimeout(callback, 16);
        const cancelFrame = globalThis.cancelAnimationFrame
            ? globalThis.cancelAnimationFrame.bind(globalThis)
            : (handle) => window.clearTimeout(handle);

        let secondFrameHandle = 0;
        let settleTimeoutHandle = 0;
        const firstFrameHandle = scheduleFrame(() => {
            secondFrameHandle = scheduleFrame(() => {
                settleTimeoutHandle = window.setTimeout(() => {
                    setHasCompletedInitialReady(true);
                }, REPORTS_LOADER_SETTLE_DELAY_MS);
            });
        });

        return () => {
            cancelFrame(firstFrameHandle);
            if (secondFrameHandle) {
                cancelFrame(secondFrameHandle);
            }
            if (settleTimeoutHandle) {
                window.clearTimeout(settleTimeoutHandle);
            }
        };
    }, [hasCompletedInitialReady, loadingReportData]);

    useEffect(() => {
        onReadyChange?.(hasCompletedInitialReady);
    }, [hasCompletedInitialReady, onReadyChange]);

    const allTasks = useMemo(() => [...activeTasks, ...archivedTasks], [activeTasks, archivedTasks]);
    const invoicesById = useMemo(() => new Map(invoices.map((invoice) => [invoice.id, invoice])), [invoices]);
    const tasksById = useMemo(() => new Map(allTasks.map((task) => [task.id, task])), [allTasks]);
    const projectsById = useMemo(() => new Map(projects.map((project) => [project.id, project])), [projects]);
    const clientsById = useMemo(() => new Map(clients.map((client) => [client.id, client])), [clients]);
    const businessInfosById = useMemo(() => new Map(businessInfos.map((businessInfo) => [businessInfo.id, businessInfo])), [businessInfos]);
    const expenseCategoriesById = useMemo(() => new Map(allExpenseCategories.map((category) => [category.id, category])), [allExpenseCategories]);
    const taxReturnPeriodsById = useMemo(() => new Map(taxReturnPeriods.map((period) => [period.id, period])), [taxReturnPeriods]);

    const activeTab = normalizeReportSection(urlParams.section);
    const activePrimaryTab = resolvePrimaryReportTab(activeTab);
    const activeSubTabs = getReportSubTabs(activeTab);
    const headerContent = REPORT_HEADER_CONTENT[activeTab] || REPORT_HEADER_CONTENT.overview;

    useEffect(() => {
        if (!urlParams.section) {
            updateUrl({ section: 'overview' });
        }
    }, [updateUrl, urlParams.section]);

    const handleSectionChange = (section) => {
        updateUrl({ section, create: null, tab: null });
    };

    const handlePrimaryTabChange = (primaryTabValue) => {
        if (primaryTabValue === activePrimaryTab) {
            return;
        }

        handleSectionChange(resolveDefaultSectionForPrimaryTab(primaryTabValue));
    };

    const handleResetFilters = () => {
        const defaultCustomRange = getDefaultCustomRange();

        setPeriod(getDefaultReportPeriod());
        setCustomStart(defaultCustomRange.customStart);
        setCustomEnd(defaultCustomRange.customEnd);
        setBusinessId(REPORT_FILTER_DEFAULTS.businessId);
        setClientId(REPORT_FILTER_DEFAULTS.clientId);
        setProjectId(REPORT_FILTER_DEFAULTS.projectId);
        setCategoryId(REPORT_FILTER_DEFAULTS.categoryId);
        setInvoiceStatus(REPORT_FILTER_DEFAULTS.invoiceStatus);
        setExpenseStatus(REPORT_FILTER_DEFAULTS.expenseStatus);
        setIncomeDateBasis(REPORT_FILTER_DEFAULTS.incomeDateBasis);
        setExpenseDateBasis(REPORT_FILTER_DEFAULTS.expenseDateBasis);
        setCurrencyDisplayMode(REPORT_FILTER_DEFAULTS.currencyDisplayMode);
        setSelectedExpenseIds([]);
    };

    const activeClients = useMemo(() => {
        return clients.filter((client) => !client.archived);
    }, [clients]);

    const activeProjects = useMemo(() => {
        return projects.filter((project) => !project.archived);
    }, [projects]);

    const availableProjects = useMemo(() => {
        if (clientId === 'all') {
            return activeProjects;
        }

        return activeProjects.filter((project) => project.preferredClientId === clientId);
    }, [activeProjects, clientId]);

    useEffect(() => {
        if (projectId !== 'all' && !availableProjects.some((project) => project.id === projectId)) {
            setProjectId('all');
        }
    }, [availableProjects, projectId]);

    useEffect(() => {
        setClaimPeriodDraft((current) => {
            if (isClaimDialogOpen) {
                return current;
            }

            return createTaxReturnPeriodDraft(resolvedRange);
        });
    }, [isClaimDialogOpen, resolvedRange]);

    const availableTaxReturnPeriods = useMemo(() => {
        return taxReturnPeriods.filter((taxReturnPeriod) => {
            if (businessId === 'all') {
                return true;
            }

            return (taxReturnPeriod.businessInfoId || '') === businessId;
        });
    }, [businessId, taxReturnPeriods]);

    const entityFilteredInvoices = useMemo(() => {
        return invoices.filter((invoice) => {
            if (businessId !== 'all' && (invoice.businessInfoId || '') !== businessId) {
                return false;
            }

            if (clientId !== 'all' && invoice.clientId !== clientId) {
                return false;
            }

            if (projectId !== 'all' && !invoiceBelongsToProject(invoice, projectId)) {
                return false;
            }

            if (!matchesInvoiceStatusFilter(invoice, invoiceStatus)) {
                return false;
            }

            return true;
        });
    }, [businessId, clientId, invoiceStatus, invoices, projectId]);

    const scopedEntityFilteredInvoices = useMemo(() => {
        if (projectId === 'all') {
            return entityFilteredInvoices;
        }

        return entityFilteredInvoices
            .map((invoice) => scopeInvoiceToProject(invoice, projectId, projectsById))
            .filter(Boolean);
    }, [entityFilteredInvoices, projectId, projectsById]);

    const financialScopedEntityFilteredInvoices = useMemo(() => {
        return scopedEntityFilteredInvoices.filter((invoice) => isInvoiceRevenueBearing(invoice));
    }, [scopedEntityFilteredInvoices]);

    const statementClientIds = useMemo(() => {
        return Array.from(new Set(
            financialScopedEntityFilteredInvoices
                .map((invoice) => invoice.clientId)
                .filter(Boolean)
        ));
    }, [financialScopedEntityFilteredInvoices]);

    const selectedStatementClientId = clientId !== 'all'
        ? clientId
        : (statementClientIds.length === 1 ? statementClientIds[0] : null);

    const statementClient = selectedStatementClientId ? clientsById.get(selectedStatementClientId) : null;

    const statementInvoices = useMemo(() => {
        if (!selectedStatementClientId) {
            return [];
        }

        return financialScopedEntityFilteredInvoices.filter((invoice) => invoice.clientId === selectedStatementClientId);
    }, [financialScopedEntityFilteredInvoices, selectedStatementClientId]);

    const filteredInvoices = useMemo(() => {
        return scopedEntityFilteredInvoices.filter((invoice) => {
            const dateValue = incomeDateBasis === 'paid-date'
                ? getInvoicePaymentDateString(invoice)
                : invoice.date;

            return matchesStoredDateRange(dateValue, resolvedRange.startDate, resolvedRange.endDate);
        });
    }, [incomeDateBasis, resolvedRange.endDate, resolvedRange.startDate, scopedEntityFilteredInvoices]);

    const financialFilteredInvoices = useMemo(() => {
        return filteredInvoices.filter((invoice) => isInvoiceRevenueBearing(invoice));
    }, [filteredInvoices]);

    const issuedInvoicesInRange = useMemo(() => {
        return financialScopedEntityFilteredInvoices.filter((invoice) => matchesStoredDateRange(invoice.date, resolvedRange.startDate, resolvedRange.endDate));
    }, [financialScopedEntityFilteredInvoices, resolvedRange.endDate, resolvedRange.startDate]);

    const paidInvoicesInRange = useMemo(() => {
        return financialScopedEntityFilteredInvoices.filter((invoice) => {
            if (!isInvoicePaid(invoice)) {
                return false;
            }

            return matchesStoredDateRange(getInvoicePaymentDateString(invoice), resolvedRange.startDate, resolvedRange.endDate);
        });
    }, [financialScopedEntityFilteredInvoices, resolvedRange.endDate, resolvedRange.startDate]);

    const outstandingInvoices = useMemo(() => {
        return financialScopedEntityFilteredInvoices.filter((invoice) => {
            if (!matchesInvoiceStatusFilter(invoice, 'unpaid')) {
                return false;
            }

            return invoice.date <= resolvedRange.endDate;
        });
    }, [financialScopedEntityFilteredInvoices, resolvedRange.endDate]);

    const overdueInvoices = useMemo(() => {
        return outstandingInvoices.filter((invoice) => isInvoiceOverdue(invoice, reportReferenceDate));
    }, [outstandingInvoices, reportReferenceDate]);

    const entityFilteredExpenses = useMemo(() => {
        return expenses.filter((expense) => {
            if (businessId !== 'all' && (expense.businessId || '') !== businessId) {
                return false;
            }

            if (clientId !== 'all' && (expense.clientId || '') !== clientId) {
                return false;
            }

            if (projectId !== 'all' && (expense.projectId || '') !== projectId) {
                return false;
            }

            if (categoryId !== 'all' && (expense.categoryId || '') !== categoryId) {
                return false;
            }

            if (expenseStatus === 'paid' && expense.paymentStatus !== 'paid') {
                return false;
            }

            if (expenseStatus === 'unpaid' && expense.paymentStatus !== 'unpaid') {
                return false;
            }

            const taxClaimStatus = getExpenseTaxClaimStatus(expense);
            if (expenseStatus === 'claimed' && taxClaimStatus !== 'claimed') {
                return false;
            }

            if (expenseStatus === 'unclaimed' && taxClaimStatus !== 'unclaimed') {
                return false;
            }

            if (expenseStatus === 'excluded' && taxClaimStatus !== 'excluded') {
                return false;
            }

            return true;
        });
    }, [businessId, categoryId, clientId, expenseStatus, expenses, projectId]);

    const filteredExpenses = useMemo(() => {
        return entityFilteredExpenses.filter((expense) => {
            const dateValue = expenseDateBasis === 'paid-date'
                ? expense.paidOn
                : expense.date;

            return matchesStoredDateRange(dateValue, resolvedRange.startDate, resolvedRange.endDate);
        });
    }, [entityFilteredExpenses, expenseDateBasis, resolvedRange.endDate, resolvedRange.startDate]);

    const previousFilteredExpenses = useMemo(() => {
        if (!previousRange) {
            return [];
        }

        return entityFilteredExpenses.filter((expense) => {
            const dateValue = expenseDateBasis === 'paid-date'
                ? expense.paidOn
                : expense.date;

            return matchesStoredDateRange(dateValue, previousRange.startDate, previousRange.endDate);
        });
    }, [entityFilteredExpenses, expenseDateBasis, previousRange]);

    const selectedExpenses = useMemo(() => {
        const selectedIds = new Set(selectedExpenseIds);
        return filteredExpenses.filter((expense) => selectedIds.has(expense.id));
    }, [filteredExpenses, selectedExpenseIds]);

    useEffect(() => {
        const visibleExpenseIds = new Set(filteredExpenses.map((expense) => expense.id));

        setSelectedExpenseIds((current) => {
            const next = current.filter((id) => visibleExpenseIds.has(id));

            if (next.length === current.length) {
                return current;
            }

            return next;
        });
    }, [filteredExpenses]);

    const toggleExpenseSelection = (expenseId, checked) => {
        setSelectedExpenseIds((current) => {
            if (checked) {
                return current.includes(expenseId) ? current : [...current, expenseId];
            }

            return current.filter((id) => id !== expenseId);
        });
    };

    const toggleAllExpensesSelection = (checked) => {
        setSelectedExpenseIds(checked ? filteredExpenses.map((expense) => expense.id) : []);
    };

    const selectedExpenseCount = selectedExpenses.length;
    const allFilteredExpensesSelected = filteredExpenses.length > 0 && selectedExpenseCount === filteredExpenses.length;

    const openClaimDialog = () => {
        if (selectedExpenseCount === 0) {
            showError('Select at least one expense to claim');
            return;
        }

        const matchingPeriod = availableTaxReturnPeriods.find((taxReturnPeriod) => {
            return taxReturnPeriod.startDate === resolvedRange.startDate
                && taxReturnPeriod.endDate === resolvedRange.endDate
                && (businessId === 'all' || (taxReturnPeriod.businessInfoId || '') === businessId);
        });

        setSelectedTaxReturnPeriodId(matchingPeriod?.id || NEW_TAX_RETURN_PERIOD_VALUE);
        setClaimPeriodDraft(createTaxReturnPeriodDraft(resolvedRange));
        setIsClaimDialogOpen(true);
    };

    const closeClaimDialog = () => {
        setIsClaimDialogOpen(false);
        setSelectedTaxReturnPeriodId(NEW_TAX_RETURN_PERIOD_VALUE);
        setClaimPeriodDraft(createTaxReturnPeriodDraft(resolvedRange));
    };

    const markSelectedExpensesAsClaimed = () => {
        if (selectedExpenseCount === 0) {
            showError('Select at least one expense to claim');
            return;
        }

        let taxReturnPeriodId = selectedTaxReturnPeriodId;

        if (taxReturnPeriodId === NEW_TAX_RETURN_PERIOD_VALUE) {
            const trimmedTitle = claimPeriodDraft.title.trim();

            if (!trimmedTitle) {
                showError('Tax return period title is required');
                return;
            }

            if (!claimPeriodDraft.startDate || !claimPeriodDraft.endDate) {
                showError('Tax return period dates are required');
                return;
            }

            if (claimPeriodDraft.endDate < claimPeriodDraft.startDate) {
                showError('Tax return period end date must be after the start date');
                return;
            }

            const createdTaxReturnPeriod = createTaxReturnPeriod({
                title: trimmedTitle,
                type: claimPeriodDraft.type,
                startDate: claimPeriodDraft.startDate,
                endDate: claimPeriodDraft.endDate,
                businessInfoId: businessId === 'all' ? null : businessId,
                status: 'draft',
                notes: claimPeriodDraft.notes.trim() || null,
            });

            taxReturnPeriodId = createdTaxReturnPeriod.id;
        }

        markManyAsClaimed(selectedExpenses.map((expense) => expense.id), taxReturnPeriodId);
        showSuccess(`${selectedExpenseCount} expense${selectedExpenseCount === 1 ? '' : 's'} marked as claimed`);
        setSelectedExpenseIds([]);
        closeClaimDialog();
    };

    const markSelectedExpensesAsUnclaimed = () => {
        if (selectedExpenseCount === 0) {
            showError('Select at least one expense to unclaim');
            return;
        }

        markManyAsUnclaimed(selectedExpenses.map((expense) => expense.id));
        showSuccess(`${selectedExpenseCount} expense${selectedExpenseCount === 1 ? '' : 's'} marked as unclaimed`);
        setSelectedExpenseIds([]);
    };

    const entityFilteredTimeEntries = useMemo(() => {
        return timeEntries
            .map((entry) => {
                const task = tasksById.get(entry.taskId);
                const project = task?.projectId ? projectsById.get(task.projectId) : null;
                const client = project?.preferredClientId ? clientsById.get(project.preferredClientId) : null;

                return {
                    ...entry,
                    task: task || null,
                    project: project || null,
                    client: client || null,
                };
            })
            .filter((entry) => {
                if (entry.source === 'invoice-adjustment') {
                    return false;
                }

                if (!entry.task) {
                    return false;
                }

                if (projectId !== 'all' && entry.project?.id !== projectId) {
                    return false;
                }

                if (clientId !== 'all' && entry.client?.id !== clientId) {
                    return false;
                }

                return true;
            });
    }, [clientId, clientsById, projectId, projectsById, tasksById, timeEntries]);

    const filteredTimeEntries = useMemo(() => {
        return entityFilteredTimeEntries.filter((entry) => {
            return isTimestampStartWithinStoredDateRange(
                entry.start,
                resolvedRange.startDate,
                resolvedRange.endDate,
            );
        });
    }, [entityFilteredTimeEntries, resolvedRange.endDate, resolvedRange.startDate]);

    const previousFilteredTimeEntries = useMemo(() => {
        if (!previousRange) {
            return [];
        }

        return entityFilteredTimeEntries.filter((entry) => {
            return isTimestampStartWithinStoredDateRange(
                entry.start,
                previousRange.startDate,
                previousRange.endDate,
            );
        });
    }, [entityFilteredTimeEntries, previousRange]);

    const workSummaryProjectIds = useMemo(() => {
        return Array.from(new Set(
            filteredTimeEntries
                .map((entry) => entry.project?.id)
                .filter(Boolean)
        ));
    }, [filteredTimeEntries]);

    const selectedWorkSummaryProjectId = projectId !== 'all'
        ? projectId
        : (workSummaryProjectIds.length === 1 ? workSummaryProjectIds[0] : null);

    const workSummaryProject = selectedWorkSummaryProjectId ? projectsById.get(selectedWorkSummaryProjectId) : null;
    const workSummaryClient = workSummaryProject?.preferredClientId ? clientsById.get(workSummaryProject.preferredClientId) : null;

    const workSummaryEntries = useMemo(() => {
        if (!selectedWorkSummaryProjectId) {
            return [];
        }

        return filteredTimeEntries.filter((entry) => entry.project?.id === selectedWorkSummaryProjectId);
    }, [filteredTimeEntries, selectedWorkSummaryProjectId]);

    const eligibleEntryIds = useMemo(() => new Set(getInvoiceEligibleTimeEntries({
        tasks: allTasks, timeEntries, invoices,
    }).map(entry => entry.id)), [allTasks, timeEntries, invoices]);

    const hoursRows = useMemo(() => {
        const grouped = new Map();

        filteredTimeEntries.forEach((entry) => {
            const projectKey = entry.project?.id || `task:${entry.task.id}`;
            const existing = grouped.get(projectKey) || {
                key: projectKey,
                projectTitle: entry.project?.title || entry.task.title || EMPTY_PROJECT,
                clientTitle: entry.client?.title || EMPTY_CLIENT,
                totalMs: 0,
                billableMs: 0,
                unbilledBillableMs: 0,
                entriesCount: 0,
            };

            const actualMs = Math.max(0, (entry.end || 0) - entry.start);
            const billableMs = isBillableTask(entry.task, entry.project, entry.client) ? getBillableDurationMs(entry) : 0;
            const unbilledBillableMs = eligibleEntryIds.has(entry.id) ? billableMs : 0;

            existing.totalMs += actualMs;
            existing.billableMs += billableMs;
            existing.unbilledBillableMs += unbilledBillableMs;
            existing.entriesCount += 1;

            grouped.set(projectKey, existing);
        });

        return Array.from(grouped.values()).sort((rowA, rowB) => rowB.totalMs - rowA.totalMs);
    }, [filteredTimeEntries, eligibleEntryIds]);

    const unbilledExpenseRows = useMemo(() => {
        return filteredExpenses.filter((expense) => expense.billable && expense.billingStatus === 'unbilled');
    }, [filteredExpenses]);

    const toInvoiceRows = useMemo(() => {
        const grouped = new Map();
        const eligibleTaskDurationsByProject = new Map();

        filteredTimeEntries.forEach((entry) => {
            if (!eligibleEntryIds.has(entry.id) || !isBillableTask(entry.task, entry.project, entry.client)) {
                return;
            }

            const projectKey = entry.project?.id || `task:${entry.task.id}`;
            const taskMap = eligibleTaskDurationsByProject.get(projectKey) || new Map();
            taskMap.set(entry.task.id, (taskMap.get(entry.task.id) || 0) + getBillableDurationMs(entry));
            eligibleTaskDurationsByProject.set(projectKey, taskMap);
        });

        hoursRows.forEach((row) => {
            const project = projectsById.get(row.key) || null;
            const client = project?.preferredClientId ? clientsById.get(project.preferredClientId) || null : null;
            const explicitProjectRate = typeof project?.hourlyRate === 'number' && Number.isFinite(project.hourlyRate)
                ? project.hourlyRate
                : null;
            const hourlyRate = project?.flatRate
                ? 0
                : (explicitProjectRate !== null ? explicitProjectRate : getClientHourlyRate(client));
            const projectCurrency = project ? getProjectCurrency(project, clients, preferredCurrency) : preferredCurrency;
            const taskDurations = eligibleTaskDurationsByProject.get(row.key) || new Map();

            let estimatedAmount = 0;

            if (project?.flatRate) {
                taskDurations.forEach((_durationMs, taskId) => {
                    const task = tasksById.get(taskId);
                    const flatAmount = typeof task?.estimatedFlatAmount === 'number' && Number.isFinite(task.estimatedFlatAmount)
                        ? task.estimatedFlatAmount
                        : 0;
                    if (flatAmount > 0 && !task?.quotedAmountBilling?.invoiceId) {
                        estimatedAmount = roundMinorUnits(estimatedAmount + flatAmount);
                    }
                });
            } else if (hourlyRate > 0) {
                taskDurations.forEach((durationMs) => {
                    const taskHours = getCanonicalInvoiceHours(durationMs);
                    estimatedAmount = roundMinorUnits(estimatedAmount + roundMinorUnits(taskHours * hourlyRate));
                });
            }

            const estimatedAmountsByCurrency = {};
            addCurrencyAmount(estimatedAmountsByCurrency, projectCurrency, estimatedAmount);

            grouped.set(row.key, {
                key: row.key,
                clientTitle: row.clientTitle,
                projectTitle: row.projectTitle,
                uninvoicedHoursMs: row.unbilledBillableMs,
                expenseAmountsByCurrency: {},
                expenseCount: 0,
                estimatedAmountsByCurrency,
                hourlyRate,
            });
        });

        unbilledExpenseRows.forEach((expense) => {
            const key = expense.projectId || `expense-client:${expense.clientId || 'none'}`;
            const current = grouped.get(key) || {
                key,
                clientTitle: expense.clientId ? (clientsById.get(expense.clientId)?.title || EMPTY_CLIENT) : EMPTY_CLIENT,
                projectTitle: expense.projectId ? (projectsById.get(expense.projectId)?.title || EMPTY_PROJECT) : EMPTY_PROJECT,
                uninvoicedHoursMs: 0,
                expenseAmountsByCurrency: {},
                expenseCount: 0,
                estimatedAmountsByCurrency: {},
                hourlyRate: 0,
            };

            addCurrencyAmount(current.expenseAmountsByCurrency, expense.currency || preferredCurrency, expense.amount || 0);
            current.expenseCount += 1;
            grouped.set(key, current);
        });

        return Array.from(grouped.values())
            .map((row) => ({
                ...row,
                totalAmountsByCurrency: addCurrencyTotals(row.estimatedAmountsByCurrency, row.expenseAmountsByCurrency),
            }))
            .filter((row) => row.uninvoicedHoursMs > 0 || Object.keys(row.expenseAmountsByCurrency).length > 0)
            .sort((rowA, rowB) => {
                return getCurrencyBreakdownSortTotal({ amountsByCurrency: rowB.totalAmountsByCurrency, convertToCurrency })
                    - getCurrencyBreakdownSortTotal({ amountsByCurrency: rowA.totalAmountsByCurrency, convertToCurrency });
            });
    }, [clients, clientsById, convertToCurrency, eligibleEntryIds, filteredTimeEntries, hoursRows, preferredCurrency, projectsById, tasksById, unbilledExpenseRows]);

    const missingDataReviewCount = useMemo(() => {
        let count = 0;

        count += financialFilteredInvoices.filter((invoice) => !invoice.businessInfoId).length;
        count += financialFilteredInvoices.filter((invoice) => {
            const client = clientsById.get(invoice.clientId);
            return client && !client.country;
        }).length;
        count += filteredExpenses.filter((expense) => !expense.isTaxExempt && !expense.taxLabel && typeof expense.taxRate !== 'number').length;

        return count;
    }, [clientsById, filteredExpenses, financialFilteredInvoices]);

    const metadataReviewRows = useMemo(() => {
        return [
            {
                label: 'Invoices without business profile',
                count: financialFilteredInvoices.filter((invoice) => !invoice.businessInfoId).length,
            },
            {
                label: 'Invoices without client country',
                count: financialFilteredInvoices.filter((invoice) => {
                    const client = clientsById.get(invoice.clientId);
                    return client && !client.country;
                }).length,
            },
            {
                label: 'Expenses missing tax metadata',
                count: filteredExpenses.filter((expense) => !expense.isTaxExempt && !expense.taxLabel && typeof expense.taxRate !== 'number').length,
            },
        ].filter((row) => row.count > 0);
    }, [clientsById, filteredExpenses, financialFilteredInvoices]);

    const revenueIssuedByCurrency = useMemo(() => {
        return sumInvoiceReportAmountsByCurrency(issuedInvoicesInRange, preferredCurrency);
    }, [issuedInvoicesInRange, preferredCurrency]);

    const revenuePaidByCurrency = useMemo(() => {
        return sumInvoiceReportAmountsByCurrency(paidInvoicesInRange, preferredCurrency);
    }, [paidInvoicesInRange, preferredCurrency]);

    const outstandingByCurrency = useMemo(() => {
        return sumAmountsByCurrency(outstandingInvoices, (invoice) => invoice.currency || preferredCurrency, (invoice) => getInvoiceTotal(invoice));
    }, [outstandingInvoices, preferredCurrency]);

    const overdueByCurrency = useMemo(() => {
        return sumAmountsByCurrency(overdueInvoices, (invoice) => invoice.currency || preferredCurrency, (invoice) => getInvoiceTotal(invoice));
    }, [overdueInvoices, preferredCurrency]);

    const outputTaxByCurrency = useMemo(() => {
        return sumAmountsByCurrency(issuedInvoicesInRange, (invoice) => invoice.currency || preferredCurrency, (invoice) => invoice.tax || 0);
    }, [issuedInvoicesInRange, preferredCurrency]);

    const expensesByCurrency = useMemo(() => {
        return sumExpenseReportAmountsByCurrency(filteredExpenses, preferredCurrency);
    }, [filteredExpenses, preferredCurrency]);

    const inputTaxByCurrency = useMemo(() => {
        return sumAmountsByCurrency(
            filteredExpenses.filter((expense) => getExpenseTaxClaimStatus(expense) !== 'excluded'),
            (expense) => expense.currency || preferredCurrency,
            (expense) => getExpenseTaxAmount(expense)
        );
    }, [filteredExpenses, preferredCurrency]);

    const totalHoursMs = useMemo(() => filteredTimeEntries.reduce((sum, entry) => sum + Math.max(0, (entry.end || 0) - entry.start), 0), [filteredTimeEntries]);
    const billableHoursMs = useMemo(() => filteredTimeEntries.reduce((sum, entry) => sum + (isBillableTask(entry.task, entry.project, entry.client) ? getBillableDurationMs(entry) : 0), 0), [filteredTimeEntries]);
    const totalUninvoicedHoursMs = useMemo(() => toInvoiceRows.reduce((sum, row) => sum + row.uninvoicedHoursMs, 0), [toInvoiceRows]);
    const totalUninvoicedExpenseByCurrency = useMemo(() => {
        return addCurrencyTotals(...toInvoiceRows.map((row) => row.expenseAmountsByCurrency));
    }, [toInvoiceRows]);
    const totalUninvoicedEstimatedByCurrency = useMemo(() => {
        return addCurrencyTotals(...toInvoiceRows.map((row) => row.estimatedAmountsByCurrency));
    }, [toInvoiceRows]);
    const totalUninvoicedValueByCurrency = useMemo(() => {
        return addCurrencyTotals(totalUninvoicedExpenseByCurrency, totalUninvoicedEstimatedByCurrency);
    }, [totalUninvoicedEstimatedByCurrency, totalUninvoicedExpenseByCurrency]);
    const monthlyEstimatedProfitByCurrency = useMemo(() => {
        return subtractCurrencyTotals(revenuePaidByCurrency, expensesByCurrency);
    }, [expensesByCurrency, revenuePaidByCurrency]);
    const monthlyEstimatedVatPositionByCurrency = useMemo(() => {
        return subtractCurrencyTotals(outputTaxByCurrency, inputTaxByCurrency);
    }, [inputTaxByCurrency, outputTaxByCurrency]);

    const topClientBreakdown = useMemo(() => {
        return buildBreakdownRows({
            items: financialFilteredInvoices,
            getLabel: (invoice) => clientsById.get(invoice.clientId)?.title || EMPTY_CLIENT,
            getAmount: (invoice) => {
                return getInvoiceReportAmount(invoice, preferredCurrency).amount;
            },
            getCurrency: (invoice) => {
                return getInvoiceReportAmount(invoice, preferredCurrency).currency;
            },
            convertToCurrency,
            currencyDisplayMode,
            preferredCurrency,
        });
    }, [clientsById, convertToCurrency, currencyDisplayMode, financialFilteredInvoices, preferredCurrency]);

    const topProjectBreakdown = useMemo(() => {
        const projectRevenueRows = projectId === 'all'
            ? financialFilteredInvoices.flatMap((invoice) => {
                const breakdowns = getInvoiceProjectRevenueBreakdown(invoice);

                if (breakdowns.length === 0) {
                    const invoiceAmount = getInvoiceReportAmount(invoice, preferredCurrency);

                    return [{
                        projectTitle: getInvoiceProjectTitle(invoice, projectsById) || EMPTY_PROJECT,
                        amount: invoiceAmount.amount,
                        currency: invoiceAmount.currency,
                    }];
                }

                return breakdowns.map((breakdown) => ({
                    projectTitle: breakdown.projectTitle || projectsById.get(breakdown.projectId)?.title || EMPTY_PROJECT,
                    ...getInvoiceReportAmount(invoice, preferredCurrency, breakdown.allocatedTotal || 0),
                }));
            })
            : financialFilteredInvoices.map((invoice) => {
                const invoiceAmount = getInvoiceReportAmount(invoice, preferredCurrency);

                return {
                    projectTitle: getInvoiceProjectTitle(invoice, projectsById) || EMPTY_PROJECT,
                    amount: invoiceAmount.amount,
                    currency: invoiceAmount.currency,
                };
            });

        return buildBreakdownRows({
            items: projectRevenueRows,
            getLabel: (row) => row.projectTitle || EMPTY_PROJECT,
            getAmount: (row) => row.amount || 0,
            getCurrency: (row) => row.currency || preferredCurrency,
            convertToCurrency,
            currencyDisplayMode,
            preferredCurrency,
        });
    }, [convertToCurrency, currencyDisplayMode, financialFilteredInvoices, preferredCurrency, projectId, projectsById]);

    const topExpenseCategoryBreakdown = useMemo(() => {
        return buildBreakdownRows({
            items: filteredExpenses,
            getLabel: (expense) => expense.categoryId ? (expenseCategoriesById.get(expense.categoryId)?.name || EMPTY_CATEGORY) : EMPTY_CATEGORY,
            getAmount: (expense) => getExpenseReportAmount(expense, preferredCurrency).amount,
            getCurrency: (expense) => getExpenseReportAmount(expense, preferredCurrency).currency,
            convertToCurrency,
            currencyDisplayMode,
            preferredCurrency,
        });
    }, [convertToCurrency, currencyDisplayMode, expenseCategoriesById, filteredExpenses, preferredCurrency]);

    const monthlySummaryRows = useMemo(() => {
        return [
            { metric: 'Period', value: getDateRangeLabel(resolvedRange) },
            { metric: 'Revenue Issued', value: formatCurrencyBreakdown({ amountsByCurrency: revenueIssuedByCurrency, convertToCurrency, currencyDisplayMode, preferredCurrency }), sensitive: true },
            { metric: 'Payments Received', value: formatCurrencyBreakdown({ amountsByCurrency: revenuePaidByCurrency, convertToCurrency, currencyDisplayMode, preferredCurrency }), sensitive: true },
            { metric: 'Expenses', value: formatCurrencyBreakdown({ amountsByCurrency: expensesByCurrency, convertToCurrency, currencyDisplayMode, preferredCurrency }), sensitive: true },
            { metric: 'Output Tax', value: formatCurrencyBreakdown({ amountsByCurrency: outputTaxByCurrency, convertToCurrency, currencyDisplayMode, preferredCurrency }), sensitive: true },
            { metric: 'Input Tax', value: formatCurrencyBreakdown({ amountsByCurrency: inputTaxByCurrency, convertToCurrency, currencyDisplayMode, preferredCurrency }), sensitive: true },
            { metric: 'Estimated VAT Position', value: formatCurrencyBreakdown({ amountsByCurrency: monthlyEstimatedVatPositionByCurrency, convertToCurrency, currencyDisplayMode, preferredCurrency }), sensitive: true },
            { metric: 'Estimated Profit', value: formatCurrencyBreakdown({ amountsByCurrency: monthlyEstimatedProfitByCurrency, convertToCurrency, currencyDisplayMode, preferredCurrency }), sensitive: true },
            { metric: 'Hours Worked', value: formatDuration(totalHoursMs) },
            { metric: 'Billable Utilization', value: formatPercent(totalHoursMs > 0 ? (billableHoursMs / totalHoursMs) * 100 : 0) },
            { metric: 'Outstanding Invoices', value: `${outstandingInvoices.length}` },
            { metric: 'Overdue Invoices', value: `${overdueInvoices.length}` },
        ];
    }, [
        billableHoursMs,
        convertToCurrency,
        currencyDisplayMode,
        expensesByCurrency,
        inputTaxByCurrency,
        monthlyEstimatedProfitByCurrency,
        monthlyEstimatedVatPositionByCurrency,
        overdueInvoices.length,
        outstandingInvoices.length,
        outputTaxByCurrency,
        preferredCurrency,
        resolvedRange,
        revenueIssuedByCurrency,
        revenuePaidByCurrency,
        totalHoursMs,
    ]);

    const vatSummary = useMemo(() => {
        return buildVatReportSummary({
            invoices: financialFilteredInvoices,
            expenses: filteredExpenses,
            clientsById,
            businessInfosById,
        });
    }, [businessInfosById, clientsById, filteredExpenses, financialFilteredInvoices]);

    const vatReviewItems = useMemo(() => {
        return [
            {
                key: 'missingInvoiceBusinessInfo',
                label: 'Invoices without business profile',
                count: vatSummary.needsReview.missingInvoiceBusinessInfo,
            },
            {
                key: 'missingClientCountry',
                label: 'Invoices without client country',
                count: vatSummary.needsReview.missingClientCountry,
            },
            {
                key: 'missingExpenseTaxMetadata',
                label: 'Expenses without tax metadata',
                count: vatSummary.needsReview.missingExpenseTaxMetadata,
            },
            {
                key: 'needsReviewSalesBuckets',
                label: 'Sales bucketed as needs review',
                count: vatSummary.needsReview.needsReviewSalesBuckets,
            },
            {
                key: 'needsReviewExpenseBuckets',
                label: 'Expense buckets marked needs review',
                count: vatSummary.needsReview.needsReviewExpenseBuckets,
            },
        ].filter((item) => item.count > 0);
    }, [vatSummary.needsReview]);

    const previousPaidInvoicesInRange = useMemo(() => {
        if (!previousRange) {
            return [];
        }

        return financialScopedEntityFilteredInvoices.filter((invoice) => {
            if (!isInvoicePaid(invoice)) {
                return false;
            }

            return matchesStoredDateRange(getInvoicePaymentDateString(invoice), previousRange.startDate, previousRange.endDate);
        });
    }, [financialScopedEntityFilteredInvoices, previousRange]);

    const previousReceivedByCurrency = useMemo(() => {
        return sumInvoiceReportAmountsByCurrency(previousPaidInvoicesInRange, preferredCurrency);
    }, [preferredCurrency, previousPaidInvoicesInRange]);

    const previousExpensesByCurrency = useMemo(() => {
        return sumExpenseReportAmountsByCurrency(previousFilteredExpenses, preferredCurrency);
    }, [preferredCurrency, previousFilteredExpenses]);

    const previousTotalHoursMs = useMemo(() => {
        return previousFilteredTimeEntries.reduce((sum, entry) => sum + Math.max(0, (entry.end || 0) - entry.start), 0);
    }, [previousFilteredTimeEntries]);

    const cashflowSeries = useMemo(() => {
        return buildMonthlyCashflowSeries({
            months: trendWindow.months,
            invoices: financialScopedEntityFilteredInvoices,
            expenses: entityFilteredExpenses,
            expenseDateBasis,
            convertToCurrency,
            currencyDisplayMode,
            preferredCurrency,
        });
    }, [
        convertToCurrency,
        currencyDisplayMode,
        entityFilteredExpenses,
        expenseDateBasis,
        financialScopedEntityFilteredInvoices,
        preferredCurrency,
        trendWindow.months,
    ]);

    const hoursSeries = useMemo(() => {
        return buildMonthlyHoursSeries({
            months: trendWindow.months,
            timeEntries: entityFilteredTimeEntries,
        });
    }, [entityFilteredTimeEntries, trendWindow.months]);

    const rankedBreakdowns = useMemo(() => {
        const clientItems = buildRankedShareItems({
            items: financialFilteredInvoices,
            getId: (invoice) => invoice.clientId || EMPTY_CLIENT,
            getLabel: (invoice) => clientsById.get(invoice.clientId)?.title || EMPTY_CLIENT,
            getAmount: (invoice) => getInvoiceReportAmount(invoice, preferredCurrency).amount,
            getCurrency: (invoice) => getInvoiceReportAmount(invoice, preferredCurrency).currency,
            convertToCurrency,
            currencyDisplayMode,
            preferredCurrency,
        });

        const projectRevenueItems = projectId === 'all'
            ? financialFilteredInvoices.flatMap((invoice) => {
                const breakdowns = getInvoiceProjectRevenueBreakdown(invoice);

                if (breakdowns.length === 0) {
                    const invoiceAmount = getInvoiceReportAmount(invoice, preferredCurrency);

                    return [{
                        id: invoice.projectId || EMPTY_PROJECT,
                        title: getInvoiceProjectTitle(invoice, projectsById) || EMPTY_PROJECT,
                        amount: invoiceAmount.amount,
                        currency: invoiceAmount.currency,
                    }];
                }

                return breakdowns.map((breakdown) => ({
                    id: breakdown.projectId || breakdown.projectTitle || EMPTY_PROJECT,
                    title: breakdown.projectTitle || projectsById.get(breakdown.projectId)?.title || EMPTY_PROJECT,
                    ...getInvoiceReportAmount(invoice, preferredCurrency, breakdown.allocatedTotal || 0),
                }));
            })
            : financialFilteredInvoices.map((invoice) => {
                const invoiceAmount = getInvoiceReportAmount(invoice, preferredCurrency);

                return {
                    id: invoice.projectId || EMPTY_PROJECT,
                    title: getInvoiceProjectTitle(invoice, projectsById) || EMPTY_PROJECT,
                    amount: invoiceAmount.amount,
                    currency: invoiceAmount.currency,
                };
            });

        const projectItems = buildRankedShareItems({
            items: projectRevenueItems,
            getId: (row) => row.id,
            getLabel: (row) => row.title,
            getAmount: (row) => row.amount || 0,
            getCurrency: (row) => row.currency || preferredCurrency,
            convertToCurrency,
            currencyDisplayMode,
            preferredCurrency,
        });

        const expenseItems = buildRankedShareItems({
            items: filteredExpenses,
            getId: (expense) => expense.categoryId || EMPTY_CATEGORY,
            getLabel: (expense) => expense.categoryId ? (expenseCategoriesById.get(expense.categoryId)?.name || EMPTY_CATEGORY) : EMPTY_CATEGORY,
            getColor: (expense) => expense.categoryId ? getExpenseCategoryColor(expenseCategoriesById.get(expense.categoryId)) : null,
            getAmount: (expense) => getExpenseReportAmount(expense, preferredCurrency).amount,
            getCurrency: (expense) => getExpenseReportAmount(expense, preferredCurrency).currency,
            convertToCurrency,
            currencyDisplayMode,
            preferredCurrency,
        });

        return {
            clients: clientItems,
            projects: projectItems,
            expenses: expenseItems,
        };
    }, [
        clientsById,
        convertToCurrency,
        currencyDisplayMode,
        expenseCategoriesById,
        filteredExpenses,
        financialFilteredInvoices,
        preferredCurrency,
        projectId,
        projectsById,
    ]);

    const overviewKpis = useMemo(() => {
        const utilization = totalHoursMs > 0 ? Math.round((billableHoursMs / totalHoursMs) * 100) : 0;
        const comparisonLabel = previousRange?.label || 'vs prior period';
        const issuedDisplay = formatCurrencyBreakdown({
            amountsByCurrency: revenueIssuedByCurrency,
            convertToCurrency,
            currencyDisplayMode,
            preferredCurrency,
        });
        const profitDisplay = formatCurrencyBreakdown({
            amountsByCurrency: monthlyEstimatedProfitByCurrency,
            convertToCurrency,
            currencyDisplayMode,
            preferredCurrency,
        });
        const overdueDisplay = formatCurrencyBreakdown({
            amountsByCurrency: overdueByCurrency,
            convertToCurrency,
            currencyDisplayMode,
            preferredCurrency,
        });

        return {
            received: {
                value: renderSensitiveValue(formatCurrencyBreakdown({
                    amountsByCurrency: revenuePaidByCurrency,
                    convertToCurrency,
                    currencyDisplayMode,
                    preferredCurrency,
                })),
                delta: buildComparisonDelta({
                    currentByCurrency: revenuePaidByCurrency,
                    previousByCurrency: previousReceivedByCurrency,
                    convertToCurrency,
                    currencyDisplayMode,
                    preferredCurrency,
                    comparisonLabel,
                }),
                subtitle: (
                    <>
                        {pluralize(paidInvoicesInRange.length, 'invoice')} paid
                        {' · Issued '}
                        {renderSensitiveValue(issuedDisplay)}
                    </>
                ),
            },
            expenses: {
                value: renderSensitiveValue(formatCurrencyBreakdown({
                    amountsByCurrency: expensesByCurrency,
                    convertToCurrency,
                    currencyDisplayMode,
                    preferredCurrency,
                })),
                delta: buildComparisonDelta({
                    currentByCurrency: expensesByCurrency,
                    previousByCurrency: previousExpensesByCurrency,
                    convertToCurrency,
                    currencyDisplayMode,
                    preferredCurrency,
                    comparisonLabel,
                }),
                subtitle: (
                    <>
                        {pluralize(filteredExpenses.length, 'expense')}
                        {' · Profit '}
                        {renderSensitiveValue(profitDisplay)}
                    </>
                ),
            },
            outstanding: {
                value: renderSensitiveValue(formatCurrencyBreakdown({
                    amountsByCurrency: outstandingByCurrency,
                    convertToCurrency,
                    currencyDisplayMode,
                    preferredCurrency,
                })),
                hasOverdue: overdueInvoices.length > 0,
                overdueLine: overdueInvoices.length > 0
                    ? (
                        <>
                            {renderSensitiveValue(overdueDisplay)} overdue ({pluralize(overdueInvoices.length, 'invoice')})
                        </>
                    )
                    : 'No overdue invoices',
                subtitle: `${pluralize(outstandingInvoices.length, 'open invoice')}`,
            },
            hoursWorked: {
                value: formatDuration(totalHoursMs),
                utilizationPercent: utilization,
                delta: buildDurationDelta({
                    currentMs: totalHoursMs,
                    previousMs: previousTotalHoursMs,
                    comparisonLabel,
                }),
                subtitle: `${formatDuration(billableHoursMs)} billable · ${utilization}% utilization`,
            },
        };
    }, [
        billableHoursMs,
        convertToCurrency,
        currencyDisplayMode,
        expensesByCurrency,
        filteredExpenses.length,
        monthlyEstimatedProfitByCurrency,
        outstandingByCurrency,
        outstandingInvoices.length,
        overdueByCurrency,
        overdueInvoices.length,
        paidInvoicesInRange.length,
        preferredCurrency,
        previousExpensesByCurrency,
        previousRange?.label,
        previousReceivedByCurrency,
        previousTotalHoursMs,
        revenueIssuedByCurrency,
        revenuePaidByCurrency,
        totalHoursMs,
    ]);

    const overviewSnapshotCards = useMemo(() => {
        const uninvoicedValueDisplay = formatCurrencyBreakdown({
            amountsByCurrency: totalUninvoicedValueByCurrency,
            convertToCurrency,
            currencyDisplayMode,
            preferredCurrency,
        });
        const netVatDisplay = formatCurrencyBreakdown({
            amountsByCurrency: monthlyEstimatedVatPositionByCurrency,
            convertToCurrency,
            currencyDisplayMode,
            preferredCurrency,
        });

        return [
            {
                title: 'Issued',
                value: renderSensitiveValue(formatCurrencyBreakdown({
                    amountsByCurrency: revenueIssuedByCurrency,
                    convertToCurrency,
                    currencyDisplayMode,
                    preferredCurrency,
                })),
                subtitle: `${pluralize(issuedInvoicesInRange.length, 'invoice')} issued`,
                section: 'invoices',
            },
            {
                title: 'Estimated Profit',
                value: renderSensitiveValue(formatCurrencyBreakdown({
                    amountsByCurrency: monthlyEstimatedProfitByCurrency,
                    convertToCurrency,
                    currencyDisplayMode,
                    preferredCurrency,
                })),
                subtitle: 'Paid revenue minus filtered expenses',
                section: 'monthly',
            },
            {
                title: 'Output Tax',
                value: renderSensitiveValue(formatCurrencyBreakdown({
                    amountsByCurrency: outputTaxByCurrency,
                    convertToCurrency,
                    currencyDisplayMode,
                    preferredCurrency,
                })),
                subtitle: (
                    <>
                        Net VAT {renderSensitiveValue(netVatDisplay)}
                    </>
                ),
                section: 'tax',
            },
            {
                title: 'Uninvoiced Work',
                value: formatDuration(totalUninvoicedHoursMs),
                subtitle: (
                    <>
                        {pluralize(toInvoiceRows.length, 'group')}
                        {' · '}
                        {renderSensitiveValue(uninvoicedValueDisplay)}
                    </>
                ),
                section: 'to-invoice',
            },
        ];
    }, [
        convertToCurrency,
        currencyDisplayMode,
        issuedInvoicesInRange.length,
        monthlyEstimatedProfitByCurrency,
        monthlyEstimatedVatPositionByCurrency,
        outputTaxByCurrency,
        preferredCurrency,
        revenueIssuedByCurrency,
        toInvoiceRows.length,
        totalUninvoicedHoursMs,
        totalUninvoicedValueByCurrency,
    ]);

    const vatVisualComparison = useMemo(() => {
        return buildVatVisualComparison({
            outputTaxByCurrency: vatSummary.totalsByCurrency.outputTax,
            inputTaxByCurrency: vatSummary.totalsByCurrency.inputTax,
            netVatByCurrency: vatSummary.totalsByCurrency.netVat,
            convertToCurrency,
            currencyDisplayMode,
            preferredCurrency,
        });
    }, [
        convertToCurrency,
        currencyDisplayMode,
        preferredCurrency,
        vatSummary.totalsByCurrency.inputTax,
        vatSummary.totalsByCurrency.netVat,
        vatSummary.totalsByCurrency.outputTax,
    ]);

    const shouldShowBusinessFilterNotice = businessId !== 'all';

    const invoicesExportRows = useMemo(() => {
        return filteredInvoices.map((invoice) => ({
            invoiceNumber: invoice.invoiceNumber,
            client: clientsById.get(invoice.clientId)?.title || EMPTY_CLIENT,
            business: invoice.businessInfoId ? (businessInfosById.get(invoice.businessInfoId)?.businessName || businessInfosById.get(invoice.businessInfoId)?.name || businessInfosById.get(invoice.businessInfoId)?.title || EMPTY_BUSINESS) : EMPTY_BUSINESS,
            invoiceDate: invoice.date,
            dueDate: invoice.dueDate || '',
            paidDate: getInvoicePaymentDateString(invoice) || '',
            canceledAt: invoice.canceledAt ? toDisplayDate(invoice.canceledAt, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '',
            cancellationReason: invoice.cancellationReason || '',
            status: getInvoiceStatus(invoice),
            currency: invoice.currency || preferredCurrency,
            subtotal: invoice.subtotal || 0,
            tax: invoice.tax || 0,
            total: getInvoiceTotal(invoice),
            project: getInvoiceProjectTitle(invoice, projectsById) || EMPTY_PROJECT,
        }));
    }, [businessInfosById, clientsById, filteredInvoices, preferredCurrency, projectsById]);

    const invoiceRegisterSummary = useMemo(() => {
        return buildInvoiceRegisterSummary({
            invoices: filteredInvoices,
            clientsById,
            businessInfosById,
            preferredCurrency,
        });
    }, [businessInfosById, clientsById, filteredInvoices, preferredCurrency]);

    const invoiceRegisterSummarySections = useMemo(() => {
        const buildAmountLabel = (row) => {
            return `${row.count} invoices • ${formatCurrencyBreakdown({
                amountsByCurrency: row.totalByCurrency,
                convertToCurrency,
                currencyDisplayMode,
                preferredCurrency,
            })}`;
        };

        return [
            {
                title: 'By status',
                rows: invoiceRegisterSummary.totalsByStatus.map((row) => ({
                    label: row.label,
                    value: buildAmountLabel(row),
                })),
            },
            {
                title: 'By client',
                rows: invoiceRegisterSummary.totalsByClient.slice(0, 5).map((row) => ({
                    label: row.label,
                    value: buildAmountLabel(row),
                })),
            },
            {
                title: 'By business',
                rows: invoiceRegisterSummary.totalsByBusiness.slice(0, 5).map((row) => ({
                    label: row.label,
                    value: buildAmountLabel(row),
                })),
            },
            {
                title: 'By currency',
                rows: invoiceRegisterSummary.totalsByCurrency.map((row) => ({
                    label: row.currency,
                    value: `${row.count} invoices • ${formatCurrency(row.total, row.currency)}`,
                })),
            },
        ].filter((section) => section.rows.length > 0);
    }, [
        convertToCurrency,
        currencyDisplayMode,
        invoiceRegisterSummary.totalsByBusiness,
        invoiceRegisterSummary.totalsByClient,
        invoiceRegisterSummary.totalsByCurrency,
        invoiceRegisterSummary.totalsByStatus,
        preferredCurrency,
    ]);

    const expensesExportRows = useMemo(() => {
        return filteredExpenses.map((expense) => ({
            date: expense.date,
            paidDate: expense.paidOn || '',
            title: expense.title,
            supplier: expense.supplierName || '',
            category: expense.categoryId ? (expenseCategoriesById.get(expense.categoryId)?.name || EMPTY_CATEGORY) : EMPTY_CATEGORY,
            business: expense.businessId ? (businessInfosById.get(expense.businessId)?.businessName || businessInfosById.get(expense.businessId)?.name || businessInfosById.get(expense.businessId)?.title || EMPTY_BUSINESS) : EMPTY_BUSINESS,
            client: expense.clientId ? (clientsById.get(expense.clientId)?.title || EMPTY_CLIENT) : EMPTY_CLIENT,
            project: expense.projectId ? (projectsById.get(expense.projectId)?.title || EMPTY_PROJECT) : EMPTY_PROJECT,
            currency: expense.currency || preferredCurrency,
            amount: expense.amount || 0,
            taxAmount: getExpenseTaxAmount(expense),
            paymentStatus: expense.paymentStatus,
            billingStatus: expense.billingStatus,
            claimStatus: getExpenseTaxClaimStatusLabel(getExpenseTaxClaimStatus(expense)),
            claimPeriod: expense.taxClaimPeriodId ? (taxReturnPeriodsById.get(expense.taxClaimPeriodId)?.title || 'Unknown period') : '',
        }));
    }, [businessInfosById, clientsById, expenseCategoriesById, filteredExpenses, preferredCurrency, projectsById, taxReturnPeriodsById]);

    const hoursExportRows = useMemo(() => {
        return hoursRows.map((row) => ({
            project: row.projectTitle,
            client: row.clientTitle,
            entries: row.entriesCount,
            totalHours: (row.totalMs / (1000 * 60 * 60)).toFixed(2),
            billableHours: (row.billableMs / (1000 * 60 * 60)).toFixed(2),
            unbilledBillableHours: (row.unbilledBillableMs / (1000 * 60 * 60)).toFixed(2),
        }));
    }, [hoursRows]);

    const timeEntriesExportRows = useMemo(() => {
        return filteredTimeEntries.map((entry) => {
            const billedInvoice = entry.billedInvoiceId ? invoicesById.get(entry.billedInvoiceId) : null;
            const actualMs = Math.max(0, (entry.end || 0) - entry.start);
            const billableMs = isBillableTask(entry.task, entry.project, entry.client) ? getBillableDurationMs(entry) : 0;

            return {
                date: toStorageDate(entry.start) || '',
                startTime: toDisplayDate(entry.start, {
                    year: 'numeric',
                    month: '2-digit',
                    day: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                }),
                endTime: toDisplayDate(entry.end, {
                    year: 'numeric',
                    month: '2-digit',
                    day: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                }),
                task: entry.task?.title || '',
                project: entry.project?.title || EMPTY_PROJECT,
                client: entry.client?.title || EMPTY_CLIENT,
                billable: isBillableTask(entry.task, entry.project, entry.client) ? 'yes' : 'no',
                durationHours: (actualMs / (1000 * 60 * 60)).toFixed(2),
                billableHours: (billableMs / (1000 * 60 * 60)).toFixed(2),
                billedInvoiceNumber: billedInvoice?.invoiceNumber || '',
                note: entry.note || '',
            };
        });
    }, [filteredTimeEntries, invoicesById]);

    const taxExportRows = useMemo(() => {
        const salesRows = vatSummary.salesBuckets.map((row) => ({
            section: 'Sales',
            label: row.bucketLabel,
            currency: row.currency,
            grossAmount: row.grossAmount.toFixed(2),
            netAmount: row.netAmount.toFixed(2),
            taxAmount: row.taxAmount.toFixed(2),
            count: row.count,
        }));

        const expenseRows = vatSummary.expenseBuckets.map((row) => ({
            section: 'Expenses',
            label: row.bucketLabel,
            currency: row.currency,
            grossAmount: row.grossAmount.toFixed(2),
            netAmount: row.netAmount.toFixed(2),
            taxAmount: row.taxAmount.toFixed(2),
            count: row.count,
        }));

        const claimRows = vatSummary.claimStatusBuckets.map((row) => ({
            section: 'Claim status',
            label: row.bucketLabel,
            currency: row.currency,
            grossAmount: row.grossAmount.toFixed(2),
            netAmount: row.netAmount.toFixed(2),
            taxAmount: row.taxAmount.toFixed(2),
            count: row.count,
        }));

        const geographyRows = vatSummary.geographyBuckets.map((row) => ({
            section: 'Geography',
            label: row.geography,
            currency: row.currency,
            grossAmount: row.total.toFixed(2),
            netAmount: '',
            taxAmount: '',
            count: row.count,
        }));

        const reviewRows = vatReviewItems.map((row) => ({
            section: 'Needs Review',
            label: row.label,
            currency: '',
            grossAmount: '',
            netAmount: '',
            taxAmount: '',
            count: row.count,
        }));

        return [
            ...salesRows,
            ...expenseRows,
            ...claimRows,
            ...geographyRows,
            ...reviewRows,
        ];
    }, [vatReviewItems, vatSummary.claimStatusBuckets, vatSummary.expenseBuckets, vatSummary.geographyBuckets, vatSummary.salesBuckets]);

    const outstandingSummary = useMemo(() => {
        return buildOutstandingInvoiceSummary(outstandingInvoices, reportReferenceDate);
    }, [outstandingInvoices, reportReferenceDate]);

    const agingDistribution = useMemo(() => {
        return buildAgingDistribution({
            outstandingSummary,
            convertToCurrency,
            currencyDisplayMode,
            preferredCurrency,
        });
    }, [convertToCurrency, currencyDisplayMode, outstandingSummary, preferredCurrency]);

    const expenseTotalsSummary = useMemo(() => {
        return buildExpenseTotalsSummary(filteredExpenses);
    }, [filteredExpenses]);

    const reviewChecklistRows = useMemo(() => {
        const outstandingNeedsReviewCount = outstandingSummary
            .filter((row) => row.bucketLabel === 'Needs review')
            .reduce((sum, row) => sum + row.count, 0);

        return [
            {
                issue: 'Invoices without business profile',
                scope: 'Invoices',
                count: vatSummary.needsReview.missingInvoiceBusinessInfo,
            },
            {
                issue: 'Invoices without client country',
                scope: 'Invoices',
                count: vatSummary.needsReview.missingClientCountry,
            },
            {
                issue: 'Expenses without tax metadata',
                scope: 'Expenses',
                count: vatSummary.needsReview.missingExpenseTaxMetadata,
            },
            {
                issue: 'Expenses without category',
                scope: 'Expenses',
                count: filteredExpenses.filter((expense) => !expense.categoryId).length,
            },
            {
                issue: 'Sales bucketed as needs review',
                scope: 'Tax summary',
                count: vatSummary.needsReview.needsReviewSalesBuckets,
            },
            {
                issue: 'Expense buckets marked needs review',
                scope: 'Tax summary',
                count: vatSummary.needsReview.needsReviewExpenseBuckets,
            },
            {
                issue: 'Outstanding invoices missing due date',
                scope: 'Outstanding',
                count: outstandingNeedsReviewCount,
            },
        ].filter((row) => row.count > 0);
    }, [filteredExpenses, outstandingSummary, vatSummary.needsReview]);

    const expenseSummaryRows = useMemo(() => {
        return [
            {
                label: 'Ex VAT',
                value: formatCurrencyBreakdown({
                    amountsByCurrency: expenseTotalsSummary.netByCurrency,
                    convertToCurrency,
                    currencyDisplayMode,
                    preferredCurrency,
                }),
                sensitive: true,
            },
            {
                label: 'VAT amount',
                value: formatCurrencyBreakdown({
                    amountsByCurrency: expenseTotalsSummary.taxByCurrency,
                    convertToCurrency,
                    currencyDisplayMode,
                    preferredCurrency,
                }),
                sensitive: true,
            },
            {
                label: 'Inc VAT',
                value: formatCurrencyBreakdown({
                    amountsByCurrency: expenseTotalsSummary.grossByCurrency,
                    convertToCurrency,
                    currencyDisplayMode,
                    preferredCurrency,
                }),
                sensitive: true,
            },
            {
                label: 'Needs review',
                value: `${expenseTotalsSummary.missingTaxMetadataCount}`,
            },
        ];
    }, [
        convertToCurrency,
        currencyDisplayMode,
        expenseTotalsSummary.grossByCurrency,
        expenseTotalsSummary.missingTaxMetadataCount,
        expenseTotalsSummary.netByCurrency,
        expenseTotalsSummary.taxByCurrency,
        preferredCurrency,
    ]);

    const selectedBusinessLabel = businessId !== 'all'
        ? (businessInfosById.get(businessId)?.businessName || businessInfosById.get(businessId)?.name || businessInfosById.get(businessId)?.title || EMPTY_BUSINESS)
        : 'All businesses';

    const generatedAtLabel = toDisplayDate(new Date(), { year: 'numeric', month: 'short', day: 'numeric' });
    const periodLabel = getDateRangeLabel(resolvedRange);

    const clientStatementSummary = useMemo(() => {
        if (!selectedStatementClientId) {
            return null;
        }

        return buildClientStatementSummary({
            invoices: statementInvoices,
            preferredCurrency,
            startDate: resolvedRange.startDate,
            endDate: resolvedRange.endDate,
            referenceDate: reportReferenceDate,
        });
    }, [preferredCurrency, reportReferenceDate, resolvedRange.endDate, resolvedRange.startDate, selectedStatementClientId, statementInvoices]);

    const projectWorkSummary = useMemo(() => {
        if (!selectedWorkSummaryProjectId) {
            return null;
        }

        return buildProjectWorkSummary(workSummaryEntries);
    }, [selectedWorkSummaryProjectId, workSummaryEntries]);

    const outstandingExportRows = useMemo(() => {
        return outstandingInvoices
            .map((invoice) => {
                const client = clientsById.get(invoice.clientId);
                const project = invoice.projectId ? projectsById.get(invoice.projectId) : null;
                const business = invoice.businessInfoId ? businessInfosById.get(invoice.businessInfoId) : null;
                const daysOverdue = getInvoiceDaysOverdue(invoice, reportReferenceDate);
                const status = getInvoiceStatus(invoice, reportReferenceDate);

                return {
                    id: invoice.id,
                    invoiceNumber: invoice.invoiceNumber,
                    client: client?.title || EMPTY_CLIENT,
                    business: business?.businessName || business?.name || business?.title || EMPTY_BUSINESS,
                    project: getInvoiceProjectTitle(invoice, projectsById) || project?.title || EMPTY_PROJECT,
                    invoiceDate: invoice.date,
                    dueDate: invoice.dueDate || '',
                    status,
                    daysOverdue,
                    currency: invoice.currency || preferredCurrency,
                    total: getInvoiceTotal(invoice),
                };
            })
            .sort((rowA, rowB) => rowB.daysOverdue - rowA.daysOverdue || rowA.dueDate.localeCompare(rowB.dueDate));
    }, [businessInfosById, clientsById, outstandingInvoices, preferredCurrency, projectsById, reportReferenceDate]);

    const outstandingSummaryRows = useMemo(() => {
        return [
            {
                label: 'Outstanding total',
                value: formatCurrencyBreakdown({
                    amountsByCurrency: outstandingByCurrency,
                    convertToCurrency,
                    currencyDisplayMode,
                    preferredCurrency,
                }),
                sensitive: true,
            },
            {
                label: 'Overdue total',
                value: formatCurrencyBreakdown({
                    amountsByCurrency: overdueByCurrency,
                    convertToCurrency,
                    currencyDisplayMode,
                    preferredCurrency,
                }),
                sensitive: true,
            },
            {
                label: 'Oldest overdue',
                value: `${Math.max(0, ...outstandingExportRows.map((row) => row.daysOverdue))} days`,
            },
            {
                label: 'Needs review',
                value: `${outstandingSummary.filter((row) => row.bucketLabel === 'Needs review').reduce((sum, row) => sum + row.count, 0)}`,
            },
        ];
    }, [
        convertToCurrency,
        currencyDisplayMode,
        outstandingByCurrency,
        outstandingExportRows,
        outstandingSummary,
        overdueByCurrency,
        preferredCurrency,
    ]);

    const outstandingAgingSummaryRows = useMemo(() => {
        return outstandingSummary.map((row) => ({
            label: `${row.bucketLabel} (${row.currency})`,
            value: `${row.count} invoices • ${formatCurrency(row.total, row.currency)}`,
            sensitive: true,
        }));
    }, [outstandingSummary]);

    const clientStatementSummaryRows = useMemo(() => {
        if (!clientStatementSummary) {
            return [];
        }

        return [
            {
                label: 'Opening balance',
                value: formatCurrencyBreakdown({
                    amountsByCurrency: clientStatementSummary.totalsByCurrency.openingBalance,
                    convertToCurrency,
                    currencyDisplayMode,
                    preferredCurrency,
                }),
                sensitive: true,
            },
            {
                label: 'Invoices issued',
                value: formatCurrencyBreakdown({
                    amountsByCurrency: clientStatementSummary.totalsByCurrency.issued,
                    convertToCurrency,
                    currencyDisplayMode,
                    preferredCurrency,
                }),
                sensitive: true,
            },
            {
                label: 'Payments recorded',
                value: formatCurrencyBreakdown({
                    amountsByCurrency: clientStatementSummary.totalsByCurrency.payments,
                    convertToCurrency,
                    currencyDisplayMode,
                    preferredCurrency,
                }),
                sensitive: true,
            },
            {
                label: 'Closing balance',
                value: formatCurrencyBreakdown({
                    amountsByCurrency: clientStatementSummary.totalsByCurrency.closingBalance,
                    convertToCurrency,
                    currencyDisplayMode,
                    preferredCurrency,
                }),
                sensitive: true,
            },
        ];
    }, [clientStatementSummary, convertToCurrency, currencyDisplayMode, preferredCurrency]);

    const clientStatementExportRows = useMemo(() => {
        if (!clientStatementSummary) {
            return [];
        }

        const openingRows = clientStatementSummary.openingBalanceInvoices.map((invoice) => ({
            section: 'Opening balance',
            invoiceNumber: invoice.invoiceNumber,
            date: invoice.date,
            dueDate: invoice.dueDate || '',
            paidDate: '',
            status: getInvoiceStatus(invoice, reportReferenceDate),
            currency: invoice.currency || preferredCurrency,
            total: getInvoiceTotal(invoice),
        }));

        const issuedRows = clientStatementSummary.invoicesIssuedInRange.map((invoice) => ({
            section: 'Issued in period',
            invoiceNumber: invoice.invoiceNumber,
            date: invoice.date,
            dueDate: invoice.dueDate || '',
            paidDate: getInvoicePaymentDateString(invoice) || '',
            status: getInvoiceStatus(invoice, reportReferenceDate),
            currency: invoice.currency || preferredCurrency,
            total: getInvoiceTotal(invoice),
        }));

        const paymentRows = clientStatementSummary.paymentsRecordedInRange.map((invoice) => ({
            section: 'Payments in period',
            invoiceNumber: invoice.invoiceNumber,
            date: invoice.date,
            dueDate: invoice.dueDate || '',
            paidDate: getInvoicePaymentDateString(invoice) || '',
            status: 'paid',
            currency: invoice.currency || preferredCurrency,
            total: getInvoiceTotal(invoice),
        }));

        const outstandingRows = clientStatementSummary.outstandingInvoices.map((invoice) => ({
            section: 'Outstanding at statement date',
            invoiceNumber: invoice.invoiceNumber,
            date: invoice.date,
            dueDate: invoice.dueDate || '',
            paidDate: '',
            status: getInvoiceStatus(invoice, reportReferenceDate),
            currency: invoice.currency || preferredCurrency,
            total: getInvoiceTotal(invoice),
        }));

        return [
            ...openingRows,
            ...issuedRows,
            ...paymentRows,
            ...outstandingRows,
        ];
    }, [clientStatementSummary, preferredCurrency, reportReferenceDate]);

    const projectWorkSummaryRows = useMemo(() => {
        if (!projectWorkSummary) {
            return [];
        }

        return projectWorkSummary.rows.map((row) => ({
            task: row.taskTitle,
            entries: `${row.entriesCount}`,
            totalDuration: formatDuration(row.actualMs),
            billableDuration: formatDuration(row.billableMs),
            notes: `${row.notesCount}`,
            firstWorked: row.firstEntryAt ? toDisplayDate(row.firstEntryAt) : '',
            lastWorked: row.lastEntryAt ? toDisplayDate(row.lastEntryAt) : '',
        }));
    }, [projectWorkSummary]);

    const projectWorkSummaryPdfRows = useMemo(() => {
        return projectWorkSummaryRows.map((row) => ({
            task: row.task,
            entries: row.entries,
            totalDuration: row.totalDuration,
            billableDuration: row.billableDuration,
        }));
    }, [projectWorkSummaryRows]);

    const projectWorkSummaryMetrics = useMemo(() => {
        if (!projectWorkSummary) {
            return [];
        }

        const explicitProjectRate = typeof workSummaryProject?.hourlyRate === 'number' && Number.isFinite(workSummaryProject.hourlyRate)
            ? workSummaryProject.hourlyRate
            : null;
        const hourlyRate = workSummaryProject?.flatRate
            ? 0
            : (explicitProjectRate !== null ? explicitProjectRate : getClientHourlyRate(workSummaryClient));
        const projectCurrency = workSummaryProject ? getProjectCurrency(workSummaryProject, clients, preferredCurrency) : preferredCurrency;
        const estimatedAmount = hourlyRate > 0
            ? roundMinorUnits(getCanonicalInvoiceHours(projectWorkSummary.totals.billableMs) * hourlyRate)
            : 0;

        return [
            { label: 'Total worked', value: formatDuration(projectWorkSummary.totals.actualMs) },
            { label: 'Billable worked', value: formatDuration(projectWorkSummary.totals.billableMs) },
            { label: 'Tasks covered', value: `${projectWorkSummary.totals.tasksCount}` },
            { label: 'Entries logged', value: `${projectWorkSummary.totals.entriesCount}` },
            { label: 'Noted entries', value: `${projectWorkSummary.totals.notesCount}` },
            { label: 'Estimated billable amount', value: formatCurrency(estimatedAmount, projectCurrency), sensitive: true },
        ];
    }, [clients, preferredCurrency, projectWorkSummary, workSummaryClient, workSummaryProject]);

    const toInvoiceExportRows = useMemo(() => {
        return toInvoiceRows.map((row) => ({
            client: row.clientTitle,
            project: row.projectTitle,
            uninvoicedHours: (row.uninvoicedHoursMs / (1000 * 60 * 60)).toFixed(2),
            expenseCount: row.expenseCount,
            expenseAmount: formatCurrencyBreakdown({
                amountsByCurrency: row.expenseAmountsByCurrency,
                convertToCurrency,
                currencyDisplayMode,
                preferredCurrency,
            }),
            estimatedAmount: formatCurrencyBreakdown({
                amountsByCurrency: row.estimatedAmountsByCurrency,
                convertToCurrency,
                currencyDisplayMode,
                preferredCurrency,
            }),
        }));
    }, [convertToCurrency, currencyDisplayMode, preferredCurrency, toInvoiceRows]);

    const accountantPackCsvFiles = useMemo(() => {
        return [
            {
                filename: 'invoices.csv',
                columns: INVOICES_EXPORT_COLUMNS,
                rows: invoicesExportRows,
            },
            {
                filename: 'expenses.csv',
                columns: EXPENSES_EXPORT_COLUMNS,
                rows: expensesExportRows,
            },
            {
                filename: 'time-entries.csv',
                columns: TIME_ENTRIES_EXPORT_COLUMNS,
                rows: timeEntriesExportRows,
            },
            {
                filename: 'tax-summary.csv',
                columns: TAX_EXPORT_COLUMNS,
                rows: taxExportRows,
            },
            {
                filename: 'review-checklist.csv',
                columns: REVIEW_CHECKLIST_EXPORT_COLUMNS,
                rows: reviewChecklistRows,
            },
        ];
    }, [
        expensesExportRows,
        invoicesExportRows,
        reviewChecklistRows,
        taxExportRows,
        timeEntriesExportRows,
    ]);

    const accountantPackPdfFiles = useMemo(() => {
        return [
            {
                filename: 'monthly-summary.pdf',
                htmlContent: buildMonthlyReportHtml({
                    businessLabel: selectedBusinessLabel,
                    generatedAtLabel,
                    periodLabel,
                    summaryRows: monthlySummaryRows.map((row) => ({ label: row.metric, value: row.value })),
                    topClientBreakdown,
                    categoryBreakdown: topExpenseCategoryBreakdown,
                    projectBreakdown: topProjectBreakdown,
                    reviewRows: reviewChecklistRows.map((row) => ({
                        label: row.issue,
                        value: `${row.count} ${row.scope.toLowerCase()}`,
                    })),
                }),
            },
        ];
    }, [
        generatedAtLabel,
        monthlySummaryRows,
        periodLabel,
        reviewChecklistRows,
        selectedBusinessLabel,
        topClientBreakdown,
        topExpenseCategoryBreakdown,
        topProjectBreakdown,
    ]);

    const accountantPackInvoicePdfFiles = useMemo(() => {
        const usedFilenames = new Set();

        return filteredInvoices
            .filter((invoice) => (
                invoice.invoiceNumber
                && (getInvoiceStatus(invoice) !== 'canceled' || invoiceStatus === 'canceled')
            ))
            .map((invoice) => {
                const baseFilename = `invoice-${sanitizeInvoiceFilePart(invoice.invoiceNumber)}`;
                let filename = `${baseFilename}.pdf`;
                let duplicateIndex = 2;

                while (usedFilenames.has(filename.toLowerCase())) {
                    filename = `${baseFilename}-${duplicateIndex}.pdf`;
                    duplicateIndex += 1;
                }

                usedFilenames.add(filename.toLowerCase());

                return {
                    invoiceId: invoice.id,
                    invoiceNumber: invoice.invoiceNumber,
                    filename,
                    htmlContent: getCurrentInvoiceHtmlContent(invoice, clients, businessBrandAssets),
                };
            });
    }, [businessBrandAssets, clients, filteredInvoices, invoiceStatus]);

    const accountantPackManifestRows = useMemo(() => {
        return buildAccountantPackManifestRows({
            csvFiles: accountantPackCsvFiles,
            pdfFiles: accountantPackPdfFiles,
            invoicePdfFiles: accountantPackInvoicePdfFiles,
        });
    }, [accountantPackCsvFiles, accountantPackInvoicePdfFiles, accountantPackPdfFiles]);

    const runAccountantPackExport = async () => {
        const reportPdfEntries = await Promise.all(accountantPackPdfFiles.map(async (file) => ({
            filename: file.filename,
            content: await generatePDFBlob(file.htmlContent),
        })));
        const invoicePdfEntries = await Promise.all(accountantPackInvoicePdfFiles.map(async (file) => ({
            filename: file.filename,
            content: await generatePDFBlob(file.htmlContent),
        })));

        await downloadZipFile('accountant-pack.zip', [
            {
                filename: 'accountant-pack-manifest.csv',
                content: buildCsvContent(ACCOUNTANT_PACK_MANIFEST_COLUMNS, accountantPackManifestRows),
            },
            ...buildCsvZipEntries(accountantPackCsvFiles),
            ...reportPdfEntries,
            ...invoicePdfEntries,
        ]);
    };

    const formatMoneyBreakdown = (amountsByCurrency) => formatCurrencyBreakdown({
        amountsByCurrency,
        convertToCurrency,
        currencyDisplayMode,
        preferredCurrency,
    });

    const monthlyExportItems = [
        {
            id: 'monthly-pdf',
            label: 'Export PDF',
            description: 'Executive summary report',
            onSelect: () => exportMonthlyReportPdf({
                filename: `monthly-report-${resolvedRange.startDate}-to-${resolvedRange.endDate}.pdf`,
                businessLabel: selectedBusinessLabel,
                generatedAtLabel,
                periodLabel,
                summaryRows: monthlySummaryRows.map((row) => ({ label: row.metric, value: row.value })),
                topClientBreakdown,
                categoryBreakdown: topExpenseCategoryBreakdown,
                projectBreakdown: topProjectBreakdown,
                reviewRows: reviewChecklistRows.map((row) => ({
                    label: row.issue,
                    value: `${row.count} ${row.scope.toLowerCase()}`,
                })),
            }),
        },
        {
            id: 'monthly-csv',
            label: 'Export CSV',
            description: 'Summary lines table',
            onSelect: () => downloadReport({
                filename: buildExportFileName('monthly-summary', resolvedRange.startDate, resolvedRange.endDate),
                columns: MONTHLY_SUMMARY_EXPORT_COLUMNS,
                rows: monthlySummaryRows,
            }),
        },
        {
            id: 'monthly-csv-pack',
            label: 'Export CSV pack',
            description: 'All report CSVs in one ZIP',
            separatorBefore: true,
            onSelect: () => {
                void downloadZipFile(`monthly-csv-pack-${resolvedRange.startDate}-to-${resolvedRange.endDate}.zip`, buildCsvZipEntries([
                    {
                        filename: buildExportFileName('monthly-summary', resolvedRange.startDate, resolvedRange.endDate),
                        columns: MONTHLY_SUMMARY_EXPORT_COLUMNS,
                        rows: monthlySummaryRows,
                    },
                    {
                        filename: buildExportFileName('monthly-invoices', resolvedRange.startDate, resolvedRange.endDate),
                        columns: INVOICES_EXPORT_COLUMNS,
                        rows: invoicesExportRows,
                    },
                    {
                        filename: buildExportFileName('monthly-expenses', resolvedRange.startDate, resolvedRange.endDate),
                        columns: EXPENSES_EXPORT_COLUMNS,
                        rows: expensesExportRows,
                    },
                    {
                        filename: buildExportFileName('monthly-hours', resolvedRange.startDate, resolvedRange.endDate),
                        columns: HOURS_EXPORT_COLUMNS,
                        rows: hoursExportRows,
                    },
                    {
                        filename: buildExportFileName('monthly-tax-summary', resolvedRange.startDate, resolvedRange.endDate),
                        columns: TAX_EXPORT_COLUMNS,
                        rows: taxExportRows,
                    },
                    {
                        filename: buildExportFileName('monthly-review-checklist', resolvedRange.startDate, resolvedRange.endDate),
                        columns: REVIEW_CHECKLIST_EXPORT_COLUMNS,
                        rows: reviewChecklistRows,
                    },
                ]));
            },
        },
        {
            id: 'accountant-pack',
            label: 'Export accountant pack',
            description: `${accountantPackCsvFiles.length + 1} CSVs, ${accountantPackPdfFiles.length} PDF & ${pluralize(accountantPackInvoicePdfFiles.length, 'invoice PDF')}`,
            onSelect: () => {
                void runAccountantPackExport();
            },
        },
    ];

    const nonBillableHoursMs = Math.max(0, totalHoursMs - billableHoursMs);
    const hoursUtilizationPercent = totalHoursMs > 0 ? Math.round((billableHoursMs / totalHoursMs) * 100) : 0;
    const displayDateRangeLabel = formatDisplayDateRange(resolvedRange);

    const handleSelectBreakdownItem = (breakdownKind, itemId) => {
        if (!itemId) {
            return;
        }

        if (breakdownKind === 'clients') {
            setClientId(itemId);
        } else if (breakdownKind === 'projects') {
            setProjectId(itemId);
        } else if (breakdownKind === 'expenses') {
            setCategoryId(itemId);
        }
    };

    const subTabSwitcher = activeSubTabs.length > 0 ? (
        <div
            role="group"
            aria-label="Report view"
            className={cn(
                'inline-flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-1',
                isMobileLayout ? 'w-full' : ''
            )}
        >
            {activeSubTabs.map((subTab) => {
                const isSelected = activeTab === subTab.value;

                return (
                    <button
                        key={subTab.value}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => handleSectionChange(subTab.value)}
                        className={cn(
                            'rounded-md px-3 py-1 text-xs font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring',
                            isMobileLayout ? 'flex-1 text-center' : '',
                            isSelected
                                ? 'bg-background text-foreground shadow-sm'
                                : 'text-muted-foreground hover:text-foreground'
                        )}
                    >
                        {subTab.label}
                    </button>
                );
            })}
        </div>
    ) : null;

    const toolbarLeadingControls = (
        <>
            {subTabSwitcher}
            <Badge variant="outline" title={periodLabel} className="h-7 px-2.5 font-normal text-muted-foreground">
                {displayDateRangeLabel}
            </Badge>
        </>
    );

    const headerExportAction = (() => {
        if (activeTab === 'overview' || activeTab === 'monthly') {
            return <ReportExportMenu items={monthlyExportItems} label="Export" />;
        }

        if (activeTab === 'statement') {
            if (!selectedStatementClientId) {
                return null;
            }

            return (
                <ReportExportMenu
                    items={[
                        {
                            id: 'statement-csv',
                            label: 'Export CSV',
                            description: 'Statement ledger rows',
                            onSelect: () => downloadReport({
                                filename: buildExportFileName(`client-statement-${slugifyFilePart(statementClient?.title || 'client')}`, resolvedRange.startDate, resolvedRange.endDate),
                                columns: [
                                    { key: 'section', header: 'Section' },
                                    { key: 'invoiceNumber', header: 'Invoice Number' },
                                    { key: 'date', header: 'Invoice Date' },
                                    { key: 'dueDate', header: 'Due Date' },
                                    { key: 'paidDate', header: 'Paid Date' },
                                    { key: 'status', header: 'Status' },
                                    { key: 'currency', header: 'Currency' },
                                    { key: 'total', header: 'Total' },
                                ],
                                rows: clientStatementExportRows,
                            }),
                        },
                        {
                            id: 'statement-pdf',
                            label: 'Export PDF',
                            description: 'Client-ready statement document',
                            onSelect: () => exportClientStatementPdf({
                                filename: `client-statement-${slugifyFilePart(statementClient?.title || 'client')}-${resolvedRange.startDate}-to-${resolvedRange.endDate}.pdf`,
                                businessLabel: selectedBusinessLabel,
                                clientLabel: statementClient?.title || EMPTY_CLIENT,
                                generatedAtLabel,
                                periodLabel,
                                statementDateLabel: toDisplayDate(reportReferenceDate),
                                summaryRows: clientStatementSummaryRows,
                                openingRows: (clientStatementSummary?.openingBalanceInvoices || []).map((invoice) => ({
                                    invoiceNumber: invoice.invoiceNumber,
                                    date: toDisplayDate(invoice.date),
                                    dueDate: invoice.dueDate ? toDisplayDate(invoice.dueDate) : '',
                                    status: getInvoiceStatus(invoice, reportReferenceDate),
                                    amount: formatCurrency(getInvoiceTotal(invoice), invoice.currency || preferredCurrency),
                                })),
                                paymentRows: (clientStatementSummary?.paymentsRecordedInRange || []).map((invoice) => ({
                                    invoiceNumber: invoice.invoiceNumber,
                                    paidDate: getInvoicePaymentDisplayDate(invoice),
                                    amount: formatCurrency(getInvoiceTotal(invoice), invoice.currency || preferredCurrency),
                                })),
                                outstandingRows: (clientStatementSummary?.outstandingInvoices || []).map((invoice) => ({
                                    invoiceNumber: invoice.invoiceNumber,
                                    date: toDisplayDate(invoice.date),
                                    dueDate: invoice.dueDate ? toDisplayDate(invoice.dueDate) : '',
                                    status: getInvoiceStatus(invoice, reportReferenceDate),
                                    amount: formatCurrency(getInvoiceTotal(invoice), invoice.currency || preferredCurrency),
                                })),
                            }),
                        },
                    ]}
                />
            );
        }

        if (activeTab === 'work-summary') {
            if (!selectedWorkSummaryProjectId) {
                return null;
            }

            return (
                <ReportExportMenu
                    items={[
                        {
                            id: 'work-summary-csv',
                            label: 'Export CSV',
                            description: 'Task breakdown table',
                            onSelect: () => downloadReport({
                                filename: buildExportFileName(`project-work-summary-${slugifyFilePart(workSummaryProject?.title || 'project')}`, resolvedRange.startDate, resolvedRange.endDate),
                                columns: [
                                    { key: 'task', header: 'Task' },
                                    { key: 'entries', header: 'Entries' },
                                    { key: 'totalDuration', header: 'Total Duration' },
                                    { key: 'billableDuration', header: 'Billable Duration' },
                                    { key: 'notes', header: 'Notes Count' },
                                    { key: 'firstWorked', header: 'First Worked' },
                                    { key: 'lastWorked', header: 'Last Worked' },
                                ],
                                rows: projectWorkSummaryRows,
                            }),
                        },
                        {
                            id: 'work-summary-pdf',
                            label: 'Export PDF',
                            description: 'Client-ready work summary',
                            onSelect: () => exportProjectWorkSummaryPdf({
                                filename: `project-work-summary-${slugifyFilePart(workSummaryProject?.title || 'project')}-${resolvedRange.startDate}-to-${resolvedRange.endDate}.pdf`,
                                clientLabel: workSummaryClient?.title || EMPTY_CLIENT,
                                generatedAtLabel,
                                periodLabel,
                                projectLabel: workSummaryProject?.title || EMPTY_PROJECT,
                                summaryRows: projectWorkSummaryMetrics,
                                taskRows: projectWorkSummaryPdfRows,
                            }),
                        },
                    ]}
                />
            );
        }

        if (activeTab === 'tax') {
            return (
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    leadingIcon={ArrowDownTrayIcon}
                    onClick={() => downloadReport({
                        filename: buildExportFileName('tax-summary', resolvedRange.startDate, resolvedRange.endDate),
                        columns: TAX_EXPORT_COLUMNS,
                        rows: taxExportRows,
                    })}
                >
                    Export CSV
                </Button>
            );
        }

        if (activeTab === 'invoices') {
            return (
                <ReportExportMenu
                    items={[
                        {
                            id: 'invoices-csv',
                            label: 'Export CSV',
                            description: 'Filtered invoice register',
                            onSelect: () => downloadReport({
                                filename: buildExportFileName('invoices', resolvedRange.startDate, resolvedRange.endDate),
                                columns: INVOICES_EXPORT_COLUMNS,
                                rows: invoicesExportRows,
                            }),
                        },
                        {
                            id: 'invoices-pdf',
                            label: 'Export PDF',
                            description: 'Printable register & summaries',
                            onSelect: () => exportInvoicesReportPdf({
                                filename: `issued-invoices-${resolvedRange.startDate}-to-${resolvedRange.endDate}.pdf`,
                                businessLabel: selectedBusinessLabel,
                                generatedAtLabel,
                                periodLabel,
                                summarySections: invoiceRegisterSummarySections,
                                rows: invoicesExportRows.map((row) => ({
                                    invoiceNumber: row.invoiceNumber,
                                    client: row.client,
                                    business: row.business,
                                    project: row.project,
                                    invoiceDate: row.invoiceDate ? toDisplayDate(row.invoiceDate) : '',
                                    dueDate: row.dueDate ? toDisplayDate(row.dueDate) : '',
                                    paidDate: row.paidDate ? toDisplayDate(row.paidDate) : '',
                                    canceledAt: row.canceledAt,
                                    cancellationReason: row.cancellationReason,
                                    status: row.status,
                                    currency: row.currency,
                                    subtotal: formatCurrency(row.subtotal, row.currency),
                                    tax: formatCurrency(row.tax, row.currency),
                                    total: formatCurrency(row.total, row.currency),
                                })),
                            }),
                        },
                    ]}
                />
            );
        }

        if (activeTab === 'outstanding') {
            return (
                <ReportExportMenu
                    items={[
                        {
                            id: 'outstanding-csv',
                            label: 'Export CSV',
                            description: 'Open invoices & days overdue',
                            onSelect: () => downloadReport({
                                filename: buildExportFileName('outstanding-invoices', resolvedRange.startDate, resolvedRange.endDate),
                                columns: OUTSTANDING_EXPORT_COLUMNS,
                                rows: outstandingExportRows,
                            }),
                        },
                        {
                            id: 'outstanding-pdf',
                            label: 'Export PDF',
                            description: 'Printable aging report',
                            onSelect: () => exportOutstandingReportPdf({
                                filename: `outstanding-invoices-${resolvedRange.startDate}-to-${resolvedRange.endDate}.pdf`,
                                businessLabel: selectedBusinessLabel,
                                generatedAtLabel,
                                periodLabel,
                                referenceDateLabel: toDisplayDate(reportReferenceDate),
                                summaryRows: outstandingSummaryRows,
                                agingRows: outstandingAgingSummaryRows,
                                invoiceRows: outstandingExportRows.map((row) => ({
                                    invoiceNumber: row.invoiceNumber,
                                    client: row.client,
                                    invoiceDate: toDisplayDate(row.invoiceDate),
                                    dueDate: row.dueDate ? toDisplayDate(row.dueDate) : 'No due date',
                                    status: row.status,
                                    daysOverdue: `${row.daysOverdue}`,
                                    amount: formatCurrency(row.total, row.currency),
                                })),
                            }),
                        },
                    ]}
                />
            );
        }

        if (activeTab === 'expenses') {
            return (
                <ReportExportMenu
                    items={[
                        {
                            id: 'expenses-csv',
                            label: 'Export CSV',
                            description: 'Filtered expenses & tax fields',
                            onSelect: () => downloadReport({
                                filename: buildExportFileName('expenses', resolvedRange.startDate, resolvedRange.endDate),
                                columns: EXPENSES_EXPORT_COLUMNS,
                                rows: expensesExportRows,
                            }),
                        },
                        {
                            id: 'expenses-pdf',
                            label: 'Export PDF',
                            description: 'Printable expenses report',
                            onSelect: () => exportExpensesReportPdf({
                                filename: `expenses-${resolvedRange.startDate}-to-${resolvedRange.endDate}.pdf`,
                                businessLabel: selectedBusinessLabel,
                                generatedAtLabel,
                                periodLabel,
                                summaryRows: expenseSummaryRows,
                                rows: filteredExpenses.map((expense) => ({
                                    date: toDisplayDate(expense.date),
                                    paidDate: expense.paidOn ? toDisplayDate(expense.paidOn) : '',
                                    title: expense.title || '',
                                    supplier: expense.supplierName || '',
                                    category: expense.categoryId ? (expenseCategoriesById.get(expense.categoryId)?.name || EMPTY_CATEGORY) : EMPTY_CATEGORY,
                                    business: expense.businessId ? (businessInfosById.get(expense.businessId)?.businessName || businessInfosById.get(expense.businessId)?.name || businessInfosById.get(expense.businessId)?.title || EMPTY_BUSINESS) : EMPTY_BUSINESS,
                                    client: expense.clientId ? (clientsById.get(expense.clientId)?.title || EMPTY_CLIENT) : EMPTY_CLIENT,
                                    project: expense.projectId ? (projectsById.get(expense.projectId)?.title || EMPTY_PROJECT) : EMPTY_PROJECT,
                                    paymentStatus: expense.paymentStatus || '',
                                    billingStatus: expense.billingStatus || '',
                                    netAmount: formatCurrency(getExpenseNetAmount(expense), expense.currency || preferredCurrency),
                                    taxAmount: formatCurrency(getExpenseTaxAmount(expense), expense.currency || preferredCurrency),
                                    grossAmount: formatCurrency(expense.amount || 0, expense.currency || preferredCurrency),
                                })),
                            }),
                        },
                    ]}
                />
            );
        }

        if (activeTab === 'hours') {
            return (
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    leadingIcon={ArrowDownTrayIcon}
                    onClick={() => downloadReport({
                        filename: buildExportFileName('hours', resolvedRange.startDate, resolvedRange.endDate),
                        columns: HOURS_EXPORT_COLUMNS,
                        rows: hoursExportRows,
                    })}
                >
                    Export CSV
                </Button>
            );
        }

        if (activeTab === 'to-invoice') {
            return (
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    leadingIcon={ArrowDownTrayIcon}
                    onClick={() => downloadReport({
                        filename: buildExportFileName('to-invoice', resolvedRange.startDate, resolvedRange.endDate),
                        columns: TO_INVOICE_EXPORT_COLUMNS,
                        rows: toInvoiceExportRows,
                    })}
                >
                    Export CSV
                </Button>
            );
        }

        return null;
    })();

    return (
        <div className={cn(buildSectionClassName(isMobileLayout), 'pb-20')}>
            <Tabs value={activePrimaryTab} onValueChange={handlePrimaryTabChange}>
                <div className={cn(
                    'overflow-x-auto pb-1 scrollbar-hide',
                    isMobileLayout ? '-mx-4 px-4' : ''
                )}>
                    <TabsList className={cn(
                        'bg-transparent rounded-none w-max min-w-full flex-nowrap',
                        isMobileLayout
                            ? 'h-auto justify-start gap-2 border-0 p-0'
                            : 'h-auto justify-start border-b border-border p-0'
                    )}>
                        {REPORT_PRIMARY_TABS.map((tab) => {
                            const Icon = tab.icon;

                            return (
                                <TabsTrigger
                                    key={tab.value}
                                    value={tab.value}
                                    className={cn(
                                        'flex items-center font-medium text-sm whitespace-nowrap transition-colors',
                                        isMobileLayout
                                            ? 'shrink-0 rounded-full border border-border bg-transparent px-3 py-1.5 text-muted-foreground data-[state=active]:border-theme-accent data-[state=active]:bg-theme-accent/10 data-[state=active]:text-foreground data-[state=active]:shadow-none'
                                            : 'shrink-0 mr-7 border-b-2 border-transparent rounded-none bg-transparent px-1 py-2 text-muted-foreground data-[state=active]:bg-transparent data-[state=active]:border-theme-accent data-[state=active]:text-foreground data-[state=active]:shadow-none hover:text-foreground hover:border-border'
                                    )}
                                >
                                    <Icon className="mr-2 h-4 w-4" />
                                    {tab.label}
                                </TabsTrigger>
                            );
                        })}
                    </TabsList>
                </div>
            </Tabs>

            <div className={buildSectionClassName(isMobileLayout)}>
                <div className={cn('flex flex-wrap justify-between gap-4', isMobileLayout ? 'items-start' : 'items-center')}>
                    <div>
                        <h1 className="text-2xl font-bold text-foreground">{headerContent.title}</h1>
                        <p className="mt-1 text-sm text-muted-foreground">
                            {headerContent.description}
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        {missingDataReviewCount > 0 ? (
                            <Dialog>
                                <DialogTrigger asChild>
                                    <button
                                        type="button"
                                        className={cn(
                                            badgeVariants({ variant: 'warning' }),
                                            'cursor-pointer gap-1.5 border shadow-none'
                                        )}
                                        aria-label={`Needs review: ${pluralize(missingDataReviewCount, 'record')}`}
                                    >
                                        <ExclamationTriangleIcon className="h-3.5 w-3.5" />
                                        <span>Needs review</span>
                                        <span>{missingDataReviewCount}</span>
                                    </button>
                                </DialogTrigger>
                                <DialogContent className="sm:max-w-md">
                                    <DialogHeader>
                                        <DialogTitle>Records needing review</DialogTitle>
                                    </DialogHeader>
                                    <div className="space-y-3">
                                        <p className="text-sm text-muted-foreground">
                                            {missingDataReviewCount} filtered record{missingDataReviewCount === 1 ? '' : 's'} {missingDataReviewCount === 1 ? 'is' : 'are'} missing business, country, or tax metadata that affects cleaner accounting exports.
                                        </p>
                                        <div className="space-y-2">
                                            {metadataReviewRows.map((row) => (
                                                <div key={row.label} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
                                                    <p className="text-sm text-foreground">{row.label}</p>
                                                    <Badge variant="warning" className="shrink-0">
                                                        {row.count}
                                                    </Badge>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </DialogContent>
                            </Dialog>
                        ) : null}
                        {headerExportAction}
                    </div>
                </div>

                <ReportFilters
                    activeTab={activeTab}
                    businessId={businessId}
                    businessInfos={businessInfos}
                    clientId={clientId}
                    categoryId={categoryId}
                    categories={allExpenseCategories}
                    clients={activeClients}
                    currencyDisplayMode={currencyDisplayMode}
                    customEnd={customEnd}
                    customStart={customStart}
                    expenseDateBasis={expenseDateBasis}
                    expenseStatus={expenseStatus}
                    incomeDateBasis={incomeDateBasis}
                    invoiceStatus={invoiceStatus}
                    leadingControls={toolbarLeadingControls}
                    onBusinessIdChange={setBusinessId}
                    onClientIdChange={setClientId}
                    onCategoryIdChange={setCategoryId}
                    onCurrencyDisplayModeChange={setCurrencyDisplayMode}
                    onCustomEndChange={setCustomEnd}
                    onCustomStartChange={setCustomStart}
                    onExpenseDateBasisChange={setExpenseDateBasis}
                    onExpenseStatusChange={setExpenseStatus}
                    onIncomeDateBasisChange={setIncomeDateBasis}
                    onInvoiceStatusChange={setInvoiceStatus}
                    onPeriodChange={setPeriod}
                    onProjectIdChange={setProjectId}
                    onResetFilters={handleResetFilters}
                    period={period}
                    periodOptions={REPORT_PERIOD_OPTIONS}
                    projectId={projectId}
                    projects={availableProjects}
                />

                {exchangeRatesError ? (
                    <Notice
                        title="Currency conversion is partially limited"
                        description={missingExchangeRates.length > 0
                            ? `Missing rates for ${missingExchangeRates.join(', ')}. Showing source-currency totals where needed.`
                            : exchangeRatesError}
                        variant="warning"
                    />
                ) : null}

                {shouldShowBusinessFilterNotice ? (
                    <Notice
                        title="Business filter is partial for time-based reports"
                        description="Invoices and expenses are scoped by business profile. Hours and uninvoiced work still follow client/project filters until business attribution is added to those records."
                        compact
                    />
                ) : null}

                <div className="min-h-[24rem]">
                    {activeTab === 'overview' && (
                        <ReportsOverviewExecutive
                            kpis={overviewKpis}
                            snapshotCards={overviewSnapshotCards}
                            cashflowSeries={cashflowSeries}
                            hoursSeries={hoursSeries}
                            trendWindow={trendWindow}
                            trendWindowMonths={trendWindowMonths}
                            onTrendWindowMonthsChange={setTrendWindowMonths}
                            isLoadingHistory={loadingHistoricalEntries}
                            breakdowns={rankedBreakdowns}
                            periodLabel={displayDateRangeLabel}
                            onNavigateSection={handleSectionChange}
                            onSelectBreakdownItem={handleSelectBreakdownItem}
                        />
                    )}

                    {activeTab === 'monthly' && (
                        <div className="space-y-4">
                            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                                <div className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
                                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Estimated profit</p>
                                    <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">
                                        {renderSensitiveValue(formatMoneyBreakdown(monthlyEstimatedProfitByCurrency))}
                                    </p>
                                    <p className="mt-1 text-xs text-muted-foreground">Paid revenue minus filtered expenses</p>
                                </div>
                                <div className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
                                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Estimated VAT position</p>
                                    <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">
                                        {renderSensitiveValue(formatMoneyBreakdown(monthlyEstimatedVatPositionByCurrency))}
                                    </p>
                                    <p className="mt-1 text-xs text-muted-foreground">Output tax minus input tax</p>
                                </div>
                                <div className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
                                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Hours worked</p>
                                    <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">{formatDuration(totalHoursMs)}</p>
                                    <p className="mt-1 text-xs text-muted-foreground">{formatDuration(billableHoursMs)} billable</p>
                                </div>
                                <div className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
                                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Uninvoiced value</p>
                                    <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">
                                        {renderSensitiveValue(formatMoneyBreakdown(totalUninvoicedValueByCurrency))}
                                    </p>
                                    <p className="mt-1 text-xs text-muted-foreground">{pluralize(toInvoiceRows.length, 'open billing group')}</p>
                                </div>
                            </div>

                            <Notice
                                title="Accountant pack contents"
                                description={`${pluralize(accountantPackCsvFiles.length + 1, 'CSV file')}, ${pluralize(accountantPackPdfFiles.length, 'report PDF')}, and ${pluralize(accountantPackInvoicePdfFiles.length, 'invoice PDF')} will be downloaded for this slice.`}
                                compact
                            />

                            <div className="space-y-4">
                                <section aria-labelledby="monthly-summary-lines-heading" className="rounded-xl border border-border bg-card shadow-sm">
                                    <div className="border-b border-border px-4 py-2.5">
                                        <h3 id="monthly-summary-lines-heading" className="text-sm font-semibold text-foreground">Summary lines</h3>
                                    </div>
                                    <div className="grid divide-y divide-border sm:grid-cols-2 sm:divide-y-0 xl:grid-cols-3">
                                        {monthlySummaryRows.map((row) => (
                                            <div key={row.metric} className="flex items-center justify-between gap-3 border-border px-4 py-2.5 sm:border-b sm:border-r">
                                                <span className="text-sm text-muted-foreground">{row.metric}</span>
                                                <span className="text-sm font-semibold tabular-nums text-foreground">
                                                    {row.sensitive ? renderSensitiveValue(row.value) : row.value}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                </section>

                                <div className="grid gap-4 xl:grid-cols-4">
                                    <CompactSummaryCard
                                        title="Top clients"
                                        emptyMessage="No client totals in this slice"
                                        rows={topClientBreakdown.map((row) => ({
                                            label: row.label,
                                            value: row.value,
                                            sensitive: true,
                                        }))}
                                    />
                                    <CompactSummaryCard
                                        title="Top projects"
                                        emptyMessage="No project totals in this slice"
                                        rows={topProjectBreakdown.map((row) => ({
                                            label: row.label,
                                            value: row.value,
                                            sensitive: true,
                                        }))}
                                    />
                                    <CompactSummaryCard
                                        title="Expense categories"
                                        emptyMessage="No expense category totals in this slice"
                                        rows={topExpenseCategoryBreakdown.map((row) => ({
                                            label: row.label,
                                            value: row.value,
                                            sensitive: true,
                                        }))}
                                    />
                                    <CompactSummaryCard
                                        title="Needs review"
                                        emptyMessage="No review issues in this slice"
                                        rows={reviewChecklistRows.map((row) => ({
                                            key: `${row.issue}-${row.scope}`,
                                            label: row.issue,
                                            meta: row.scope,
                                            value: `${row.count}`,
                                        }))}
                                    />
                                </div>
                            </div>
                        </div>
                    )}

                    {activeTab === 'statement' && (
                        <div className="space-y-4">
                            {!selectedStatementClientId ? (
                                <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
                                    <div className="max-w-xl space-y-4">
                                        <div>
                                            <h2 className="text-base font-semibold text-foreground">Select a client to view their statement</h2>
                                            <p className="mt-1 text-sm text-muted-foreground">
                                                Choose a client below to see opening balance, period invoices, recorded payments, and closing balance.
                                            </p>
                                        </div>
                                        {activeClients.length === 0 ? (
                                            <p className="text-sm text-muted-foreground">No active clients found yet.</p>
                                        ) : (
                                            <div className="space-y-3">
                                                <div className="max-w-xs">
                                                    <Select value={clientId === 'all' ? '' : clientId} onValueChange={setClientId}>
                                                        <SelectTrigger leadingIcon={UserGroupIcon} aria-label="Choose a client for statement">
                                                            <SelectValue placeholder="Choose a client" />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            {activeClients.map((client) => (
                                                                <SelectItem key={client.id} value={client.id}>
                                                                    {client.title}
                                                                </SelectItem>
                                                            ))}
                                                        </SelectContent>
                                                    </Select>
                                                </div>
                                                <div className="flex flex-wrap gap-2">
                                                    {activeClients.slice(0, 6).map((client) => (
                                                        <Button
                                                            key={client.id}
                                                            type="button"
                                                            variant="outline"
                                                            size="sm"
                                                            onClick={() => setClientId(client.id)}
                                                        >
                                                            {client.title}
                                                        </Button>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            ) : (
                                <div className="space-y-4">
                                    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                                        {clientStatementSummaryRows.map((row) => (
                                            <div key={row.label} className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
                                                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{row.label}</p>
                                                <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">
                                                    {row.sensitive ? renderSensitiveValue(row.value) : row.value}
                                                </p>
                                                <p className="mt-1 text-xs text-muted-foreground">{statementClient?.title || EMPTY_CLIENT}</p>
                                            </div>
                                        ))}
                                    </div>

                                    <div className="grid gap-4 xl:grid-cols-2">
                                        <CompactSummaryCard
                                            title="Opening balance"
                                            emptyMessage="No opening balance before this range"
                                            rows={(clientStatementSummary?.openingBalanceInvoices || []).map((invoice) => ({
                                                key: invoice.id,
                                                label: invoice.invoiceNumber,
                                                meta: `Issued ${toDisplayDate(invoice.date)}${invoice.dueDate ? ` · Due ${toDisplayDate(invoice.dueDate)}` : ''}`,
                                                value: formatCurrency(getInvoiceTotal(invoice), invoice.currency || preferredCurrency),
                                                sensitive: true,
                                            }))}
                                        />

                                        <CompactSummaryCard
                                            title="Invoices issued in period"
                                            emptyMessage="No invoices issued in this period"
                                            rows={(clientStatementSummary?.invoicesIssuedInRange || []).map((invoice) => {
                                                const invoiceState = getInvoiceStatus(invoice, reportReferenceDate);

                                                return {
                                                    key: invoice.id,
                                                    label: (
                                                        <span className="inline-flex flex-wrap items-center gap-2">
                                                            <span>{invoice.invoiceNumber}</span>
                                                            <StatusBadge status={invoiceState} />
                                                        </span>
                                                    ),
                                                    meta: `Issued ${toDisplayDate(invoice.date)}${invoice.dueDate ? ` · Due ${toDisplayDate(invoice.dueDate)}` : ''}`,
                                                    value: formatCurrency(getInvoiceTotal(invoice), invoice.currency || preferredCurrency),
                                                    sensitive: true,
                                                };
                                            })}
                                        />

                                        <CompactSummaryCard
                                            title="Payments recorded"
                                            emptyMessage="No payments recorded in this period"
                                            rows={(clientStatementSummary?.paymentsRecordedInRange || []).map((invoice) => ({
                                                key: invoice.id,
                                                label: invoice.invoiceNumber,
                                                meta: `Paid ${getInvoicePaymentDisplayDate(invoice)}`,
                                                value: formatCurrency(getInvoiceTotal(invoice), invoice.currency || preferredCurrency),
                                                sensitive: true,
                                            }))}
                                        />

                                        <CompactSummaryCard
                                            title="Outstanding at statement date"
                                            emptyMessage="No outstanding invoices at the statement date"
                                            rows={(clientStatementSummary?.outstandingInvoices || []).map((invoice) => {
                                                const invoiceState = getInvoiceStatus(invoice, reportReferenceDate);

                                                return {
                                                    key: invoice.id,
                                                    label: (
                                                        <span className="inline-flex flex-wrap items-center gap-2">
                                                            <span>{invoice.invoiceNumber}</span>
                                                            <StatusBadge status={invoiceState} />
                                                        </span>
                                                    ),
                                                    meta: `Issued ${toDisplayDate(invoice.date)}${invoice.dueDate ? ` · Due ${toDisplayDate(invoice.dueDate)}` : ''}`,
                                                    value: formatCurrency(getInvoiceTotal(invoice), invoice.currency || preferredCurrency),
                                                    sensitive: true,
                                                };
                                            })}
                                        />
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {activeTab === 'work-summary' && (
                        <div className="space-y-4">
                            {!selectedWorkSummaryProjectId ? (
                                <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
                                    <div className="max-w-xl space-y-4">
                                        <div>
                                            <h2 className="text-base font-semibold text-foreground">Select a project to build a work summary</h2>
                                            <p className="mt-1 text-sm text-muted-foreground">
                                                Choose a project below to summarize worked time by task for a client-ready activity report.
                                            </p>
                                        </div>
                                        {availableProjects.length === 0 ? (
                                            <p className="text-sm text-muted-foreground">No active projects found in the current filter.</p>
                                        ) : (
                                            <div className="space-y-3">
                                                <div className="max-w-xs">
                                                    <Select value={projectId === 'all' ? '' : projectId} onValueChange={setProjectId}>
                                                        <SelectTrigger leadingIcon={ProjectIcon} aria-label="Choose a project for work summary">
                                                            <SelectValue placeholder="Choose a project" />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            {availableProjects.map((project) => (
                                                                <SelectItem key={project.id} value={project.id}>
                                                                    {project.title}
                                                                </SelectItem>
                                                            ))}
                                                        </SelectContent>
                                                    </Select>
                                                </div>
                                                <div className="flex flex-wrap gap-2">
                                                    {availableProjects.slice(0, 6).map((project) => (
                                                        <Button
                                                            key={project.id}
                                                            type="button"
                                                            variant="outline"
                                                            size="sm"
                                                            onClick={() => setProjectId(project.id)}
                                                        >
                                                            {project.title}
                                                        </Button>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            ) : (
                                <div className="space-y-4">
                                    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                                        {projectWorkSummaryMetrics.map((row) => (
                                            <div key={row.label} className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
                                                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{row.label}</p>
                                                <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">
                                                    {row.sensitive ? renderSensitiveValue(row.value) : row.value}
                                                </p>
                                                <p className="mt-1 text-xs text-muted-foreground">{workSummaryProject?.title || EMPTY_PROJECT}</p>
                                            </div>
                                        ))}
                                    </div>

                                    <div className="space-y-2">
                                        <h2 className="text-sm font-semibold text-foreground">Tasks</h2>
                                        {projectWorkSummaryRows.length === 0 ? (
                                            <Notice title="No worked tasks in this period" description="There are no time entries for this project in the selected range" compact />
                                        ) : (
                                            <WorkSummaryTasksTable rows={projectWorkSummaryRows} />
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {activeTab === 'tax' && (
                        <div className="space-y-4">
                            {vatReviewItems.length > 0 ? (
                                <Notice
                                    title="Some tax records need review"
                                    description={vatReviewItems.map((item) => `${item.count} ${item.label.toLowerCase()}`).join(' · ')}
                                    variant="warning"
                                />
                            ) : null}

                            {(vatSummary.salesBuckets.length === 0 && vatSummary.expenseBuckets.length === 0) ? (
                                <Notice
                                    title="No tax-relevant records in this period"
                                    description="Adjust the date, business, client, project, or status filters to expand the slice"
                                    compact
                                />
                            ) : (
                                <>
                                    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                                        <div className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
                                            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Sales net</p>
                                            <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">
                                                {renderSensitiveValue(formatMoneyBreakdown(vatSummary.totalsByCurrency.salesNet))}
                                            </p>
                                            <p className="mt-1 text-xs text-muted-foreground">{pluralize(filteredInvoices.length, 'invoice')} in scope</p>
                                        </div>
                                        <div className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
                                            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Output tax</p>
                                            <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">
                                                {renderSensitiveValue(formatMoneyBreakdown(vatSummary.totalsByCurrency.outputTax))}
                                            </p>
                                            <p className="mt-1 text-xs text-muted-foreground">Invoice tax collected in this slice</p>
                                        </div>
                                        <div className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
                                            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Input tax</p>
                                            <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">
                                                {renderSensitiveValue(formatMoneyBreakdown(vatSummary.totalsByCurrency.inputTax))}
                                            </p>
                                            <p className="mt-1 text-xs text-muted-foreground">{pluralize(filteredExpenses.length, 'expense')} in scope</p>
                                        </div>
                                        <div className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
                                            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Estimated VAT position</p>
                                            <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">
                                                {renderSensitiveValue(formatMoneyBreakdown(vatSummary.totalsByCurrency.netVat))}
                                            </p>
                                            <p className="mt-1 text-xs text-muted-foreground">Output tax minus input tax</p>
                                        </div>
                                    </div>

                                    <VatComparisonBar comparison={vatVisualComparison} />

                                    <div className="grid gap-4 xl:grid-cols-4">
                                        <CompactSummaryCard
                                            title="Sales buckets"
                                            emptyMessage="No invoice tax rows in this slice"
                                            rows={vatSummary.salesBuckets.map((row) => ({
                                                key: `${row.bucketLabel}-${row.currency}`,
                                                label: row.bucketLabel,
                                                value: formatCurrency(row.grossAmount, row.currency),
                                                sensitive: true,
                                                meta: (
                                                    <>
                                                        Net {renderSensitiveValue(formatCurrency(row.netAmount, row.currency))}
                                                        {' · Tax '}
                                                        {renderSensitiveValue(formatCurrency(row.taxAmount, row.currency))}
                                                        {' · '}
                                                        {pluralize(row.count, 'invoice')}
                                                    </>
                                                ),
                                            }))}
                                        />

                                        <CompactSummaryCard
                                            title="Expense buckets"
                                            emptyMessage="No expense tax rows in this slice"
                                            rows={vatSummary.expenseBuckets.map((row) => ({
                                                key: `${row.bucketLabel}-${row.currency}`,
                                                label: row.bucketLabel,
                                                value: formatCurrency(row.grossAmount, row.currency),
                                                sensitive: true,
                                                meta: (
                                                    <>
                                                        Net {renderSensitiveValue(formatCurrency(row.netAmount, row.currency))}
                                                        {' · Tax '}
                                                        {renderSensitiveValue(formatCurrency(row.taxAmount, row.currency))}
                                                        {' · '}
                                                        {pluralize(row.count, 'expense')}
                                                    </>
                                                ),
                                            }))}
                                        />

                                        <CompactSummaryCard
                                            title="Claim status"
                                            emptyMessage="No claim-state rows in this slice"
                                            rows={vatSummary.claimStatusBuckets.map((row) => ({
                                                key: `${row.bucketLabel}-${row.currency}`,
                                                label: row.bucketLabel,
                                                value: formatCurrency(row.taxAmount, row.currency),
                                                sensitive: true,
                                                meta: (
                                                    <>
                                                        Net {renderSensitiveValue(formatCurrency(row.netAmount, row.currency))}
                                                        {' · Gross '}
                                                        {renderSensitiveValue(formatCurrency(row.grossAmount, row.currency))}
                                                        {' · '}
                                                        {pluralize(row.count, 'expense')}
                                                    </>
                                                ),
                                            }))}
                                        />

                                        <CompactSummaryCard
                                            title="Client geography"
                                            emptyMessage="No invoice geography rows in this slice"
                                            rows={vatSummary.geographyBuckets.map((row) => ({
                                                key: `${row.geography}-${row.currency}`,
                                                label: row.geography,
                                                value: formatCurrency(row.total, row.currency),
                                                sensitive: true,
                                                meta: pluralize(row.count, 'invoice'),
                                            }))}
                                        />
                                    </div>
                                </>
                            )}
                        </div>
                    )}

                    {activeTab === 'invoices' && (
                        filteredInvoices.length === 0 ? (
                            <Notice title="No invoices in this period" description="Adjust the date or status filters to expand the slice" compact />
                        ) : (
                            <div className="space-y-4">
                                <div className="grid gap-4 xl:grid-cols-4">
                                    <CompactSummaryCard
                                        title="By status"
                                        emptyMessage="No status totals"
                                        rows={invoiceRegisterSummary.totalsByStatus.map((row) => ({
                                            key: row.label,
                                            label: <StatusBadge status={row.label} />,
                                            value: formatMoneyBreakdown(row.totalByCurrency),
                                            sensitive: true,
                                            meta: `${pluralize(row.count, 'invoice')}${row.label === 'canceled' ? ' · canceled face value, not revenue' : ''}`,
                                        }))}
                                    />
                                    <CompactSummaryCard
                                        title="By client"
                                        emptyMessage="No client totals"
                                        rows={invoiceRegisterSummary.totalsByClient.slice(0, 5).map((row) => ({
                                            key: row.label,
                                            label: row.label,
                                            value: formatMoneyBreakdown(row.totalByCurrency),
                                            sensitive: true,
                                            meta: pluralize(row.count, 'invoice'),
                                        }))}
                                    />
                                    <CompactSummaryCard
                                        title="By business"
                                        emptyMessage="No business totals"
                                        rows={invoiceRegisterSummary.totalsByBusiness.slice(0, 5).map((row) => ({
                                            key: row.label,
                                            label: row.label,
                                            value: formatMoneyBreakdown(row.totalByCurrency),
                                            sensitive: true,
                                            meta: pluralize(row.count, 'invoice'),
                                        }))}
                                    />
                                    <CompactSummaryCard
                                        title="By currency"
                                        emptyMessage="No currency totals"
                                        rows={invoiceRegisterSummary.totalsByCurrency.map((row) => ({
                                            key: row.currency,
                                            label: row.currency,
                                            value: formatCurrency(row.total, row.currency),
                                            sensitive: true,
                                            meta: (
                                                <>
                                                    Subtotal {renderSensitiveValue(formatCurrency(row.subtotal, row.currency))}
                                                    {' · Tax '}
                                                    {renderSensitiveValue(formatCurrency(row.tax, row.currency))}
                                                    {' · '}
                                                    {pluralize(row.count, 'invoice')}
                                                </>
                                            ),
                                        }))}
                                    />
                                </div>

                                <InvoicesRegisterTable
                                    invoices={filteredInvoices}
                                    clientsById={clientsById}
                                    businessInfosById={businessInfosById}
                                    projectsById={projectsById}
                                    preferredCurrency={preferredCurrency}
                                    emptyClient={EMPTY_CLIENT}
                                    emptyProject={EMPTY_PROJECT}
                                    emptyBusiness={EMPTY_BUSINESS}
                                />
                            </div>
                        )
                    )}

                    {activeTab === 'outstanding' && (
                        outstandingInvoices.length === 0 ? (
                            <Notice
                                title="No outstanding invoices in this slice"
                                description="Adjust the date or invoice status filters to expand the aging view"
                                compact
                            />
                        ) : (
                            <div className="space-y-4">
                                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                                    <div className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
                                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Outstanding total</p>
                                        <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">
                                            {renderSensitiveValue(formatMoneyBreakdown(outstandingByCurrency))}
                                        </p>
                                        <p className="mt-1 text-xs text-muted-foreground">{pluralize(outstandingInvoices.length, 'invoice')} still open</p>
                                    </div>
                                    <div className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
                                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Overdue total</p>
                                        <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">
                                            {renderSensitiveValue(formatMoneyBreakdown(overdueByCurrency))}
                                        </p>
                                        <p className="mt-1 text-xs text-muted-foreground">{pluralize(overdueInvoices.length, 'invoice')} past due</p>
                                    </div>
                                    <div className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
                                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Oldest overdue</p>
                                        <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">
                                            {pluralize(Math.max(0, ...outstandingExportRows.map((row) => row.daysOverdue)), 'day')}
                                        </p>
                                        <p className="mt-1 text-xs text-muted-foreground">Measured at {toDisplayDate(reportReferenceDate)}</p>
                                    </div>
                                    <div className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
                                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Needs review</p>
                                        <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">
                                            {outstandingSummary.filter((row) => row.bucketLabel === 'Needs review').reduce((sum, row) => sum + row.count, 0)}
                                        </p>
                                        <p className="mt-1 text-xs text-muted-foreground">Outstanding invoices without due date</p>
                                    </div>
                                </div>

                                <AgingDistributionBar distribution={agingDistribution} />

                                <div className="grid gap-4 xl:grid-cols-3">
                                    <div className="xl:col-span-1">
                                        <CompactSummaryCard
                                            title="Aging buckets"
                                            emptyMessage="No aging buckets"
                                            rows={outstandingSummary.map((row) => ({
                                                key: `${row.bucketLabel}-${row.currency}`,
                                                label: row.bucketLabel,
                                                value: formatCurrency(row.total, row.currency),
                                                sensitive: true,
                                                meta: pluralize(row.count, 'invoice'),
                                            }))}
                                        />
                                    </div>

                                    <div className="space-y-2 xl:col-span-2">
                                        <h2 className="text-sm font-semibold text-foreground">Outstanding invoices</h2>
                                        <OutstandingInvoicesTable rows={outstandingExportRows} />
                                    </div>
                                </div>
                            </div>
                        )
                    )}

                    {activeTab === 'expenses' && (
                        filteredExpenses.length === 0 ? (
                            <Notice title="No expenses in this period" description="Adjust the date or expense filters to expand the slice" compact />
                        ) : (
                            <div className="space-y-4">
                                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                                    <div className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
                                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Ex VAT</p>
                                        <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">
                                            {renderSensitiveValue(formatMoneyBreakdown(expenseTotalsSummary.netByCurrency))}
                                        </p>
                                        <p className="mt-1 text-xs text-muted-foreground">Net expense amount before tax</p>
                                    </div>
                                    <div className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
                                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">VAT amount</p>
                                        <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">
                                            {renderSensitiveValue(formatMoneyBreakdown(expenseTotalsSummary.taxByCurrency))}
                                        </p>
                                        <p className="mt-1 text-xs text-muted-foreground">Derived from current expense tax fields</p>
                                    </div>
                                    <div className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
                                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Inc VAT</p>
                                        <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">
                                            {renderSensitiveValue(formatMoneyBreakdown(expenseTotalsSummary.grossByCurrency))}
                                        </p>
                                        <p className="mt-1 text-xs text-muted-foreground">{pluralize(expenseTotalsSummary.count, 'expense')} in scope</p>
                                    </div>
                                    <div className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
                                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Needs review</p>
                                        <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">{expenseTotalsSummary.missingTaxMetadataCount}</p>
                                        <p className="mt-1 text-xs text-muted-foreground">Expenses without enough tax metadata</p>
                                    </div>
                                </div>

                                {expenseTotalsSummary.missingTaxMetadataCount > 0 ? (
                                    <Notice
                                        title="Some expense totals need tax review"
                                        description={`${pluralize(expenseTotalsSummary.missingTaxMetadataCount, 'expense')} included in gross totals do not have enough tax metadata for a cleaner VAT breakdown.`}
                                        compact
                                        variant="warning"
                                    />
                                ) : null}

                                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 shadow-sm">
                                    <div className="flex items-center gap-3">
                                        <CustomCheckbox
                                            checked={allFilteredExpensesSelected}
                                            onChange={toggleAllExpensesSelection}
                                            label={`Select all ${pluralize(filteredExpenses.length, 'expense')}`}
                                        />
                                        <p className="text-sm text-muted-foreground">
                                            {selectedExpenseCount > 0
                                                ? `${selectedExpenseCount} selected`
                                                : 'Select expenses to mark them as claimed or unclaimed'}
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={markSelectedExpensesAsUnclaimed}
                                            disabled={selectedExpenseCount === 0}
                                        >
                                            Mark selected as unclaimed
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            onClick={openClaimDialog}
                                            disabled={selectedExpenseCount === 0}
                                        >
                                            Mark selected as claimed
                                        </Button>
                                    </div>
                                </div>

                                <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
                                    <ul className="divide-y divide-border">
                                        {filteredExpenses.map((expense) => {
                                            const business = expense.businessId ? businessInfosById.get(expense.businessId) : null;
                                            const client = expense.clientId ? clientsById.get(expense.clientId) : null;
                                            const project = expense.projectId ? projectsById.get(expense.projectId) : null;
                                            const category = expense.categoryId ? expenseCategoriesById.get(expense.categoryId) : null;
                                            const categoryColor = getExpenseCategoryColor(category);
                                            const taxClaimStatus = getExpenseTaxClaimStatus(expense);
                                            const taxReturnPeriod = expense.taxClaimPeriodId ? taxReturnPeriodsById.get(expense.taxClaimPeriodId) : null;

                                            return (
                                                <li
                                                    key={expense.id}
                                                    className="flex flex-wrap items-start justify-between gap-3 border-l-4 border-l-border px-4 py-3 transition-colors hover:bg-muted/25"
                                                    style={categoryColor ? { borderLeftColor: categoryColor } : undefined}
                                                >
                                                    <div className="pt-0.5">
                                                        <Checkbox
                                                            checked={selectedExpenseIds.includes(expense.id)}
                                                            onCheckedChange={(checked) => toggleExpenseSelection(expense.id, checked === true)}
                                                            aria-label={`Select ${expense.title}`}
                                                        />
                                                    </div>
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <p className="text-sm font-semibold text-foreground">{expense.title}</p>
                                                            <StatusBadge status={expense.paymentStatus === 'paid' ? 'paid' : 'unpaid'} />
                                                            {expense.billable ? (
                                                                <StatusBadge status={expense.billingStatus === 'billed' ? 'billed' : 'billable'} />
                                                            ) : null}
                                                            <StatusBadge
                                                                status={taxClaimStatus}
                                                                label={getExpenseTaxClaimStatusLabel(taxClaimStatus)}
                                                            />
                                                        </div>
                                                        <p className="mt-0.5 text-xs text-muted-foreground">
                                                            {expense.supplierName || 'No supplier'}
                                                            {' · '}
                                                            {project?.title || client?.title || business?.businessName || business?.name || business?.title || EMPTY_BUSINESS}
                                                            {' · '}
                                                            {category ? <CategoryLabel category={category} showColor={false} /> : EMPTY_CATEGORY}
                                                            {taxReturnPeriod ? ` · ${taxReturnPeriod.title}` : ''}
                                                            {' · '}
                                                            {toDisplayDate(expense.date)}
                                                            {expense.paidOn ? ` (Paid ${toDisplayDate(expense.paidOn)})` : ''}
                                                        </p>
                                                    </div>
                                                    <div className="text-right tabular-nums">
                                                        <p className="text-sm font-semibold text-foreground">{renderSensitiveValue(formatCurrency(expense.amount || 0, expense.currency || preferredCurrency))}</p>
                                                        <p className="text-xs text-muted-foreground">Tax {renderSensitiveValue(formatCurrency(getExpenseTaxAmount(expense), expense.currency || preferredCurrency))}</p>
                                                    </div>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </div>
                            </div>
                        )
                    )}

                    {activeTab === 'hours' && (
                        hoursRows.length === 0 ? (
                            <Notice title="No time entries in this period" description="Adjust the period or project/client filters to expand the slice" compact />
                        ) : (
                            <div className="space-y-4">
                                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                                    <div className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
                                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Total worked</p>
                                        <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">{formatDuration(totalHoursMs)}</p>
                                        <p className="mt-1 text-xs text-muted-foreground">{pluralize(hoursRows.length, 'project')}</p>
                                    </div>
                                    <div className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
                                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Billable</p>
                                        <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">{formatDuration(billableHoursMs)}</p>
                                        <p className="mt-1 text-xs text-muted-foreground">{hoursUtilizationPercent}% of total</p>
                                    </div>
                                    <div className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
                                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Non-billable</p>
                                        <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">{formatDuration(nonBillableHoursMs)}</p>
                                        <p className="mt-1 text-xs text-muted-foreground">Internal &amp; non-billable time</p>
                                    </div>
                                    <div className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
                                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Still unbilled</p>
                                        <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">{formatDuration(totalUninvoicedHoursMs)}</p>
                                        <p className="mt-1 text-xs text-muted-foreground">Eligible for invoicing</p>
                                    </div>
                                </div>

                                <HoursWorkedTable rows={hoursRows} />
                            </div>
                        )
                    )}

                    {activeTab === 'to-invoice' && (
                        toInvoiceRows.length === 0 ? (
                            <Notice title="No uninvoiced work found" description="Nothing billable is currently left open inside the selected slice" compact />
                        ) : (
                            <div className="space-y-4">
                                <div className="grid gap-3 sm:grid-cols-3">
                                    <div className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
                                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Estimated total</p>
                                        <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">
                                            {renderSensitiveValue(formatMoneyBreakdown(totalUninvoicedValueByCurrency))}
                                        </p>
                                        <p className="mt-1 text-xs text-muted-foreground">{pluralize(toInvoiceRows.length, 'billing group')}</p>
                                    </div>
                                    <div className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
                                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Uninvoiced time</p>
                                        <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">{formatDuration(totalUninvoicedHoursMs)}</p>
                                        <p className="mt-1 text-xs text-muted-foreground">
                                            Est. {renderSensitiveValue(formatMoneyBreakdown(totalUninvoicedEstimatedByCurrency))}
                                        </p>
                                    </div>
                                    <div className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
                                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Billable expenses</p>
                                        <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">
                                            {renderSensitiveValue(formatMoneyBreakdown(totalUninvoicedExpenseByCurrency))}
                                        </p>
                                        <p className="mt-1 text-xs text-muted-foreground">{pluralize(unbilledExpenseRows.length, 'expense')} ready to bill</p>
                                    </div>
                                </div>

                                <ToInvoiceTable rows={toInvoiceRows} formatMoney={formatMoneyBreakdown} />
                            </div>
                        )
                    )}
                </div>

                <Dialog open={isClaimDialogOpen} onOpenChange={(open) => {
                    if (!open) {
                        closeClaimDialog();
                    }
                }}>
                    <DialogContent className="sm:max-w-lg">
                        <DialogHeader>
                            <DialogTitle>Mark selected expenses as claimed</DialogTitle>
                        </DialogHeader>

                        <div className="space-y-4">
                            <Notice
                                title={`${selectedExpenseCount} expense${selectedExpenseCount === 1 ? '' : 's'} selected`}
                                description="Pick an existing tax return period or create a new one for this claim batch."
                                compact
                            />

                            <div className="space-y-2">
                                <Label htmlFor="tax-return-period-select">Tax return period</Label>
                                <Select value={selectedTaxReturnPeriodId} onValueChange={setSelectedTaxReturnPeriodId}>
                                    <SelectTrigger id="tax-return-period-select">
                                        <SelectValue placeholder="Choose a tax return period" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value={NEW_TAX_RETURN_PERIOD_VALUE}>Create new period</SelectItem>
                                        {availableTaxReturnPeriods.map((taxReturnPeriod) => (
                                            <SelectItem key={taxReturnPeriod.id} value={taxReturnPeriod.id}>
                                                {taxReturnPeriod.title}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            {selectedTaxReturnPeriodId === NEW_TAX_RETURN_PERIOD_VALUE ? (
                                <div className="space-y-4 rounded-lg border border-border p-4">
                                    <div className="space-y-2">
                                        <Label htmlFor="tax-return-period-title">Period title</Label>
                                        <Input
                                            id="tax-return-period-title"
                                            value={claimPeriodDraft.title}
                                            onChange={(event) => setClaimPeriodDraft((current) => ({
                                                ...current,
                                                title: event.target.value,
                                            }))}
                                            placeholder="May 2026 VAT return"
                                        />
                                    </div>

                                    <div className="grid gap-4 sm:grid-cols-2">
                                        <div className="space-y-2">
                                            <Label htmlFor="tax-return-period-start">Start date</Label>
                                            <NativeDateInput
                                                id="tax-return-period-start"
                                                value={claimPeriodDraft.startDate}
                                                onChange={(event) => setClaimPeriodDraft((current) => ({
                                                    ...current,
                                                    startDate: event.target.value,
                                                }))}
                                            />
                                        </div>

                                        <div className="space-y-2">
                                            <Label htmlFor="tax-return-period-end">End date</Label>
                                            <NativeDateInput
                                                id="tax-return-period-end"
                                                value={claimPeriodDraft.endDate}
                                                onChange={(event) => setClaimPeriodDraft((current) => ({
                                                    ...current,
                                                    endDate: event.target.value,
                                                }))}
                                            />
                                        </div>
                                    </div>

                                    <div className="space-y-2">
                                        <Label htmlFor="tax-return-period-type">Period type</Label>
                                        <Select
                                            value={claimPeriodDraft.type}
                                            onValueChange={(value) => setClaimPeriodDraft((current) => ({
                                                ...current,
                                                type: value,
                                            }))}
                                        >
                                            <SelectTrigger id="tax-return-period-type">
                                                <SelectValue placeholder="Period type" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="vat">VAT</SelectItem>
                                                <SelectItem value="income-tax">Income tax</SelectItem>
                                                <SelectItem value="sales-tax">Sales tax</SelectItem>
                                                <SelectItem value="other">Other</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>

                                    <div className="space-y-2">
                                        <Label htmlFor="tax-return-period-notes">Notes</Label>
                                        <Textarea
                                            id="tax-return-period-notes"
                                            value={claimPeriodDraft.notes}
                                            onChange={(event) => setClaimPeriodDraft((current) => ({
                                                ...current,
                                                notes: event.target.value,
                                            }))}
                                            placeholder="Optional filing notes"
                                        />
                                    </div>
                                </div>
                            ) : null}

                            <div className="flex justify-end gap-2">
                                <Button type="button" variant="outline" onClick={closeClaimDialog}>
                                    Cancel
                                </Button>
                                <Button type="button" onClick={markSelectedExpensesAsClaimed}>
                                    Mark as claimed
                                </Button>
                            </div>
                        </div>
                    </DialogContent>
                </Dialog>
            </div>
        </div>
    );
}

export default AdvancedReportsWorkspace;
