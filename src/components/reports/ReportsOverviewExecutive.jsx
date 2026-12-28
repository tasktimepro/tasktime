import { lazy, Suspense, useState } from 'react';
import ErrorBoundary from '@/components/ErrorBoundary';
import {
    ArrowDownRightIcon,
    ArrowUpRightIcon,
    BanknotesIcon,
    ChartBarIcon,
    ClockIcon,
    DocumentTextIcon,
    HandCoinsIcon,
    MinusIcon,
} from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { cn } from '@/lib/utils';

const ReportsCashflowChart = lazy(() => import('./charts/ReportsCashflowChart'));
const ReportsHoursTrendChart = lazy(() => import('./charts/ReportsHoursTrendChart'));

function TrendIndicator({ delta }) {
    if (!delta) {
        return null;
    }

    const Icon = delta.direction === 'up'
        ? ArrowUpRightIcon
        : delta.direction === 'down'
            ? ArrowDownRightIcon
            : MinusIcon;
    const toneClass = delta.direction === 'up'
        ? 'status-success-text-strong'
        : delta.direction === 'down'
            ? 'status-danger-text-strong'
            : '';

    return (
        <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
            <span className={cn('inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap', toneClass)}>
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {delta.label}
            </span>
            <span className="truncate">{delta.comparisonLabel}</span>
        </span>
    );
}

function MiniSparkline({ values, strokeClassName = 'status-info-text-strong' }) {
    if (!values || values.length < 2) {
        return null;
    }

    const peak = Math.max(1, ...values.map((value) => Math.max(0, value || 0)));
    const step = 100 / Math.max(1, values.length - 1);
    const points = values
        .map((value, index) => `${(index * step).toFixed(1)},${(28 - (Math.max(0, value || 0) / peak) * 24).toFixed(1)}`)
        .join(' ');

    return (
        <svg viewBox="0 0 100 32" className={cn('sensitive-data h-8 w-20 shrink-0', strokeClassName)} aria-hidden="true">
            <polyline points={points} stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}

function UtilizationRing({ percent }) {
    const clamped = Math.max(0, Math.min(100, Math.round(percent || 0)));

    return (
        <div className="relative flex h-12 w-12 shrink-0 items-center justify-center" aria-hidden="true">
            <svg viewBox="0 0 64 64" className="h-12 w-12 -rotate-90">
                <circle cx="32" cy="32" r="26" fill="none" stroke="hsl(var(--muted))" strokeWidth="6" />
                <circle
                    cx="32"
                    cy="32"
                    r="26"
                    fill="none"
                    stroke="hsl(var(--status-info-accent))"
                    strokeWidth="6"
                    pathLength="100"
                    strokeDasharray={`${clamped} 100`}
                    strokeLinecap="round"
                />
            </svg>
            <span className="absolute text-[11px] font-semibold tabular-nums text-foreground">{clamped}%</span>
        </div>
    );
}

function SegmentedToggle({ ariaLabel, options, value, onChange }) {
    return (
        <div
            role="group"
            aria-label={ariaLabel}
            className="inline-flex items-center rounded-lg border border-border bg-muted/40 p-0.5 text-xs"
        >
            {options.map((option) => {
                const active = option.value === value;

                return (
                    <button
                        key={option.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChange(option.value)}
                        className={cn(
                            'rounded-md px-2.5 py-1 font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring',
                            active
                                ? 'bg-background text-foreground shadow-sm'
                                : 'text-muted-foreground hover:text-foreground'
                        )}
                    >
                        {option.label}
                    </button>
                );
            })}
        </div>
    );
}

function ChartFallbackNotice({ message }) {
    return (
        <div className="flex h-52 items-center justify-center rounded-lg bg-muted/25 p-4 text-center text-sm text-muted-foreground">
            {message}
        </div>
    );
}

const BREAKDOWN_OPTIONS = [
    { value: 'clients', label: 'Clients' },
    { value: 'projects', label: 'Projects' },
    { value: 'expenses', label: 'Expenses' },
];

const BASIS_OPTIONS = [
    { value: 'paid', label: 'Paid' },
    { value: 'issued', label: 'Issued' },
];

const WINDOW_OPTIONS = [
    { value: 6, label: '6M' },
    { value: 12, label: '12M' },
];

/**
 * Executive Overview layout for Pro Reports: 4 KPI cards with trends,
 * multi-month cashflow & profit chart, stacked hours chart, segmented share bars,
 * and a compact financial snapshot row.
 */
export default function ReportsOverviewExecutive({
    kpis,
    snapshotCards,
    cashflowSeries,
    hoursSeries,
    trendWindow,
    trendWindowMonths,
    onTrendWindowMonthsChange,
    isLoadingHistory = false,
    breakdowns,
    periodLabel,
    onNavigateSection,
    onSelectBreakdownItem = null,
}) {
    const [cashflowBasis, setCashflowBasis] = useState('paid');
    const [breakdownTab, setBreakdownTab] = useState('clients');
    const [showAllBreakdown, setShowAllBreakdown] = useState(false);

    const activeBreakdownItems = breakdowns[breakdownTab] || [];
    const visibleBreakdownItems = showAllBreakdown ? activeBreakdownItems : activeBreakdownItems.slice(0, 5);
    const hasAnyHours = hoursSeries.months.some((month) => month.totalMs > 0);
    const hasAnyCashflow = cashflowSeries.months.some(
        (month) => month.receivedValue !== 0 || month.issuedValue !== 0 || month.expensesValue !== 0
    );

    const cashflowFallbackMessage = cashflowSeries.currencyResolution.reason === 'multiple-currencies'
        ? 'Monthly amounts use multiple currencies. Switch to Preferred currency or narrow filters to view the combined chart.'
        : 'Exchange rates are unavailable for one or more currencies. A combined monthly chart cannot be drawn safely.';

    const breakdownEmptyTitle = breakdownTab === 'clients'
        ? 'No client revenue in this period'
        : breakdownTab === 'projects'
            ? 'No project revenue in this period'
            : 'No expenses in this period';

    return (
        <div className="space-y-4">
            {/* Band 1: 4 Executive KPI Cards */}
            <section
                aria-label="Key report metrics"
                tabIndex={0}
                className="-mx-4 flex min-w-0 snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-[2px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring md:mx-0 md:grid md:grid-cols-2 md:overflow-visible md:px-0 md:pb-0 md:scroll-px-0 xl:grid-cols-4"
            >
                <div className="relative flex min-w-0 basis-64 shrink-0 snap-start flex-col rounded-xl border bg-card p-4 shadow-sm">
                    <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                        <BanknotesIcon className="h-4 w-4 shrink-0 status-info-text-strong" />
                        <h3>Received</h3>
                    </div>
                    <div className="mt-3 flex min-w-0 flex-1 items-center justify-between gap-3">
                        <div className="min-w-0 flex-1 break-words text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                            {kpis.received.value}
                        </div>
                        {cashflowSeries.currencyResolution.canChart ? (
                            <MiniSparkline values={cashflowSeries.receivedSparkline} strokeClassName="status-info-text-strong" />
                        ) : null}
                    </div>
                    <div className="mt-2 space-y-1">
                        <TrendIndicator delta={kpis.received.delta} />
                        <p className="text-xs text-muted-foreground">{kpis.received.subtitle}</p>
                    </div>
                </div>

                <div className="relative flex min-w-0 basis-64 shrink-0 snap-start flex-col rounded-xl border bg-card p-4 shadow-sm">
                    <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                        <HandCoinsIcon className="h-4 w-4 shrink-0 status-info-text-strong" />
                        <h3>Expenses</h3>
                    </div>
                    <div className="mt-3 flex min-w-0 flex-1 items-center justify-between gap-3">
                        <div className="min-w-0 flex-1 break-words text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                            {kpis.expenses.value}
                        </div>
                        {cashflowSeries.currencyResolution.canChart ? (
                            <MiniSparkline values={cashflowSeries.expensesSparkline} strokeClassName="status-info-text-strong" />
                        ) : null}
                    </div>
                    <div className="mt-2 space-y-1">
                        <TrendIndicator delta={kpis.expenses.delta} />
                        <p className="text-xs text-muted-foreground">{kpis.expenses.subtitle}</p>
                    </div>
                </div>

                <div className="relative flex min-w-0 basis-64 shrink-0 snap-start flex-col rounded-xl border bg-card p-4 shadow-sm transition-colors hover:bg-muted/30">
                    <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                        <DocumentTextIcon className="h-4 w-4 shrink-0 status-info-text-strong" />
                        <h3>Outstanding</h3>
                    </div>
                    <div className="mt-3 flex min-w-0 flex-1 items-center justify-between gap-3">
                        <div className="min-w-0 flex-1 break-words text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                            {kpis.outstanding.value}
                        </div>
                    </div>
                    <div className="mt-2 space-y-1">
                        <p className={cn('text-xs font-medium', kpis.outstanding.hasOverdue ? 'status-danger-text-strong' : 'text-muted-foreground')}>
                            {kpis.outstanding.overdueLine}
                        </p>
                        <p className="text-xs text-muted-foreground">{kpis.outstanding.subtitle}</p>
                    </div>
                    {onNavigateSection ? (
                        <button
                            type="button"
                            aria-label="Open Outstanding and Aging report"
                            onClick={() => onNavigateSection('outstanding')}
                            className="absolute inset-0 cursor-pointer rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                        />
                    ) : null}
                </div>

                <div className="relative flex min-w-0 basis-64 shrink-0 snap-start flex-col rounded-xl border bg-card p-4 shadow-sm transition-colors hover:bg-muted/30">
                    <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                        <ClockIcon className="h-4 w-4 shrink-0 status-info-text-strong" />
                        <h3>Hours Worked</h3>
                    </div>
                    <div className="mt-3 flex min-w-0 flex-1 items-center justify-between gap-3">
                        <div className="min-w-0 flex-1 break-words text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                            {kpis.hoursWorked.value}
                        </div>
                        <UtilizationRing percent={kpis.hoursWorked.utilizationPercent} />
                    </div>
                    <div className="mt-2 space-y-1">
                        <TrendIndicator delta={kpis.hoursWorked.delta} />
                        <p className="text-xs text-muted-foreground">{kpis.hoursWorked.subtitle}</p>
                    </div>
                    {onNavigateSection ? (
                        <button
                            type="button"
                            aria-label="Open Hours Worked report"
                            onClick={() => onNavigateSection('hours')}
                            className="absolute inset-0 cursor-pointer rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                        />
                    ) : null}
                </div>
            </section>

            {/* Band 2: Hero Cashflow & Estimated Profit Chart */}
            <section
                aria-labelledby="reports-cashflow-title"
                className="min-w-0 rounded-xl border bg-card p-4 shadow-sm sm:p-5"
            >
                <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <h2 id="reports-cashflow-title" className="text-sm font-semibold text-foreground">
                            Cashflow & profit trend
                        </h2>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                            {trendWindow.subtitle}
                            {' · '}
                            {cashflowBasis === 'issued' ? 'Issued invoices vs expenses' : 'Payments received vs expenses'}
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground" role="group" aria-label="Cashflow chart legend">
                            <span className="inline-flex items-center gap-1.5">
                                <span className="h-2.5 w-2.5 rounded-sm bg-[hsl(var(--chart-series-1))]" />
                                {cashflowBasis === 'issued' ? 'Issued' : 'Received'}
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                                <span className="h-2.5 w-2.5 rounded-sm bg-[hsl(var(--chart-series-2))]" />
                                Expenses
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                                <span className="h-2 w-2 rounded-full bg-[hsl(var(--chart-series-3))]" />
                                Est. profit
                            </span>
                        </div>
                        <SegmentedToggle
                            ariaLabel="Cashflow basis"
                            options={BASIS_OPTIONS}
                            value={cashflowBasis}
                            onChange={setCashflowBasis}
                        />
                        {trendWindow.isTrailingWindow ? (
                            <SegmentedToggle
                                ariaLabel="Trend lookback window"
                                options={WINDOW_OPTIONS}
                                value={trendWindowMonths}
                                onChange={onTrendWindowMonthsChange}
                            />
                        ) : null}
                    </div>
                </div>

                {!cashflowSeries.currencyResolution.canChart ? (
                    <ChartFallbackNotice message={cashflowFallbackMessage} />
                ) : !hasAnyCashflow ? (
                    <EmptyState
                        icon={ChartBarIcon}
                        iconSize="sm"
                        title="No revenue or expenses in this window"
                        description="Record invoices or expenses or broaden your filters to see monthly cashflow trends"
                        className="py-10"
                    />
                ) : (
                    <ErrorBoundary fallback={<ChartFallbackNotice message="Cashflow chart could not be displayed." />}>
                        <Suspense fallback={<div role="status" className="flex h-60 items-center justify-center text-sm text-muted-foreground">Loading chart…</div>}>
                            <ReportsCashflowChart
                                months={cashflowSeries.months}
                                currency={cashflowSeries.currencyResolution.currency}
                                basis={cashflowBasis}
                            />
                        </Suspense>
                    </ErrorBoundary>
                )}
            </section>

            {/* Band 3: Two-Column Analytical Row (Hours Trend + Top Breakdowns) */}
            <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-5">
                <section
                    aria-labelledby="reports-hours-trend-title"
                    className="min-w-0 rounded-xl border bg-card p-4 shadow-sm sm:p-5 xl:col-span-3"
                >
                    <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                        <div>
                            <h2 id="reports-hours-trend-title" className="text-sm font-semibold text-foreground">
                                Hours & utilization
                            </h2>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                                {trendWindow.subtitle}
                                {' · '}
                                {isLoadingHistory ? 'Updating history…' : `${hoursSeries.utilizationPercent}% billable across window`}
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground" role="group" aria-label="Hours chart legend">
                            <span className="inline-flex items-center gap-1.5">
                                <span className="h-2.5 w-2.5 rounded-sm bg-[hsl(var(--status-info-accent))]" />
                                Billable
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                                <span className="h-2.5 w-2.5 rounded-sm bg-[hsl(var(--chart-non-billable))]" />
                                Non-billable
                            </span>
                        </div>
                    </div>

                    {!hasAnyHours ? (
                        <EmptyState
                            icon={ClockIcon}
                            iconSize="sm"
                            title="No tracked hours in this window"
                            description="Track time on tasks to view monthly billable utilization trends"
                            className="py-10"
                        />
                    ) : (
                        <ErrorBoundary fallback={<ChartFallbackNotice message="Hours chart could not be displayed." />}>
                            <Suspense fallback={<div role="status" className="flex h-52 items-center justify-center text-sm text-muted-foreground">Loading chart…</div>}>
                                <ReportsHoursTrendChart months={hoursSeries.months} />
                            </Suspense>
                        </ErrorBoundary>
                    )}
                </section>

                <section
                    aria-labelledby="reports-breakdowns-title"
                    className="flex min-w-0 flex-col rounded-xl border bg-card p-4 shadow-sm sm:p-5 xl:col-span-2"
                >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h2 id="reports-breakdowns-title" className="text-sm font-semibold text-foreground">
                                Top breakdowns
                            </h2>
                            <p className="mt-0.5 text-xs text-muted-foreground">{periodLabel}</p>
                        </div>
                        <SegmentedToggle
                            ariaLabel="Breakdown category"
                            options={BREAKDOWN_OPTIONS}
                            value={breakdownTab}
                            onChange={(next) => {
                                setBreakdownTab(next);
                                setShowAllBreakdown(false);
                            }}
                        />
                    </div>

                    {visibleBreakdownItems.length === 0 ? (
                        <EmptyState
                            icon={ChartBarIcon}
                            iconSize="sm"
                            title={breakdownEmptyTitle}
                            className="my-auto py-8"
                        />
                    ) : (
                        <ul className="mt-4 space-y-2">
                            {visibleBreakdownItems.map((item) => {
                                const barStyle = item.percentage !== null
                                    ? {
                                        width: `${Math.max(2, item.percentage)}%`,
                                        ...(item.color && /^#[a-f\d]{6}$/i.test(item.color) ? { backgroundColor: item.color } : {}),
                                    }
                                    : undefined;
                                const isInteractive = Boolean(onSelectBreakdownItem && item.id && item.id !== 'No client' && item.id !== 'No project' && item.id !== 'No category');
                                const rowContent = (
                                    <div className="space-y-1.5">
                                        <div className="flex items-start justify-between gap-3 text-xs">
                                            <span className="flex min-w-0 items-center gap-2 font-medium text-foreground">
                                                {item.color && /^#[a-f\d]{6}$/i.test(item.color) ? (
                                                    <span
                                                        className="h-2 w-2 shrink-0 rounded-full"
                                                        style={{ backgroundColor: item.color }}
                                                        aria-hidden="true"
                                                    />
                                                ) : null}
                                                <span className="truncate">{item.label}</span>
                                            </span>
                                            <span className="sensitive-data shrink-0 text-right font-semibold tabular-nums text-foreground">
                                                {item.formattedValue}
                                            </span>
                                        </div>
                                        {item.percentage !== null ? (
                                            <div className="flex items-center gap-2">
                                                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                                                    <div
                                                        className="sensitive-data h-full rounded-full bg-[hsl(var(--status-info-accent))]"
                                                        style={barStyle}
                                                    />
                                                </div>
                                                <span className="sensitive-data w-9 text-right text-xs tabular-nums text-muted-foreground">
                                                    {Math.round(item.percentage)}%
                                                </span>
                                            </div>
                                        ) : null}
                                    </div>
                                );

                                return (
                                    <li key={item.id}>
                                        {isInteractive ? (
                                            <button
                                                type="button"
                                                onClick={() => onSelectBreakdownItem(breakdownTab, item.id)}
                                                aria-label={`Filter by ${item.label}`}
                                                className="-mx-2 block w-[calc(100%+1rem)] cursor-pointer rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-muted/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
                                            >
                                                {rowContent}
                                            </button>
                                        ) : (
                                            <div className="py-1.5">{rowContent}</div>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    )}

                    {activeBreakdownItems.length > 5 ? (
                        <Button
                            type="button"
                            variant="link"
                            size="sm"
                            className="mt-3 h-auto self-start px-0"
                            onClick={() => setShowAllBreakdown((current) => !current)}
                        >
                            {showAllBreakdown ? 'Show less' : `Show all (${activeBreakdownItems.length})`}
                        </Button>
                    ) : null}
                </section>
            </div>

            {/* Band 4: Compact Financial Snapshot Strip */}
            <section aria-label="Period financial snapshot" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {snapshotCards.map((card) => (
                    <div
                        key={card.title}
                        className={cn(
                            'relative rounded-lg border border-border bg-card p-3.5 shadow-sm',
                            card.section && onNavigateSection ? 'transition-colors hover:bg-muted/30' : ''
                        )}
                    >
                        <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            {card.title}
                        </h3>
                        <p className="mt-1.5 text-lg font-semibold tracking-tight tabular-nums text-foreground">
                            {card.value}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">{card.subtitle}</p>
                        {card.section && onNavigateSection ? (
                            <button
                                type="button"
                                aria-label={`Open ${card.title} details`}
                                onClick={() => onNavigateSection(card.section)}
                                className="absolute inset-0 cursor-pointer rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                            />
                        ) : null}
                    </div>
                ))}
            </section>
        </div>
    );
}
