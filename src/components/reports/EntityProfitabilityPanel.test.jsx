import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import EntityProfitabilityPanel from './EntityProfitabilityPanel';

vi.mock('./charts/EntityProfitabilityChart', () => ({
    default: ({ mode, data }) => (
        <div data-testid={`mock-profitability-chart-${mode}`}>
            Chart {mode} ({data.length} months)
        </div>
    ),
}));

vi.mock('@/components/MetricsDisplay', () => ({
    default: ({ title }) => <div data-testid="mock-metrics-display">{title}</div>,
}));

const HOUR_MS = 60 * 60 * 1000;

describe('EntityProfitabilityPanel', () => {
    it('renders project profitability KPIs, chart toggles, task breakdown, and Open in Reports trigger', async () => {
        const user = userEvent.setup();
        const onOpenReports = vi.fn();
        const recentStart = Date.now() - 3 * 24 * HOUR_MS;
        const recentDate = new Date(recentStart).toISOString().slice(0, 10);

        render(
            <EntityProfitabilityPanel
                scope="project"
                currency="EUR"
                project={{ id: 'p1', title: 'Lumina Web', hourlyRate: 120, color: '#2563eb' }}
                projects={[{ id: 'p1', title: 'Lumina Web', hourlyRate: 120, color: '#2563eb' }]}
                tasks={[{ id: 't1', projectId: 'p1', title: 'Build dashboard', billable: true }]}
                timeEntries={[{ id: 'e1', taskId: 't1', start: recentStart, end: recentStart + 5 * HOUR_MS }]}
                invoices={[{ id: 'i1', projectId: 'p1', status: 'paid', date: recentDate, paidAt: recentStart, total: 1000, currency: 'EUR' }]}
                expenses={[{ id: 'x1', projectId: 'p1', date: recentDate, amount: 200, currency: 'EUR', billable: false }]}
                unbilledWorkAmount={300}
                enforcementEnabled={false}
                onOpenReports={onOpenReports}
            />
        );

        expect(screen.getByText('Project Profitability & Time')).toBeInTheDocument();
        expect(screen.getByText('€800.00')).toBeInTheDocument();
        expect(screen.getByText('80% margin on paid revenue')).toBeInTheDocument();
        expect(screen.getByText('€200.00/h')).toBeInTheDocument();
        expect(screen.getByText('100%')).toBeInTheDocument();
        expect(screen.getByText('Build dashboard')).toBeInTheDocument();
        expect(await screen.findByTestId('mock-profitability-chart-cashflow')).toHaveTextContent('6 months');

        await user.click(screen.getByRole('button', { name: '12M' }));
        expect(await screen.findByTestId('mock-profitability-chart-cashflow')).toHaveTextContent('12 months');

        await user.click(screen.getByRole('button', { name: 'Hours' }));
        expect(await screen.findByTestId('mock-profitability-chart-hours')).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Open in Reports' }));
        expect(onOpenReports).toHaveBeenCalledTimes(1);
    });

    it('renders client project breakdown rows that navigate on click and handles empty / mixed currency states', async () => {
        const user = userEvent.setup();
        const onNavigateToProject = vi.fn();
        const recentStart = Date.now() - 2 * 24 * HOUR_MS;
        const recentDate = new Date(recentStart).toISOString().slice(0, 10);

        const { rerender } = render(
            <EntityProfitabilityPanel
                scope="client"
                currency="EUR"
                client={{ id: 'c1', title: 'Nordic Grid' }}
                projects={[
                    { id: 'p1', title: 'Portal', preferredClientId: 'c1' },
                ]}
                tasks={[{ id: 't1', projectId: 'p1', title: 'UI', billable: true }]}
                timeEntries={[{ id: 'e1', taskId: 't1', start: recentStart, end: recentStart + 4 * HOUR_MS }]}
                invoices={[{ id: 'i1', clientId: 'c1', projectId: 'p1', status: 'paid', date: recentDate, paidAt: recentStart, total: 900, currency: 'EUR' }]}
                expenses={[{ id: 'x1', clientId: 'c1', projectId: 'p1', date: recentDate, amount: 50, currency: 'USD', billable: false }]}
                enforcementEnabled={false}
                onNavigateToProject={onNavigateToProject}
            />
        );

        expect(screen.getByText('Mixed currencies detected')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cashflow' })).toBeDisabled();
        expect(await screen.findByTestId('mock-profitability-chart-hours')).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: /Portal/ }));
        expect(onNavigateToProject).toHaveBeenCalledWith('p1');

        // Empty client state
        rerender(
            <EntityProfitabilityPanel
                scope="client"
                currency="EUR"
                client={{ id: 'c2', title: 'Empty Client' }}
                projects={[]}
                tasks={[]}
                timeEntries={[]}
                invoices={[]}
                expenses={[]}
                enforcementEnabled={false}
            />
        );

        expect(screen.getByText('No activity in this window')).toBeInTheDocument();
        expect(screen.getByText('No project activity yet')).toBeInTheDocument();
        expect(screen.getByText('No time entries for this client yet')).toBeInTheDocument();
    });

    it('gates profitability KPIs and charts behind Pro while keeping Time Analytics free when enforcement is active', async () => {
        const user = userEvent.setup();
        const onOpenBilling = vi.fn();

        render(
            <EntityProfitabilityPanel
                scope="project"
                currency="EUR"
                project={{ id: 'p1', title: 'Lumina Web' }}
                projects={[{ id: 'p1', title: 'Lumina Web' }]}
                tasks={[{ id: 't1', projectId: 'p1', title: 'Work', billable: true }]}
                timeEntries={[{ id: 'e1', taskId: 't1', start: Date.now() - HOUR_MS, end: Date.now() }]}
                invoices={[{ id: 'i1', projectId: 'p1', status: 'paid', total: 1000, currency: 'EUR' }]}
                expenses={[]}
                enforcementEnabled={true}
                entitlementResolution={{ kind: 'unavailable', reason: 'disconnected' }}
                onOpenBilling={onOpenBilling}
            />
        );

        expect(screen.getByTestId('project-profitability-preview')).toBeInTheDocument();
        expect(screen.getByText('Project Profitability & Cashflow Trends')).toBeInTheDocument();
        expect(screen.queryByTestId('project-profitability-panel')).not.toBeInTheDocument();
        // Existing free Time Analytics remains available
        expect(screen.getByTestId('mock-metrics-display')).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'View Pro options' }));
        expect(onOpenBilling).toHaveBeenCalledTimes(1);
    });
});
