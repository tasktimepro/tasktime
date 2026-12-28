import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatDuration } from '@/utils/dateUtils';

const BILLABLE_COLOR = 'hsl(var(--status-info-accent))';
const NON_BILLABLE_COLOR = 'hsl(var(--chart-non-billable))';
const HOUR_MS = 3600000;

/** One tooltip describes monthly billable, non-billable, and total tracked hours. */
export function MonthlyHoursTooltip({ active, payload }) {
    const month = payload?.[0]?.payload;

    if (!active || !month) {
        return null;
    }

    return (
        <div className="min-w-40 rounded-lg border bg-popover p-3 text-xs text-popover-foreground shadow-md">
            <p className="mb-2 text-sm font-medium">{month.fullLabel}</p>
            <dl className="space-y-1 tabular-nums">
                <div className="flex justify-between gap-6">
                    <dt className="flex items-center gap-1.5 text-muted-foreground">
                        <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: BILLABLE_COLOR }} />
                        Billable
                    </dt>
                    <dd className="font-medium">{formatDuration(month.billableMs)}</dd>
                </div>
                <div className="flex justify-between gap-6">
                    <dt className="flex items-center gap-1.5 text-muted-foreground">
                        <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: NON_BILLABLE_COLOR }} />
                        Non-billable
                    </dt>
                    <dd className="font-medium">{formatDuration(month.nonBillableMs)}</dd>
                </div>
                <div className="flex justify-between gap-6 border-t pt-1 font-semibold">
                    <dt>Total</dt>
                    <dd>{formatDuration(month.totalMs)}</dd>
                </div>
            </dl>
        </div>
    );
}

/** Lazy-loaded Recharts monthly stacked hours chart matching DashboardHoursChart styling. */
export default function ReportsHoursTrendChart({ months }) {
    const chartData = months.map((month) => ({
        ...month,
        billableHours: month.billableMs / HOUR_MS,
        nonBillableHours: month.nonBillableMs / HOUR_MS,
    }));
    const peakHours = Math.max(4, Math.ceil(months.reduce((peak, month) => Math.max(peak, month.totalMs / HOUR_MS), 0)));

    return (
        <div className="min-w-0" data-testid="reports-hours-chart">
            <div className="h-52 w-full min-w-0 text-xs text-muted-foreground [&_.recharts-cartesian-axis-tick_text]:fill-current">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <BarChart
                        data={chartData}
                        accessibilityLayer
                        aria-label="Monthly tracked hours split into billable and non-billable time"
                        margin={{ top: 8, right: 4, left: 0, bottom: 0 }}
                        barCategoryGap="28%"
                    >
                        <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
                        <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
                        <YAxis
                            tickLine={false}
                            axisLine={false}
                            width="auto"
                            domain={[0, peakHours]}
                            tickFormatter={(value) => `${Math.round(value)}h`}
                        />
                        <Tooltip
                            content={<MonthlyHoursTooltip />}
                            cursor={{ fill: 'hsl(var(--muted))', opacity: 0.45 }}
                        />
                        <Bar
                            dataKey="billableHours"
                            name="Billable"
                            stackId="hours"
                            fill={BILLABLE_COLOR}
                            maxBarSize={28}
                            isAnimationActive={false}
                        />
                        <Bar
                            dataKey="nonBillableHours"
                            name="Non-billable"
                            stackId="hours"
                            fill={NON_BILLABLE_COLOR}
                            maxBarSize={28}
                            radius={[3, 3, 0, 0]}
                            isAnimationActive={false}
                        />
                    </BarChart>
                </ResponsiveContainer>
            </div>
            <table className="sr-only">
                <caption>Monthly tracked hours</caption>
                <thead>
                    <tr>
                        <th scope="col">Month</th>
                        <th scope="col">Billable</th>
                        <th scope="col">Non-billable</th>
                        <th scope="col">Total</th>
                    </tr>
                </thead>
                <tbody>
                    {months.map((month) => (
                        <tr key={month.key}>
                            <th scope="row">{month.fullLabel}</th>
                            <td>{formatDuration(month.billableMs)}</td>
                            <td>{formatDuration(month.nonBillableMs)}</td>
                            <td>{formatDuration(month.totalMs)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
