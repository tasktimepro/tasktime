import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ReportsCashflowChart, { CashflowTooltip } from './charts/ReportsCashflowChart';
import { formatCompactChartCurrency } from '@/domain/reports/reportOverviewAnalytics';
import ReportsHoursTrendChart, { MonthlyHoursTooltip } from './charts/ReportsHoursTrendChart';
import ReportsOverviewExecutive from './ReportsOverviewExecutive';
import ReportExportMenu from './ReportExportMenu';
import ReportFilters from './ReportFilters';
import { AgingDistributionBar, VatComparisonBar } from './ReportMicroVisuals';

vi.mock('recharts', async () => {
    const actual = await vi.importActual('recharts');
    return {
        ...actual,
        ResponsiveContainer: ({ children }) => <div style={{ width: 640, height: 240 }}>{children}</div>,
    };
});

const SAMPLE_CASHFLOW_MONTHS = [
    {
        key: '2026-03',
        date: '2026-03-01',
        label: 'Mar',
        fullLabel: 'March 2026',
        receivedValue: 900,
        issuedValue: 1100,
        expensesValue: 300,
        profitPaidValue: 600,
        profitIssuedValue: 800,
    },
    {
        key: '2026-04',
        date: '2026-04-01',
        label: 'Apr',
        fullLabel: 'April 2026',
        receivedValue: 1200,
        issuedValue: 1500,
        expensesValue: 400,
        profitPaidValue: 800,
        profitIssuedValue: 1100,
    },
];

const SAMPLE_HOURS_MONTHS = [
    {
        key: '2026-03',
        date: '2026-03-01',
        label: 'Mar',
        fullLabel: 'March 2026',
        billableMs: 7_200_000,
        nonBillableMs: 3_600_000,
        totalMs: 10_800_000,
    },
    {
        key: '2026-04',
        date: '2026-04-01',
        label: 'Apr',
        fullLabel: 'April 2026',
        billableMs: 14_400_000,
        nonBillableMs: 0,
        totalMs: 14_400_000,
    },
];

describe('Reports charts, executive overview, and controls', () => {
    it('renders accessible data tables alongside the cashflow and hours charts', () => {
        render(
            <>
                <ReportsCashflowChart months={SAMPLE_CASHFLOW_MONTHS} currency="EUR" basis="paid" />
                <ReportsHoursTrendChart months={SAMPLE_HOURS_MONTHS} />
            </>,
        );

        expect(screen.getByTestId('reports-cashflow-chart')).toBeInTheDocument();
        expect(screen.getByText('Monthly cashflow and estimated profit')).toBeInTheDocument();
        expect(screen.getAllByText('March 2026').length).toBeGreaterThanOrEqual(2);
        expect(screen.getByText('€1200.00')).toBeInTheDocument();

        expect(screen.getByTestId('reports-hours-chart')).toBeInTheDocument();
        expect(screen.getByText('Monthly tracked hours')).toBeInTheDocument();
        expect(screen.getAllByText('4h').length).toBeGreaterThanOrEqual(2);

        const cashflowTooltip = render(
            <CashflowTooltip
                active={true}
                payload={[{ payload: SAMPLE_CASHFLOW_MONTHS[0] }]}
                currency="EUR"
                basis="paid"
            />,
        );
        expect(cashflowTooltip.container.innerHTML).toContain('var(--chart-series-1)');
        expect(cashflowTooltip.container.innerHTML).toContain('var(--chart-series-2)');
        expect(cashflowTooltip.container.innerHTML).toContain('var(--chart-series-3)');

        const hoursTooltip = render(
            <MonthlyHoursTooltip
                active={true}
                payload={[{ payload: SAMPLE_HOURS_MONTHS[0] }]}
            />,
        );
        expect(hoursTooltip.container.innerHTML).toContain('var(--status-info-accent)');
        expect(hoursTooltip.container.innerHTML).toContain('var(--chart-non-billable)');
    });

    it('switches cashflow basis, lookback window, breakdowns, and navigates on card click', async () => {
        const onTrendWindowMonthsChange = vi.fn();
        const onNavigateSection = vi.fn();
        const onSelectBreakdownItem = vi.fn();

        render(
            <ReportsOverviewExecutive
                kpis={{
                    received: { value: '€1200.00', delta: { direction: 'up', label: '+33.3%', comparisonLabel: 'vs prior month' }, subtitle: '2 invoices paid' },
                    expenses: { value: '€400.00', delta: { direction: 'down', label: '−10%', comparisonLabel: 'vs prior month' }, subtitle: '2 expenses' },
                    outstanding: { value: '€500.00', hasOverdue: true, overdueLine: '€200.00 overdue', subtitle: '2 open invoices' },
                    hoursWorked: { value: '4h', utilizationPercent: 80, delta: { direction: 'flat', label: 'No change', comparisonLabel: 'vs prior month' }, subtitle: '3h 12m billable' },
                }}
                snapshotCards={[
                    { title: 'Issued', value: '€1500.00', subtitle: '2 invoices issued', section: 'invoices' },
                    { title: 'Estimated Profit', value: '€800.00', subtitle: 'Paid minus expenses', section: 'monthly' },
                    { title: 'Output Tax', value: '€200.00', subtitle: 'Net VAT €150.00', section: 'tax' },
                    { title: 'Uninvoiced Work', value: '2h', subtitle: '1 group', section: 'to-invoice' },
                ]}
                cashflowSeries={{
                    months: SAMPLE_CASHFLOW_MONTHS,
                    currencyResolution: { canChart: true, currency: 'EUR', reason: null },
                    receivedSparkline: [900, 1200],
                    issuedSparkline: [1100, 1500],
                    expensesSparkline: [300, 400],
                }}
                hoursSeries={{
                    months: SAMPLE_HOURS_MONTHS,
                    totalMs: 25_200_000,
                    billableMs: 21_600_000,
                    utilizationPercent: 86,
                }}
                trendWindow={{
                    months: SAMPLE_CASHFLOW_MONTHS,
                    isTrailingWindow: true,
                    subtitle: '6 months to Apr 2026',
                }}
                trendWindowMonths={6}
                onTrendWindowMonthsChange={onTrendWindowMonthsChange}
                breakdowns={{
                    clients: [
                        { id: 'c1', label: 'Acme', formattedValue: '€900.00', percentage: 75 },
                        { id: 'c2', label: 'Globex', formattedValue: '€300.00', percentage: 25 },
                    ],
                    projects: [
                        { id: 'p1', label: 'TaskTime Pro', formattedValue: '€1200.00', percentage: 100 },
                    ],
                    expenses: [
                        { id: 'e1', label: 'Hosting', color: '#ef4444', formattedValue: '€400.00', percentage: 100 },
                    ],
                }}
                periodLabel="1 Apr – 30 Apr 2026"
                onNavigateSection={onNavigateSection}
                onSelectBreakdownItem={onSelectBreakdownItem}
            />,
        );

        await waitFor(() => {
            expect(screen.getByTestId('reports-cashflow-chart')).toBeInTheDocument();
        });

        fireEvent.click(screen.getByRole('button', { name: 'Issued', pressed: false }));
        expect(screen.getByText(/Issued invoices vs expenses/i)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: '12M' }));
        expect(onTrendWindowMonthsChange).toHaveBeenCalledWith(12);

        fireEvent.click(screen.getByRole('button', { name: 'Filter by Acme' }));
        expect(onSelectBreakdownItem).toHaveBeenCalledWith('clients', 'c1');

        fireEvent.click(screen.getByRole('button', { name: 'Projects' }));
        expect(screen.getByText('TaskTime Pro')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Expenses' }));
        expect(screen.getByText('Hosting')).toBeInTheDocument();

        expect(screen.getByText('+33.3%')).toHaveClass('status-success-text-strong');
        expect(screen.getByText('−10%')).toHaveClass('status-danger-text-strong');

        fireEvent.click(screen.getByRole('button', { name: 'Open Outstanding and Aging report' }));
        expect(onNavigateSection).toHaveBeenCalledWith('outstanding');

        fireEvent.click(screen.getByRole('button', { name: 'Open Uninvoiced Work details' }));
        expect(onNavigateSection).toHaveBeenCalledWith('to-invoice');
    });

    it('renders safe multi-currency fallback when cashflow chart cannot combine currencies', () => {
        render(
            <ReportsOverviewExecutive
                kpis={{
                    received: { value: '€100.00 + $200.00', delta: { direction: 'unavailable', label: 'N/A', comparisonLabel: 'vs prior month' }, subtitle: '2 invoices paid' },
                    expenses: { value: '€0.00', delta: null, subtitle: '0 expenses' },
                    outstanding: { value: '€0.00', hasOverdue: false, overdueLine: 'No overdue invoices', subtitle: '0 open invoices' },
                    hoursWorked: { value: '0s', utilizationPercent: 0, delta: null, subtitle: '0s billable' },
                }}
                snapshotCards={[]}
                cashflowSeries={{
                    months: [],
                    currencyResolution: { canChart: false, currency: null, reason: 'multiple-currencies' },
                    receivedSparkline: [],
                    issuedSparkline: [],
                    expensesSparkline: [],
                }}
                hoursSeries={{ months: [], totalMs: 0, billableMs: 0, utilizationPercent: 0 }}
                trendWindow={{ months: [], isTrailingWindow: false, subtitle: 'Jan 2026 – Apr 2026' }}
                trendWindowMonths={6}
                onTrendWindowMonthsChange={() => {}}
                breakdowns={{ clients: [], projects: [], expenses: [] }}
                periodLabel="2026-01-01 to 2026-04-30"
                onNavigateSection={() => {}}
            />,
        );

        expect(screen.getByText(/Monthly amounts use multiple currencies/i)).toBeInTheDocument();
        expect(screen.getByText('No tracked hours in this window')).toBeInTheDocument();
        expect(screen.getByText('No client revenue in this period')).toBeInTheDocument();
    });

    it('renders ReportExportMenu as a direct button for 1 item and dropdown for multiple items', () => {
        const onCsv = vi.fn();
        const onPdf = vi.fn();

        const { rerender } = render(
            <ReportExportMenu items={[{ id: 'csv', label: 'Export CSV', onSelect: onCsv }]} />,
        );

        fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
        expect(onCsv).toHaveBeenCalledOnce();

        rerender(
            <ReportExportMenu
                items={[
                    { id: 'csv', label: 'Export CSV', description: 'Table rows', onSelect: onCsv },
                    { id: 'pdf', label: 'Export PDF', description: 'Summary PDF', separatorBefore: true, onSelect: onPdf },
                ]}
            />,
        );

        fireEvent.pointerDown(screen.getByRole('button', { name: 'Export' }), {
            button: 0,
            clientX: 10,
            clientY: 10,
            pointerType: 'mouse',
        });
        fireEvent.click(screen.getByRole('menuitem', { name: /Export PDF/i }));
        expect(onPdf).toHaveBeenCalledOnce();
    });

    it('renders AgingDistributionBar and VatComparisonBar when visualizable and omits them otherwise', () => {
        const { rerender } = render(
            <>
                <AgingDistributionBar
                    distribution={{
                        canVisualize: true,
                        currency: 'EUR',
                        totalAmount: 1000,
                        segments: [
                            { bucketLabel: 'Not due', tone: 'neutral', count: 2, amount: 750, formattedAmount: '€750.00', percentage: 75 },
                            { bucketLabel: '1-30 days', tone: 'warning', count: 1, amount: 250, formattedAmount: '€250.00', percentage: 25 },
                        ],
                    }}
                />
                <VatComparisonBar
                    comparison={{
                        canVisualize: true,
                        currency: 'EUR',
                        outputAmount: 300,
                        inputAmount: 100,
                        netAmount: 200,
                        outputShare: 100,
                        inputShare: 33.3,
                    }}
                />
            </>,
        );

        expect(screen.getByTestId('aging-distribution-bar')).toBeInTheDocument();
        expect(screen.getByText('€750.00')).toBeInTheDocument();
        expect(screen.getByTestId('vat-comparison-bar')).toBeInTheDocument();
        expect(screen.getByText('€200.00')).toBeInTheDocument();

        rerender(
            <>
                <AgingDistributionBar distribution={{ canVisualize: false, currency: null, totalAmount: 0, segments: [] }} />
                <VatComparisonBar comparison={{ canVisualize: false, currency: null, outputAmount: 0, inputAmount: 0, netAmount: 0, outputShare: 0, inputShare: 0 }} />
            </>,
        );

        expect(screen.queryByTestId('aging-distribution-bar')).not.toBeInTheDocument();
        expect(screen.queryByTestId('vat-comparison-bar')).not.toBeInTheDocument();
    });

    it('renders cashflow and hours tooltips, compact currency formatting, and negative profit reference line', () => {
        expect(formatCompactChartCurrency(1500, 'EUR')).toContain('1.5');
        expect(formatCompactChartCurrency(1500, 'INVALID_CODE')).toBeTruthy();

        const negativeMonths = [
            {
                ...SAMPLE_CASHFLOW_MONTHS[0],
                receivedValue: 100,
                issuedValue: 100,
                expensesValue: 500,
                profitPaidValue: -400,
                profitIssuedValue: -400,
            },
        ];

        const { container } = render(
            <>
                <ReportsCashflowChart months={negativeMonths} currency="EUR" basis="issued" />
                <CashflowTooltip active={false} payload={[]} currency="EUR" basis="paid" />
                <CashflowTooltip active payload={[{ payload: SAMPLE_CASHFLOW_MONTHS[0] }]} currency="EUR" basis="paid" />
                <CashflowTooltip active payload={[{ payload: SAMPLE_CASHFLOW_MONTHS[1] }]} currency="EUR" basis="issued" />
                <MonthlyHoursTooltip active={false} payload={[]} />
                <MonthlyHoursTooltip active payload={[{ payload: SAMPLE_HOURS_MONTHS[0] }]} />
            </>,
        );

        expect(container).toBeTruthy();
        expect(screen.getAllByText('€900.00').length).toBeGreaterThan(0);
        expect(screen.getAllByText('€1500.00').length).toBeGreaterThan(0);
        expect(screen.getAllByText('3h').length).toBeGreaterThan(0);
    });

    it('renders active filter chips for every non-default secondary filter and dismisses them individually', () => {
        const handlers = {
            onBusinessIdChange: vi.fn(),
            onClientIdChange: vi.fn(),
            onProjectIdChange: vi.fn(),
            onCategoryIdChange: vi.fn(),
            onExpenseStatusChange: vi.fn(),
            onExpenseDateBasisChange: vi.fn(),
            onInvoiceStatusChange: vi.fn(),
            onIncomeDateBasisChange: vi.fn(),
            onCurrencyDisplayModeChange: vi.fn(),
            onPeriodChange: vi.fn(),
            onCustomStartChange: vi.fn(),
            onCustomEndChange: vi.fn(),
            onResetFilters: vi.fn(),
        };

        render(
            <ReportFilters
                businessId="b1"
                businessInfos={[{ id: 'b1', businessName: 'Studio' }]}
                clientId="c1"
                clients={[{ id: 'c1', title: 'Acme' }]}
                projectId="p1"
                projects={[{ id: 'p1', title: 'App' }]}
                categoryId="cat1"
                categories={[{ id: 'cat1', name: 'Hosting' }]}
                expenseStatus="paid"
                expenseDateBasis="paid-date"
                invoiceStatus="overdue"
                incomeDateBasis="paid-date"
                currencyDisplayMode="source"
                period="last-month"
                periodOptions={[{ value: 'last-month', label: 'Last Month' }]}
                customStart="2026-04-01"
                customEnd="2026-04-30"
                {...handlers}
            />,
        );

        expect(screen.getByTestId('active-report-filters')).toBeInTheDocument();
        expect(screen.getByLabelText('9 active')).toHaveTextContent('9');

        fireEvent.click(screen.getByRole('button', { name: 'Remove Business: Studio filter' }));
        expect(handlers.onBusinessIdChange).toHaveBeenCalledWith('all');

        fireEvent.click(screen.getByRole('button', { name: 'Remove Client: Acme filter' }));
        expect(handlers.onClientIdChange).toHaveBeenCalledWith('all');

        fireEvent.click(screen.getByRole('button', { name: 'Remove Project: App filter' }));
        expect(handlers.onProjectIdChange).toHaveBeenCalledWith('all');

        fireEvent.click(screen.getByRole('button', { name: 'Remove Category: Hosting filter' }));
        expect(handlers.onCategoryIdChange).toHaveBeenCalledWith('all');

        fireEvent.click(screen.getByRole('button', { name: 'Remove Expenses: Paid only filter' }));
        expect(handlers.onExpenseStatusChange).toHaveBeenCalledWith('all');

        fireEvent.click(screen.getByRole('button', { name: 'Remove Expenses by paid date filter' }));
        expect(handlers.onExpenseDateBasisChange).toHaveBeenCalledWith('expense-date');

        fireEvent.click(screen.getByRole('button', { name: 'Remove Invoices: Overdue only filter' }));
        expect(handlers.onInvoiceStatusChange).toHaveBeenCalledWith('non-draft');

        fireEvent.click(screen.getByRole('button', { name: 'Remove Income by paid date filter' }));
        expect(handlers.onIncomeDateBasisChange).toHaveBeenCalledWith('invoice-date');

        fireEvent.click(screen.getByRole('button', { name: 'Remove Source currencies filter' }));
        expect(handlers.onCurrencyDisplayModeChange).toHaveBeenCalledWith('preferred');

        fireEvent.click(screen.getByRole('button', { name: 'Reset all' }));
        expect(handlers.onResetFilters).toHaveBeenCalledOnce();
    });
});
