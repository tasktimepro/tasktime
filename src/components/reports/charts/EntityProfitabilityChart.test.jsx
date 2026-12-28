import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import EntityProfitabilityChart from './EntityProfitabilityChart';

const sampleData = [
    { monthKey: '2026-11', label: 'Nov', revenue: 1200, expenses: 300, net: 900, billableHours: 10, nonBillableHours: 2, totalHours: 12 },
    { monthKey: '2026-12', label: 'Dec', revenue: 800, expenses: 150, net: 650, billableHours: 8, nonBillableHours: 1, totalHours: 9 },
];

vi.mock('recharts', () => ({
    ResponsiveContainer: ({ children }) => <div data-testid="responsive-container">{children}</div>,
    ComposedChart: ({ children }) => <div data-testid="composed-chart">{children}</div>,
    CartesianGrid: () => null,
    XAxis: () => null,
    YAxis: ({ tickFormatter }) => (
        <div data-testid="yaxis-tick">{tickFormatter ? tickFormatter(1200) : ''}</div>
    ),
    Tooltip: ({ content }) => (
        <div data-testid="chart-tooltip">
            {React.isValidElement(content)
                ? (
                    <>
                        {React.cloneElement(content, { active: false, payload: [], label: 'Nov' })}
                        {React.cloneElement(content, { active: true, payload: [{}], label: 'Nov' })}
                        {React.cloneElement(content, { active: true, payload: [{ payload: sampleData[0] }], label: 'Nov' })}
                    </>
                )
                : null}
        </div>
    ),
    Bar: ({ dataKey, fill }) => <div data-testid={`bar-${dataKey}`} data-fill={fill} />,
    Line: ({ dataKey, stroke }) => <div data-testid={`line-${dataKey}`} data-stroke={stroke} />,
}));

describe('EntityProfitabilityChart', () => {
    it('renders cashflow and hours chart views, tooltips, axis ticks, and accessible fallback tables', () => {
        const { rerender } = render(
            <EntityProfitabilityChart mode="cashflow" data={sampleData} currency="EUR" />
        );

        expect(screen.getByTestId('entity-profitability-chart-cashflow')).toBeInTheDocument();
        expect(screen.getByText('Monthly revenue, expenses, and net profit')).toBeInTheDocument();
        expect(screen.getByTestId('yaxis-tick')).toHaveTextContent('€1.2K');
        expect(screen.getByTestId('chart-tooltip')).toHaveTextContent('€900.00');
        expect(screen.getByTestId('bar-revenue')).toHaveAttribute('data-fill', 'hsl(var(--chart-series-1))');
        expect(screen.getByTestId('bar-expenses')).toHaveAttribute('data-fill', 'hsl(var(--chart-series-2))');
        expect(screen.getByTestId('line-net')).toHaveAttribute('data-stroke', 'hsl(var(--chart-series-3))');

        rerender(<EntityProfitabilityChart mode="hours" data={sampleData} currency="EUR" />);

        expect(screen.getByTestId('entity-profitability-chart-hours')).toBeInTheDocument();
        expect(screen.getByText('Monthly billable and non-billable hours')).toBeInTheDocument();
        expect(screen.getByTestId('yaxis-tick')).toHaveTextContent('1200h');
        expect(screen.getByTestId('chart-tooltip')).toHaveTextContent('12h');
        expect(screen.getByTestId('bar-billableHours')).toHaveAttribute('data-fill', 'hsl(var(--chart-series-1))');
        expect(screen.getByTestId('bar-nonBillableHours')).toHaveAttribute('data-fill', 'hsl(var(--chart-series-2))');
    });
});
