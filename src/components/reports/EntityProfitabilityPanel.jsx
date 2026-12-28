import { lazy, Suspense, useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import { Cloud, Rocket } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { EmptyState } from '@/components/ui/empty-state';
import {
    ArrowUpRightIcon,
    BanknotesIcon,
    ChartBarIcon,
    ClockIcon,
    DocumentTextIcon,
} from '@/components/ui/icons';
import { BILLING_FEATURES } from '@/config/billingFeatures';
import { useBilling } from '@/contexts/BillingContext';
import {
    evaluateEntitlementFeature,
    evaluateGetProAction,
    getEntitlementRecovery,
} from '@/domain/entitlements/entitlementPolicy';
import { formatCurrency } from '@/utils/currencyUtils';
import { buildEntityProfitabilitySnapshot } from '@/domain/reports/entityProfitability';
import MetricsDisplay from '@/components/MetricsDisplay';
import useIsMobileLayout from '@/hooks/useIsMobileLayout';
import { cn } from '@/lib/utils';

const EntityProfitabilityChart = lazy(() => import('./charts/EntityProfitabilityChart'));

function formatHours(hours) {
    if (!Number.isFinite(hours) || hours <= 0) {
        return '0h';
    }

    const rounded = Math.round(hours * 10) / 10;
    return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}h`;
}

/**
 * Per-project or per-client Profitability & Analytics tab panel.
 */
function EntityProfitabilityPanel({
    scope,
    currency,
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
    onOpenReports = null,
    onNavigateToProject = null,
    onOpenBilling = null,
    onOpenSync = null,
    enforcementEnabled = BILLING_FEATURES.advancedReportsEnforcement,
    entitlementResolution = null,
}) {
    const isMobileLayout = useIsMobileLayout();
    const billing = useBilling();
    const resolution = entitlementResolution ?? billing.resolution;
    const isProfitabilityAllowed = !enforcementEnabled
        || evaluateEntitlementFeature(resolution, 'reports.access').allowed;
    const [monthsCount, setMonthsCount] = useState(6);
    const [chartMode, setChartMode] = useState('cashflow');

    const snapshot = useMemo(() => {
        if (!isProfitabilityAllowed) {
            return null;
        }

        return buildEntityProfitabilitySnapshot({
            scope,
            currency,
            project,
            client,
            projects,
            clients,
            tasks,
            timeEntries,
            invoices,
            expenses,
            unbilledWorkAmount,
            exchangeRates,
            monthsCount,
        });
    }, [
        isProfitabilityAllowed,
        scope,
        currency,
        project,
        client,
        projects,
        clients,
        tasks,
        timeEntries,
        invoices,
        expenses,
        unbilledWorkAmount,
        exchangeRates,
        monthsCount,
    ]);

    const isProjectScope = scope === 'project';

    const timeAnalyticsSection = timeEntries.length > 0 ? (
        <MetricsDisplay
            title="Time Analytics"
            project={isProjectScope ? project : undefined}
            timeEntries={timeEntries}
            clients={clients}
        />
    ) : (
        <Card>
            <CardHeader className={cn(isMobileLayout && 'px-3 py-3')}>
                <CardTitle className="text-lg">Time Analytics</CardTitle>
            </CardHeader>
            <CardContent className={cn(isMobileLayout && 'px-3 pb-3 pt-0')}>
                <EmptyState
                    icon={ClockIcon}
                    description={`No time entries for this ${scope} yet`}
                    className="py-8"
                />
            </CardContent>
        </Card>
    );

    if (!isProfitabilityAllowed || !snapshot) {
        const proPlan = billing.catalog?.plans?.find((plan) => plan.plan === 'pro') ?? null;
        const getProAction = evaluateGetProAction({
            entitlementState: billing.entitlementState,
            hasCanonicalStatus: Boolean(billing.status),
            hasCheckoutOffer: Boolean(billing.status?.actions?.checkoutOffer),
            catalogPurchaseEnabled: billing.catalog?.purchaseEnabled === true,
            proOfferCount: proPlan?.offers?.length ?? 0,
            isPermanentComplimentaryPro: resolution.kind === 'canonical'
                && resolution.snapshot.source === 'grant'
                && resolution.snapshot.sourceExpiresAt === null,
        });
        const recovery = getEntitlementRecovery(billing.entitlementState);
        const suspended = recovery.kind === 'billing';
        const reconnectRequired = recovery.kind === 'reconnect';
        const reconnecting = recovery.kind === 'reconnecting';
        const offline = recovery.kind === 'offline';

        const cta = suspended
            ? { label: 'Manage billing', onClick: onOpenBilling, icon: null }
            : getProAction.visible
                ? { label: 'Get Pro', onClick: onOpenBilling, icon: Rocket }
                : reconnectRequired
                    ? { label: 'Reconnect Cloud Sync', onClick: onOpenSync, icon: Cloud }
                    : reconnecting || offline
                        ? null
                        : { label: 'View Pro options', onClick: onOpenBilling, icon: Rocket };

        return (
            <div className={cn('space-y-6', isMobileLayout && 'space-y-4')} data-testid={`${scope}-profitability-preview`}>
                <Card>
                    <CardContent className={cn(isMobileLayout ? 'p-4' : 'p-6')}>
                        <p className="text-xs font-semibold uppercase tracking-wider text-theme-accent">
                            TaskTime Pro
                        </p>
                        <h3 className="mt-1.5 text-lg font-semibold text-foreground">
                            {isProjectScope ? 'Project Profitability & Cashflow Trends' : 'Client Profitability & Cashflow Trends'}
                        </h3>
                        <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
                            {isProjectScope
                                ? 'Unlock net profit, effective hourly rate, billable utilization, and 6M/12M revenue vs expenses charts for this project.'
                                : 'Unlock net profit, effective hourly rate, average payment time, project profitability rankings, and 6M/12M cashflow charts for this client.'}
                        </p>
                        <div className="mt-3.5 flex flex-wrap gap-2 text-xs text-muted-foreground">
                            <span className="rounded-full border border-border bg-muted/40 px-2.5 py-1">Net profit &amp; margin</span>
                            <span className="rounded-full border border-border bg-muted/40 px-2.5 py-1">Effective hourly rate</span>
                            <span className="rounded-full border border-border bg-muted/40 px-2.5 py-1">6M &amp; 12M trend charts</span>
                            <span className="rounded-full border border-border bg-muted/40 px-2.5 py-1">
                                {isProjectScope ? 'Task effort breakdown' : 'Project profitability breakdown'}
                            </span>
                        </div>
                        {cta && cta.onClick ? (
                            <div className="mt-4">
                                <Button
                                    type="button"
                                    size="sm"
                                    leadingIcon={cta.icon || undefined}
                                    onClick={cta.onClick}
                                >
                                    {cta.label}
                                </Button>
                            </div>
                        ) : null}
                    </CardContent>
                </Card>

                {timeAnalyticsSection}
            </div>
        );
    }

    const effectiveChartMode = snapshot.hasUnconvertedCurrencies && chartMode === 'cashflow'
        ? 'hours'
        : chartMode;

    const hasMonthlyChartActivity = snapshot.monthlySeries.some((point) => (
        effectiveChartMode === 'cashflow'
            ? point.revenue > 0 || point.expenses > 0
            : point.totalHours > 0
    ));

    const pipelineTotal = snapshot.unbilledWorkAmount + snapshot.pendingRevenue;

    return (
        <div className={cn('space-y-6', isMobileLayout && 'space-y-4')} data-testid={`${scope}-profitability-panel`}>
            {/* Top Controls Strip */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h3 className="text-base font-semibold text-foreground">
                        {isProjectScope ? 'Project Profitability & Time' : 'Client Profitability & Time'}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                        Paid revenue, expenses, utilization, and effective rate across this {scope}
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <div
                        role="group"
                        aria-label="Trend lookback"
                        className="inline-flex items-center rounded-lg border border-border bg-muted/40 p-0.5"
                    >
                        {[6, 12].map((months) => {
                            const isSelected = monthsCount === months;
                            return (
                                <button
                                    key={months}
                                    type="button"
                                    onClick={() => setMonthsCount(months)}
                                    aria-pressed={isSelected}
                                    className={cn(
                                        'rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                                        isSelected
                                            ? 'bg-card text-foreground shadow-sm'
                                            : 'text-muted-foreground hover:text-foreground'
                                    )}
                                >
                                    {months}M
                                </button>
                            );
                        })}
                    </div>

                    {onOpenReports ? (
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            trailingIcon={ArrowUpRightIcon}
                            onClick={onOpenReports}
                        >
                            Open in Reports
                        </Button>
                    ) : null}
                </div>
            </div>

            {snapshot.hasUnconvertedCurrencies ? (
                <Notice
                    compact
                    title="Mixed currencies detected"
                    description={`Some records use a currency other than ${snapshot.currency} without an active exchange rate, so combined net profit is withheld until rates load`}
                />
            ) : null}

            {/* 4 Executive Profitability KPIs */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card>
                    <CardContent className="p-4">
                        <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
                            <span>Net Profit</span>
                            <BanknotesIcon className="h-4 w-4 status-info-text-strong" aria-hidden="true" />
                        </div>
                        <div className="mt-2 text-xl font-semibold tabular-nums text-foreground sensitive-data">
                            {snapshot.netProfit !== null
                                ? formatCurrency(snapshot.netProfit, snapshot.currency)
                                : 'Mixed'}
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                            {snapshot.profitMarginPct !== null
                                ? `${snapshot.profitMarginPct}% margin on paid revenue`
                                : snapshot.paidRevenue > 0
                                    ? 'Currency conversion needed for margin'
                                    : 'No paid revenue recorded yet'}
                        </p>
                    </CardContent>
                </Card>

                <Card>
                    <CardContent className="p-4">
                        <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
                            <span>Effective Rate</span>
                            <ChartBarIcon className="h-4 w-4 status-info-text-strong" aria-hidden="true" />
                        </div>
                        <div className="mt-2 text-xl font-semibold tabular-nums text-foreground sensitive-data">
                            {snapshot.effectiveHourlyRate !== null
                                ? `${formatCurrency(snapshot.effectiveHourlyRate, snapshot.currency)}/h`
                                : '—'}
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                            {snapshot.configuredHourlyRate !== null
                                ? `Configured rate: ${formatCurrency(snapshot.configuredHourlyRate, snapshot.currency)}/h`
                                : snapshot.totalHours > 0
                                    ? `Across ${formatHours(snapshot.totalHours)} tracked`
                                    : 'Track hours and collect invoices to calculate'}
                        </p>
                    </CardContent>
                </Card>

                <Card>
                    <CardContent className="p-4">
                        <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
                            <span>Billable Utilization</span>
                            <ClockIcon className="h-4 w-4 status-info-text-strong" aria-hidden="true" />
                        </div>
                        <div className="mt-2 text-xl font-semibold tabular-nums text-foreground">
                            {snapshot.utilizationPct !== null ? `${Math.round(snapshot.utilizationPct)}%` : '—'}
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                            {snapshot.totalHours > 0
                                ? `${formatHours(snapshot.billableHours)} billable of ${formatHours(snapshot.totalHours)}`
                                : 'No tracked time yet'}
                        </p>
                    </CardContent>
                </Card>

                <Card>
                    <CardContent className="p-4">
                        <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
                            <span>{isProjectScope ? 'Open Pipeline' : 'Payment & Pipeline'}</span>
                            <DocumentTextIcon className="h-4 w-4 status-info-text-strong" aria-hidden="true" />
                        </div>
                        <div className="mt-2 text-xl font-semibold tabular-nums text-foreground sensitive-data">
                            {formatCurrency(pipelineTotal, snapshot.currency)}
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                            {!isProjectScope && snapshot.averageDaysToPay !== null
                                ? `Avg ${snapshot.averageDaysToPay}d to pay${snapshot.overdueCount > 0 ? ` · ${snapshot.overdueCount} overdue` : ''}`
                                : snapshot.overdueCount > 0
                                    ? `${snapshot.overdueCount} overdue ${snapshot.overdueCount === 1 ? 'invoice' : 'invoices'}`
                                    : 'Unbilled work plus unpaid invoices'}
                        </p>
                    </CardContent>
                </Card>
            </div>

            {/* Trend Chart + Ranked Breakdown */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
                <Card className="lg:col-span-3">
                    <CardHeader className={cn('pb-3', isMobileLayout && 'px-3 py-3')}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <CardTitle className="text-base">
                                    {effectiveChartMode === 'cashflow' ? 'Monthly Cashflow' : 'Monthly Hours'}
                                </CardTitle>
                                <p className="mt-0.5 text-xs text-muted-foreground">
                                    Last {monthsCount} months
                                </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-3">
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground" role="group" aria-label="Trend chart legend">
                                    {effectiveChartMode === 'cashflow' ? (
                                        <>
                                            <span className="inline-flex items-center gap-1.5">
                                                <span className="h-2.5 w-2.5 rounded-sm bg-[hsl(var(--chart-series-1))]" />
                                                Paid revenue
                                            </span>
                                            <span className="inline-flex items-center gap-1.5">
                                                <span className="h-2.5 w-2.5 rounded-sm bg-[hsl(var(--chart-series-2))]" />
                                                Expenses
                                            </span>
                                            <span className="inline-flex items-center gap-1.5">
                                                <span className="h-2 w-2 rounded-full bg-[hsl(var(--chart-series-3))]" />
                                                Net
                                            </span>
                                        </>
                                    ) : (
                                        <>
                                            <span className="inline-flex items-center gap-1.5">
                                                <span className="h-2.5 w-2.5 rounded-sm bg-[hsl(var(--chart-series-1))]" />
                                                Billable
                                            </span>
                                            <span className="inline-flex items-center gap-1.5">
                                                <span className="h-2.5 w-2.5 rounded-sm bg-[hsl(var(--chart-series-2))]" />
                                                Non-billable
                                            </span>
                                        </>
                                    )}
                                </div>

                                <div
                                    role="group"
                                    aria-label="Chart metric"
                                    className="inline-flex items-center rounded-lg border border-border bg-muted/40 p-0.5"
                                >
                                    <button
                                        type="button"
                                        disabled={snapshot.hasUnconvertedCurrencies}
                                        onClick={() => setChartMode('cashflow')}
                                        aria-pressed={effectiveChartMode === 'cashflow'}
                                        className={cn(
                                            'rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50',
                                            effectiveChartMode === 'cashflow'
                                                ? 'bg-card text-foreground shadow-sm'
                                                : 'text-muted-foreground hover:text-foreground'
                                        )}
                                    >
                                        Cashflow
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setChartMode('hours')}
                                        aria-pressed={effectiveChartMode === 'hours'}
                                        className={cn(
                                            'rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                                            effectiveChartMode === 'hours'
                                                ? 'bg-card text-foreground shadow-sm'
                                                : 'text-muted-foreground hover:text-foreground'
                                        )}
                                    >
                                        Hours
                                    </button>
                                </div>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className={cn(isMobileLayout && 'px-3 pb-3 pt-0')}>
                        {hasMonthlyChartActivity ? (
                            <Suspense
                                fallback={(
                                    <div className="flex h-[220px] items-center justify-center text-xs text-muted-foreground">
                                        Loading trend chart...
                                    </div>
                                )}
                            >
                                <EntityProfitabilityChart
                                    mode={effectiveChartMode}
                                    data={snapshot.monthlySeries}
                                    currency={snapshot.currency}
                                />
                            </Suspense>
                        ) : (
                            <EmptyState
                                icon={ChartBarIcon}
                                title="No activity in this window"
                                description={`No ${effectiveChartMode === 'cashflow' ? 'paid invoices or expenses' : 'tracked hours'} found in the last ${monthsCount} months`}
                                className="py-10"
                            />
                        )}
                    </CardContent>
                </Card>

                <Card className="lg:col-span-2">
                    <CardHeader className={cn('pb-3', isMobileLayout && 'px-3 py-3')}>
                        <CardTitle className="text-base">
                            {isProjectScope ? 'Top Tasks by Time' : 'Projects Breakdown'}
                        </CardTitle>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                            {isProjectScope
                                ? 'Share of tracked hours across project tasks'
                                : 'Revenue, net profit, and tracked hours per project'}
                        </p>
                    </CardHeader>
                    <CardContent className={cn(isMobileLayout && 'px-3 pb-3 pt-0')}>
                        {snapshot.breakdownRows.length === 0 ? (
                            <EmptyState
                                icon={ClockIcon}
                                title={isProjectScope ? 'No task hours yet' : 'No project activity yet'}
                                description={isProjectScope
                                    ? 'Track time on tasks to see where effort goes'
                                    : 'Track hours or collect invoices on client projects to compare profitability'}
                                className="py-10"
                            />
                        ) : (
                            <div className="space-y-3">
                                {snapshot.breakdownRows.map((row) => {
                                    const canOpenProject = !isProjectScope && typeof onNavigateToProject === 'function';
                                    const barWidth = Math.max(4, Math.min(100, row.sharePct));
                                    const content = (
                                        <>
                                            <div className="flex items-baseline justify-between gap-2 text-sm">
                                                <span className="truncate font-medium text-foreground">{row.label}</span>
                                                <span className="shrink-0 text-xs font-semibold tabular-nums text-foreground sensitive-data">
                                                    {isProjectScope
                                                        ? formatHours(row.hours)
                                                        : row.revenue > 0
                                                            ? formatCurrency(row.revenue, snapshot.currency)
                                                            : formatHours(row.hours)}
                                                </span>
                                            </div>
                                            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                                                <div
                                                    className="h-full rounded-full status-info-fill"
                                                    style={{
                                                        width: `${barWidth}%`,
                                                        ...(row.color ? { backgroundColor: row.color } : {}),
                                                    }}
                                                />
                                            </div>
                                            <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                                                <span className="truncate">
                                                    {isProjectScope
                                                        ? row.subtitle || `${Math.round(row.sharePct)}% of project time`
                                                        : row.netProfit !== null
                                                            ? `Net ${formatCurrency(row.netProfit, snapshot.currency)} · ${formatHours(row.hours)}`
                                                            : `${formatHours(row.hours)} tracked`}
                                                </span>
                                                <span className="shrink-0 tabular-nums">{Math.round(row.sharePct)}%</span>
                                            </div>
                                        </>
                                    );

                                    if (canOpenProject) {
                                        return (
                                            <button
                                                key={row.id}
                                                type="button"
                                                onClick={() => onNavigateToProject(row.id)}
                                                className="block w-full rounded-lg p-1.5 -mx-1.5 text-left transition-colors hover:bg-accent/60 cursor-pointer"
                                            >
                                                {content}
                                            </button>
                                        );
                                    }

                                    return (
                                        <div key={row.id} className="py-0.5">
                                            {content}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>

            {/* Detailed Time Analytics (existing MetricsDisplay) */}
            {timeAnalyticsSection}
        </div>
    );
}

EntityProfitabilityPanel.propTypes = {
    client: PropTypes.object,
    clients: PropTypes.array,
    currency: PropTypes.string.isRequired,
    enforcementEnabled: PropTypes.bool,
    entitlementResolution: PropTypes.object,
    exchangeRates: PropTypes.object,
    expenses: PropTypes.array,
    invoices: PropTypes.array,
    onNavigateToProject: PropTypes.func,
    onOpenBilling: PropTypes.func,
    onOpenReports: PropTypes.func,
    onOpenSync: PropTypes.func,
    project: PropTypes.object,
    projects: PropTypes.array,
    scope: PropTypes.oneOf(['project', 'client']).isRequired,
    tasks: PropTypes.array,
    timeEntries: PropTypes.array,
    unbilledWorkAmount: PropTypes.number,
};

export default EntityProfitabilityPanel;
