import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCompactChartCurrency } from '@/domain/reports/reportOverviewAnalytics';
import { formatCurrency } from '@/utils/currencyUtils';

const INCOME_COLOR = 'hsl(var(--chart-series-1))';
const EXPENSE_COLOR = 'hsl(var(--chart-series-2))';
const PROFIT_COLOR = 'hsl(var(--chart-series-3))';

/** Single tooltip displays income, expenses, and net profit for the hovered month. */
export function CashflowTooltip({ active, payload, currency, basis }) {
    const month = payload?.[0]?.payload;

    if (!active || !month) {
        return null;
    }

    const incomeLabel = basis === 'issued' ? 'Issued' : 'Received';
    const incomeValue = basis === 'issued' ? month.issuedValue : month.receivedValue;
    const profitValue = basis === 'issued' ? month.profitIssuedValue : month.profitPaidValue;

    return (
        <div className="min-w-44 rounded-lg border bg-popover p-3 text-xs text-popover-foreground shadow-md">
            <p className="mb-2 text-sm font-medium">{month.fullLabel}</p>
            <dl className="space-y-1 tabular-nums">
                <div className="flex items-center justify-between gap-6">
                    <dt className="flex items-center gap-1.5 text-muted-foreground">
                        <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: INCOME_COLOR }} />
                        {incomeLabel}
                    </dt>
                    <dd className="sensitive-data font-medium">{formatCurrency(incomeValue, currency)}</dd>
                </div>
                <div className="flex items-center justify-between gap-6">
                    <dt className="flex items-center gap-1.5 text-muted-foreground">
                        <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: EXPENSE_COLOR }} />
                        Expenses
                    </dt>
                    <dd className="sensitive-data font-medium">{formatCurrency(month.expensesValue, currency)}</dd>
                </div>
                <div className="flex items-center justify-between gap-6 border-t pt-1 font-semibold">
                    <dt className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: PROFIT_COLOR }} />
                        Est. profit
                    </dt>
                    <dd className="sensitive-data">{formatCurrency(profitValue, currency)}</dd>
                </div>
            </dl>
        </div>
    );
}

/** Lazy-loaded Recharts cashflow and estimated profit trend chart with accessible data table. */
export default function ReportsCashflowChart({ months, currency, basis = 'paid' }) {
    const incomeKey = basis === 'issued' ? 'issuedValue' : 'receivedValue';
    const profitKey = basis === 'issued' ? 'profitIssuedValue' : 'profitPaidValue';
    const incomeLabel = basis === 'issued' ? 'Issued' : 'Received';
    const hasNegativeProfit = months.some((month) => month[profitKey] < 0);

    return (
        <div className="sensitive-data min-w-0" data-testid="reports-cashflow-chart">
            <div className="h-60 w-full min-w-0 text-xs text-muted-foreground [&_.recharts-cartesian-axis-tick_text]:fill-current">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <ComposedChart
                        data={months}
                        accessibilityLayer
                        aria-label={`Monthly ${incomeLabel.toLowerCase()}, expenses, and estimated profit`}
                        margin={{ top: 8, right: 6, left: 0, bottom: 0 }}
                        barGap={4}
                        barCategoryGap="24%"
                    >
                        <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
                        <XAxis
                            dataKey="label"
                            tickLine={false}
                            axisLine={false}
                            tickMargin={8}
                        />
                        <YAxis
                            tickLine={false}
                            axisLine={false}
                            width="auto"
                            tickFormatter={(value) => formatCompactChartCurrency(value, currency)}
                        />
                        {hasNegativeProfit ? <ReferenceLine y={0} stroke="hsl(var(--border))" /> : null}
                        <Tooltip
                            content={<CashflowTooltip currency={currency} basis={basis} />}
                            cursor={{ fill: 'hsl(var(--muted))', opacity: 0.45 }}
                        />
                        <Bar
                            dataKey={incomeKey}
                            name={incomeLabel}
                            fill={INCOME_COLOR}
                            maxBarSize={22}
                            radius={[3, 3, 0, 0]}
                            isAnimationActive={false}
                        />
                        <Bar
                            dataKey="expensesValue"
                            name="Expenses"
                            fill={EXPENSE_COLOR}
                            maxBarSize={22}
                            radius={[3, 3, 0, 0]}
                            isAnimationActive={false}
                        />
                        <Line
                            type="monotone"
                            dataKey={profitKey}
                            name="Est. profit"
                            stroke={PROFIT_COLOR}
                            strokeWidth={2}
                            dot={{ r: 3.5, fill: PROFIT_COLOR, stroke: 'hsl(var(--card))', strokeWidth: 1.5 }}
                            activeDot={{ r: 4.5, fill: PROFIT_COLOR, stroke: 'hsl(var(--card))', strokeWidth: 1.5 }}
                            isAnimationActive={false}
                        />
                    </ComposedChart>
                </ResponsiveContainer>
            </div>
            <table className="sr-only">
                <caption>Monthly cashflow and estimated profit</caption>
                <thead>
                    <tr>
                        <th scope="col">Month</th>
                        <th scope="col">{incomeLabel}</th>
                        <th scope="col">Expenses</th>
                        <th scope="col">Estimated profit</th>
                    </tr>
                </thead>
                <tbody>
                    {months.map((month) => (
                        <tr key={month.key}>
                            <th scope="row">{month.fullLabel}</th>
                            <td>{formatCurrency(month[incomeKey], currency)}</td>
                            <td>{formatCurrency(month.expensesValue, currency)}</td>
                            <td>{formatCurrency(month[profitKey], currency)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
