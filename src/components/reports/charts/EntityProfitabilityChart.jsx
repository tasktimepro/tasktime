import PropTypes from 'prop-types';
import {
    Bar,
    CartesianGrid,
    ComposedChart,
    Line,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import { formatCurrency } from '@/utils/currencyUtils';
import { formatCompactChartCurrency } from '@/domain/reports/reportOverviewAnalytics';

const SERIES_1_COLOR = 'hsl(var(--chart-series-1))';
const SERIES_2_COLOR = 'hsl(var(--chart-series-2))';
const SERIES_3_COLOR = 'hsl(var(--chart-series-3))';

function CashflowTooltip({ active, payload, label, currency }) {
    if (!active || !Array.isArray(payload) || payload.length === 0) {
        return null;
    }

    const row = payload[0]?.payload;
    if (!row) {
        return null;
    }

    return (
        <div className="rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-lg">
            <div className="mb-1.5 font-semibold text-foreground">{label}</div>
            <div className="space-y-1">
                <div className="flex items-center justify-between gap-4">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                        <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: SERIES_1_COLOR }} />
                        Paid revenue
                    </span>
                    <span className="font-medium tabular-nums text-foreground sensitive-data">
                        {formatCurrency(row.revenue, currency)}
                    </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                        <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: SERIES_2_COLOR }} />
                        Expenses
                    </span>
                    <span className="font-medium tabular-nums text-foreground sensitive-data">
                        {formatCurrency(row.expenses, currency)}
                    </span>
                </div>
                <div className="flex items-center justify-between gap-4 border-t border-border pt-1">
                    <span className="flex items-center gap-1.5 font-medium text-foreground">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: SERIES_3_COLOR }} />
                        Net
                    </span>
                    <span className="font-semibold tabular-nums text-foreground sensitive-data">
                        {formatCurrency(row.net, currency)}
                    </span>
                </div>
            </div>
        </div>
    );
}

CashflowTooltip.propTypes = {
    active: PropTypes.bool,
    currency: PropTypes.string.isRequired,
    label: PropTypes.string,
    payload: PropTypes.array,
};

function HoursTooltip({ active, payload, label }) {
    if (!active || !Array.isArray(payload) || payload.length === 0) {
        return null;
    }

    const row = payload[0]?.payload;
    if (!row) {
        return null;
    }

    return (
        <div className="rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-lg">
            <div className="mb-1.5 font-semibold text-foreground">{label}</div>
            <div className="space-y-1">
                <div className="flex items-center justify-between gap-4">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                        <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: SERIES_1_COLOR }} />
                        Billable
                    </span>
                    <span className="font-medium tabular-nums text-foreground">{row.billableHours}h</span>
                </div>
                <div className="flex items-center justify-between gap-4">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                        <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: SERIES_2_COLOR }} />
                        Non-billable
                    </span>
                    <span className="font-medium tabular-nums text-foreground">{row.nonBillableHours}h</span>
                </div>
                <div className="flex items-center justify-between gap-4 border-t border-border pt-1">
                    <span className="font-medium text-foreground">Total</span>
                    <span className="font-semibold tabular-nums text-foreground">{row.totalHours}h</span>
                </div>
            </div>
        </div>
    );
}

HoursTooltip.propTypes = {
    active: PropTypes.bool,
    label: PropTypes.string,
    payload: PropTypes.array,
};

/**
 * Lazy-loaded Recharts monthly trend chart for Project and Client Profitability tabs.
 */
function EntityProfitabilityChart({ mode, data, currency }) {
    const isCashflow = mode === 'cashflow';

    return (
        <div className="w-full" data-testid={`entity-profitability-chart-${mode}`}>
            <div className="h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                        <XAxis
                            dataKey="label"
                            tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
                            axisLine={false}
                            tickLine={false}
                        />
                        <YAxis
                            tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
                            axisLine={false}
                            tickLine={false}
                            width={52}
                            tickFormatter={(value) => (
                                isCashflow
                                    ? formatCompactChartCurrency(value, currency)
                                    : `${value}h`
                            )}
                        />
                        <Tooltip
                            content={isCashflow ? <CashflowTooltip currency={currency} /> : <HoursTooltip />}
                            cursor={{ fill: 'hsl(var(--muted) / 0.35)' }}
                        />
                        {isCashflow ? (
                            <>
                                <Bar
                                    dataKey="revenue"
                                    name="Paid revenue"
                                    fill={SERIES_1_COLOR}
                                    radius={[4, 4, 0, 0]}
                                    maxBarSize={24}
                                    isAnimationActive={false}
                                />
                                <Bar
                                    dataKey="expenses"
                                    name="Expenses"
                                    fill={SERIES_2_COLOR}
                                    radius={[4, 4, 0, 0]}
                                    maxBarSize={24}
                                    isAnimationActive={false}
                                />
                                <Line
                                    type="monotone"
                                    dataKey="net"
                                    name="Net"
                                    stroke={SERIES_3_COLOR}
                                    strokeWidth={2}
                                    dot={{ r: 3.5, fill: SERIES_3_COLOR, stroke: 'hsl(var(--card))', strokeWidth: 1.5 }}
                                    activeDot={{ r: 4.5, fill: SERIES_3_COLOR, stroke: 'hsl(var(--card))', strokeWidth: 1.5 }}
                                    isAnimationActive={false}
                                />
                            </>
                        ) : (
                            <>
                                <Bar
                                    dataKey="billableHours"
                                    stackId="hours"
                                    name="Billable hours"
                                    fill={SERIES_1_COLOR}
                                    radius={[0, 0, 0, 0]}
                                    maxBarSize={28}
                                    isAnimationActive={false}
                                />
                                <Bar
                                    dataKey="nonBillableHours"
                                    stackId="hours"
                                    name="Non-billable hours"
                                    fill={SERIES_2_COLOR}
                                    radius={[4, 4, 0, 0]}
                                    maxBarSize={28}
                                    isAnimationActive={false}
                                />
                            </>
                        )}
                    </ComposedChart>
                </ResponsiveContainer>
            </div>

            <table className="sr-only">
                <caption>{isCashflow ? 'Monthly revenue, expenses, and net profit' : 'Monthly billable and non-billable hours'}</caption>
                <thead>
                    <tr>
                        <th scope="col">Month</th>
                        {isCashflow ? (
                            <>
                                <th scope="col">Paid revenue</th>
                                <th scope="col">Expenses</th>
                                <th scope="col">Net</th>
                            </>
                        ) : (
                            <>
                                <th scope="col">Billable hours</th>
                                <th scope="col">Non-billable hours</th>
                            </>
                        )}
                    </tr>
                </thead>
                <tbody>
                    {data.map((point) => (
                        <tr key={point.monthKey}>
                            <td>{point.label}</td>
                            {isCashflow ? (
                                <>
                                    <td>{formatCurrency(point.revenue, currency)}</td>
                                    <td>{formatCurrency(point.expenses, currency)}</td>
                                    <td>{formatCurrency(point.net, currency)}</td>
                                </>
                            ) : (
                                <>
                                    <td>{point.billableHours}h</td>
                                    <td>{point.nonBillableHours}h</td>
                                </>
                            )}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

EntityProfitabilityChart.propTypes = {
    currency: PropTypes.string.isRequired,
    data: PropTypes.arrayOf(PropTypes.shape({
        monthKey: PropTypes.string.isRequired,
        label: PropTypes.string.isRequired,
        revenue: PropTypes.number.isRequired,
        expenses: PropTypes.number.isRequired,
        net: PropTypes.number.isRequired,
        billableHours: PropTypes.number.isRequired,
        nonBillableHours: PropTypes.number.isRequired,
        totalHours: PropTypes.number.isRequired,
    })).isRequired,
    mode: PropTypes.oneOf(['cashflow', 'hours']).isRequired,
};

export default EntityProfitabilityChart;
