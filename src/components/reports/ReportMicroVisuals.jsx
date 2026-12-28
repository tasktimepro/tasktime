import { formatCurrency } from '@/utils/currencyUtils';
import { pluralize } from '@/domain/reports/reportOverviewAnalytics';
import { cn } from '@/lib/utils';

const SEGMENT_TONE_CLASS = {
    neutral: 'bg-[hsl(var(--chart-series-1))]',
    warning: 'bg-[hsl(var(--status-warning-accent))]',
    danger: 'bg-[hsl(var(--status-danger-accent))]',
    muted: 'bg-muted-foreground/50',
};

/**
 * Compact horizontal stacked bar summarizing unpaid invoice aging distribution.
 */
export function AgingDistributionBar({ distribution }) {
    if (!distribution?.canVisualize || distribution.segments.length === 0) {
        return null;
    }

    return (
        <div className="rounded-lg border border-border bg-muted/20 p-3.5" data-testid="aging-distribution-bar">
            <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-foreground">Aging distribution</span>
                <span className="sensitive-data font-semibold tabular-nums text-foreground">
                    {formatCurrency(distribution.totalAmount, distribution.currency)}
                </span>
            </div>
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted" role="img" aria-label="Aging distribution across unpaid invoice buckets">
                {distribution.segments.map((segment) => (
                    <div
                        key={segment.bucketLabel}
                        className={cn('sensitive-data h-full first:rounded-l-full last:rounded-r-full', SEGMENT_TONE_CLASS[segment.tone] || SEGMENT_TONE_CLASS.muted)}
                        style={{ width: `${Math.max(2, segment.percentage)}%` }}
                        title={`${segment.bucketLabel}: ${segment.formattedAmount} (${Math.round(segment.percentage)}%)`}
                    />
                ))}
            </div>
            <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
                {distribution.segments.map((segment) => (
                    <span key={segment.bucketLabel} className="inline-flex items-center gap-1.5">
                        <span className={cn('h-2 w-2 rounded-sm', SEGMENT_TONE_CLASS[segment.tone] || SEGMENT_TONE_CLASS.muted)} aria-hidden="true" />
                        <span className="font-medium text-foreground">{segment.bucketLabel}</span>
                        <span className="sensitive-data tabular-nums">{segment.formattedAmount}</span>
                        <span>({pluralize(segment.count, 'invoice')})</span>
                    </span>
                ))}
            </div>
        </div>
    );
}

/**
 * Compact horizontal comparison bar contrasting Output Tax collected vs Input Tax paid.
 */
export function VatComparisonBar({ comparison }) {
    if (!comparison?.canVisualize || !comparison.currency) {
        return null;
    }

    return (
        <div className="rounded-lg border border-border bg-muted/20 p-3.5" data-testid="vat-comparison-bar">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-foreground">Output vs input tax</span>
                <span className="text-muted-foreground">
                    Net position:{' '}
                    <span className="sensitive-data font-semibold tabular-nums text-foreground">
                        {formatCurrency(comparison.netAmount, comparison.currency)}
                    </span>
                </span>
            </div>
            <div className="space-y-2">
                <div className="grid grid-cols-[6rem_minmax(0,1fr)_auto] items-center gap-3 text-xs">
                    <span className="text-muted-foreground">Output tax</span>
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                        <div
                            className="sensitive-data h-full rounded-full bg-[hsl(var(--chart-series-1))]"
                            style={{ width: `${Math.max(comparison.outputAmount > 0 ? 3 : 0, comparison.outputShare)}%` }}
                        />
                    </div>
                    <span className="sensitive-data text-right font-semibold tabular-nums text-foreground">
                        {formatCurrency(comparison.outputAmount, comparison.currency)}
                    </span>
                </div>
                <div className="grid grid-cols-[6rem_minmax(0,1fr)_auto] items-center gap-3 text-xs">
                    <span className="text-muted-foreground">Input tax</span>
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                        <div
                            className="sensitive-data h-full rounded-full bg-[hsl(var(--chart-series-2))]"
                            style={{ width: `${Math.max(comparison.inputAmount > 0 ? 3 : 0, comparison.inputShare)}%` }}
                        />
                    </div>
                    <span className="sensitive-data text-right font-semibold tabular-nums text-foreground">
                        {formatCurrency(comparison.inputAmount, comparison.currency)}
                    </span>
                </div>
            </div>
        </div>
    );
}
