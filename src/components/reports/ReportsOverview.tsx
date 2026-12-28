import { useEffect, useMemo } from 'react';
import { BanknotesIcon, ClockIcon, HandCoinsIcon } from '@/components/ui/icons';
import { useInvoices } from '@/hooks/useInvoices';
import { useExpenses } from '@/hooks/useExpenses';
import { useTimeEntries } from '@/hooks/useTimeEntries';
import {
    buildBasicCurrentMonthDailyHours,
    buildBasicReportsOverview,
    type BasicDailyHoursPoint,
} from '@/domain/reports/basicReportsOverview';
import { formatCurrency } from '@/utils/currencyUtils';
import { formatDuration } from '@/utils/dateUtils';

function CurrencyTotals({ values }: { values: Array<{ currency: string; amount: number }> }) {
    if (values.length === 0) return <span className="text-muted-foreground">—</span>;
    return (
        <span className="flex flex-col gap-1 tabular-nums">
            {values.map(value => (
                <span key={value.currency} className="sensitive-data">{formatCurrency(value.amount, value.currency)}</span>
            ))}
        </span>
    );
}

function CurrentMonthActivityBars({ days, month }: { days: BasicDailyHoursPoint[]; month: string }) {
    const peak = Math.max(...days.map((item) => item.durationMs), 0);

    if (peak <= 0) {
        return null;
    }

    const activeDays = days.filter((item) => item.durationMs > 0).length;

    return (
        <div className="rounded-xl border bg-card p-4 shadow-sm sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h3 className="text-sm font-semibold text-foreground">Daily tracked time</h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                        {month} · {activeDays} active {activeDays === 1 ? 'day' : 'days'}
                    </p>
                </div>
            </div>
            <div
                className="flex h-24 items-end gap-1"
                role="img"
                aria-label={`Daily tracked hours for ${month}`}
            >
                {days.map((point) => {
                    const heightPct = point.durationMs > 0 ? Math.max(8, Math.round((point.durationMs / peak) * 100)) : 4;

                    return (
                        <div
                            key={point.day}
                            className="flex h-full flex-1 flex-col justify-end"
                            title={`Day ${point.day}: ${formatDuration(point.durationMs)}`}
                        >
                            <div
                                className={point.durationMs > 0
                                    ? 'w-full rounded-t-sm bg-[hsl(var(--status-info-accent))]'
                                    : 'w-full rounded-t-sm bg-muted/60'}
                                style={{ height: `${heightPct}%` }}
                            />
                        </div>
                    );
                })}
            </div>
            <div className="mt-2 flex justify-between text-[11px] tabular-nums text-muted-foreground">
                <span>1</span>
                <span>{Math.ceil(days.length / 2)}</span>
                <span>{days.length}</span>
            </div>
        </div>
    );
}

export function ReportsOverview({ onReadyChange }: { onReadyChange?: ((ready: boolean) => void) | null }) {
    // These three hooks read only the already-loaded active documents. No
    // archive, history, relationship, filter, export, or FX path is requested.
    const { invoices, isLoading: invoicesLoading } = useInvoices();
    const { expenses, isLoading: expensesLoading } = useExpenses();
    const { entries, isLoading: entriesLoading } = useTimeEntries({ activeOnly: true });
    const report = useMemo(() => buildBasicReportsOverview({
        invoices,
        expenses,
        entries,
    }), [invoices, expenses, entries]);
    const dailyHours = useMemo(() => buildBasicCurrentMonthDailyHours({
        entries,
    }), [entries]);
    const ready = !invoicesLoading && !expensesLoading && !entriesLoading;
    useEffect(() => {
        onReadyChange?.(ready);
    }, [onReadyChange, ready]);
    const month = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' })
        .format(new Date(report.period.startAt));
    const cards = [
        {
            label: 'Received',
            icon: BanknotesIcon,
            iconClass: 'status-info-text-strong',
            value: <CurrencyTotals values={report.received} />,
            detail: 'Paid invoices by payment date',
        },
        {
            label: 'Expenses',
            icon: HandCoinsIcon,
            iconClass: 'status-info-text-strong',
            value: <CurrencyTotals values={report.expenses} />,
            detail: 'Recorded expenses by date',
        },
        {
            label: 'Tracked time',
            icon: ClockIcon,
            iconClass: 'status-info-text-strong',
            value: <span className="tabular-nums">{formatDuration(report.trackedTimeMs)}</span>,
            detail: 'Actual duration this month',
        },
    ];
    return (
        <section aria-labelledby="basic-reports-overview-title" className="space-y-4">
            <div>
                <h2 id="basic-reports-overview-title" className="text-lg font-semibold text-foreground">Current month</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                    {month}, calculated from local TaskTime records without currency conversion.
                </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
                {cards.map(card => {
                    const Icon = card.icon;

                    return (
                        <div key={card.label} className="flex flex-col rounded-xl border bg-card p-4 shadow-sm">
                            <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                                <Icon className={`h-4 w-4 shrink-0 ${card.iconClass}`} />
                                <span>{card.label}</span>
                            </div>
                            <div className="mt-3 text-2xl font-semibold tracking-tight text-foreground">{card.value}</div>
                            <p className="mt-2 text-xs text-muted-foreground">{card.detail}</p>
                        </div>
                    );
                })}
            </div>
            <CurrentMonthActivityBars days={dailyHours} month={month} />
            <p className="text-xs text-muted-foreground">
                Received uses invoice payment dates and source-currency payment snapshots. Expenses use expense dates.
                Tracked time uses actual entry duration.
            </p>
        </section>
    );
}
