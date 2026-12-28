import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ClientDashboard from './ClientDashboard';

const hookMocks = vi.hoisted(() => ({
    updateClient: vi.fn(),
    deleteClient: vi.fn(),
    deleteProject: vi.fn(),
    updateProject: vi.fn(),
    deleteTask: vi.fn(),
    deleteEntry: vi.fn(),
    deleteInvoice: vi.fn(),
    deleteExpense: vi.fn(),
    unbillExpensesForInvoice: vi.fn(),
    deleteRecurrence: vi.fn(),
    preferences: { currency: 'USD' },
    expenses: [],
    showSuccess: vi.fn(),
}));

vi.mock('../hooks/useClients.ts', () => ({
    useClients: () => ({ updateClient: hookMocks.updateClient, deleteClient: hookMocks.deleteClient })
}));

vi.mock('../hooks/useProjects.ts', () => ({
    useProjects: () => ({ deleteProject: hookMocks.deleteProject, updateProject: hookMocks.updateProject })
}));

vi.mock('../hooks/useTasks.ts', () => ({
    useTasks: () => ({ deleteTask: hookMocks.deleteTask })
}));

vi.mock('../hooks/useTimeEntries.ts', () => ({
    useTimeEntries: () => ({ deleteEntry: hookMocks.deleteEntry })
}));

vi.mock('../hooks/useInvoices.ts', () => ({
    useInvoices: () => ({ deleteInvoice: hookMocks.deleteInvoice })
}));

vi.mock('../hooks/useExpenses.ts', () => ({
    useExpenses: () => ({ expenses: hookMocks.expenses, deleteExpense: hookMocks.deleteExpense, unbillExpensesForInvoice: hookMocks.unbillExpensesForInvoice })
}));

vi.mock('../hooks/useExpenseRecurrences.ts', () => ({
    useExpenseRecurrences: () => ({ recurrences: [], deleteRecurrence: hookMocks.deleteRecurrence })
}));

vi.mock('../hooks/usePreferences.ts', () => ({
    usePreferences: () => ({ preferences: hookMocks.preferences })
}));

vi.mock('../hooks/useToast.ts', () => ({
    useToast: () => ({ showSuccess: hookMocks.showSuccess })
}));

vi.mock('@/config/billingFeatures', () => ({
    BILLING_FEATURES: { advancedReportsEnforcement: false }
}));

vi.mock('./InvoiceGenerator', () => ({
    default: ({ showButton = true }) => showButton
        ? <button type="button">New Invoice</button>
        : <div data-testid="mobile-generator-invoice">Invoice generator modal</div>
}));
vi.mock('./InvoicesList', () => ({ default: () => <div>Invoices list</div> }));
vi.mock('./MetricsDisplay', () => ({ default: () => <div>Metrics display</div> }));
vi.mock('./expenses/ExpensesSection', () => ({ default: () => <div>Expenses section</div> }));
vi.mock('./modals/ClientDeleteDialog', () => ({ default: () => null }));
vi.mock('./modals/ClientArchiveDialog', () => ({ default: () => null }));

describe('ClientDashboard', () => {
    const setMatchMedia = (matches) => {
        Object.defineProperty(window, 'matchMedia', {
            writable: true,
            value: vi.fn().mockImplementation(() => ({
                matches,
                media: '(max-width: 767px)',
                onchange: null,
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
                addListener: vi.fn(),
                removeListener: vi.fn(),
                dispatchEvent: vi.fn(),
            }))
        });
    };

    beforeEach(() => {
        setMatchMedia(false);
        hookMocks.expenses = [];
        localStorage.removeItem('exchangeRatesCache');
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('uses a horizontal stats rail on mobile', () => {
        setMatchMedia(true);

        render(
            <ClientDashboard
                client={{ id: 'client-1', title: 'Acme', defaultCurrency: 'USD' }}
                projects={[]}
                tasks={[]}
                timeEntries={[]}
                onBackToClients={vi.fn()}
                paymentMethods={[]}
                businessInfos={[]}
                clients={[]}
                invoices={[]}
                invoiceTemplates={[]}
                activeModal={null}
                navigateToProject={vi.fn()}
                openClientModal={vi.fn()}
                openProjectModal={vi.fn()}
                openBusinessModal={vi.fn()}
                openPaymentMethodModal={vi.fn()}
                openTemplateModal={vi.fn()}
                openExpenseModal={vi.fn()}
                openExpenseView={vi.fn()}
            />
        );

        const metricsRow = screen.getByTestId('client-metrics-row');
        expect(metricsRow.className.includes('overflow-x-auto')).toBe(true);
        expect(metricsRow.className.includes('flex')).toBe(true);
        expect(screen.queryByRole('button', { name: 'New Invoice' })).toBeNull();
    });

    it('uses the client icon with the saved client color in the dashboard heading', () => {
        render(
            <ClientDashboard
                client={{ id: 'client-1', title: 'Acme', color: '#ef4444', defaultCurrency: 'USD' }}
                projects={[]}
                tasks={[]}
                timeEntries={[]}
                onBackToClients={vi.fn()}
                paymentMethods={[]}
                businessInfos={[]}
                clients={[]}
                invoices={[]}
                invoiceTemplates={[]}
                activeModal={null}
                navigateToProject={vi.fn()}
                openClientModal={vi.fn()}
                openProjectModal={vi.fn()}
                openBusinessModal={vi.fn()}
                openPaymentMethodModal={vi.fn()}
                openTemplateModal={vi.fn()}
                openExpenseModal={vi.fn()}
                openExpenseView={vi.fn()}
            />
        );

        const heading = screen.getByRole('heading', { name: 'Acme' });
        const icon = screen.getByTestId('client-color-icon');

        expect(icon).toHaveClass('lucide-user');
        expect(icon).toHaveStyle({ color: '#ef4444' });
        expect(heading.parentElement).toContainElement(icon);
    });

    it('places the Unbilled heading above compact icon and amount rows', () => {
        render(
            <ClientDashboard
                client={{ id: 'client-1', title: 'Acme', defaultCurrency: 'USD' }}
                projects={[]}
                tasks={[]}
                timeEntries={[]}
                onBackToClients={vi.fn()}
                paymentMethods={[]}
                businessInfos={[]}
                clients={[]}
                invoices={[]}
                invoiceTemplates={[]}
                activeModal={null}
                navigateToProject={vi.fn()}
                openClientModal={vi.fn()}
                openProjectModal={vi.fn()}
                openBusinessModal={vi.fn()}
                openPaymentMethodModal={vi.fn()}
                openTemplateModal={vi.fn()}
                openExpenseModal={vi.fn()}
                openExpenseView={vi.fn()}
            />
        );

        const content = screen.getByTestId('client-unbilled-metric-content');
        const amounts = content.querySelector('dl');

        expect(content.firstElementChild).toBe(screen.getByText('Unbilled'));
        expect(amounts).toHaveClass('mt-2', 'space-y-1');
        expect(amounts.querySelector('svg')).toHaveClass('lucide-dollar-sign', 'h-4', 'w-4');
        expect(amounts.querySelector('dt')).toHaveClass('sr-only');
        expect(amounts.querySelector('dd')).toHaveClass('text-sm');
        expect(amounts.querySelector('dd span')).toHaveClass('font-semibold', 'text-foreground');
    });

    it('keeps the projects title and new project action inline on mobile until wrapping is needed', () => {
        setMatchMedia(true);

        render(
            <ClientDashboard
                client={{ id: 'client-1', title: 'Acme', defaultCurrency: 'USD' }}
                projects={[]}
                tasks={[]}
                timeEntries={[]}
                onBackToClients={vi.fn()}
                paymentMethods={[]}
                businessInfos={[]}
                clients={[]}
                invoices={[]}
                invoiceTemplates={[]}
                activeModal={null}
                navigateToProject={vi.fn()}
                openClientModal={vi.fn()}
                openProjectModal={vi.fn()}
                openBusinessModal={vi.fn()}
                openPaymentMethodModal={vi.fn()}
                openTemplateModal={vi.fn()}
                openExpenseModal={vi.fn()}
                openExpenseView={vi.fn()}
            />
        );

        const newProjectButton = screen.getByRole('button', { name: 'New Project' });
        const headerRow = newProjectButton.parentElement;
        const menuButton = screen.getByRole('button', { name: 'More actions' });
        const topHeaderRow = menuButton.parentElement?.parentElement;

        expect(newProjectButton.className.includes('shrink-0')).toBe(true);
        expect(headerRow?.className.includes('flex-wrap')).toBe(true);
        expect(headerRow?.className.includes('flex-col')).toBe(false);
        expect(topHeaderRow?.className.includes('flex-col')).toBe(false);
        expect(menuButton.className.includes('border')).toBe(true);
        expect(menuButton.className.includes('rounded-full')).toBe(true);
    });

    it('opens invoice generation from the mobile more-actions menu', async () => {
        const user = userEvent.setup();
        setMatchMedia(true);

        render(
            <ClientDashboard
                client={{ id: 'client-1', title: 'Acme', defaultCurrency: 'USD' }}
                projects={[]}
                tasks={[]}
                timeEntries={[]}
                onBackToClients={vi.fn()}
                paymentMethods={[]}
                businessInfos={[]}
                clients={[]}
                invoices={[]}
                invoiceTemplates={[]}
                activeModal={null}
                navigateToProject={vi.fn()}
                openClientModal={vi.fn()}
                openProjectModal={vi.fn()}
                openBusinessModal={vi.fn()}
                openPaymentMethodModal={vi.fn()}
                openTemplateModal={vi.fn()}
                openExpenseModal={vi.fn()}
                openExpenseView={vi.fn()}
            />
        );

        expect(screen.queryByTestId('mobile-generator-invoice')).not.toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'More actions' }));
        await user.click(await screen.findByRole('menuitem', { name: 'Generate Invoice' }));

        expect(screen.getByTestId('mobile-generator-invoice')).toBeInTheDocument();
    });

    it('shows the quote stage badge on quote-mode project cards', () => {
        render(
            <ClientDashboard
                client={{ id: 'client-1', title: 'Acme', defaultCurrency: 'USD' }}
                projects={[{
                    id: 'project-1',
                    title: 'Quote Test Project',
                    preferredClientId: 'client-1',
                    defaultCurrency: 'USD',
                    hourlyRate: 50,
                    statusMode: 'quote'
                }]}
                tasks={[]}
                timeEntries={[]}
                onBackToClients={vi.fn()}
                paymentMethods={[]}
                businessInfos={[]}
                clients={[{ id: 'client-1', title: 'Acme', defaultCurrency: 'USD' }]}
                invoices={[]}
                invoiceTemplates={[]}
                activeModal={null}
                navigateToProject={vi.fn()}
                openClientModal={vi.fn()}
                openProjectModal={vi.fn()}
                openBusinessModal={vi.fn()}
                openPaymentMethodModal={vi.fn()}
                openTemplateModal={vi.fn()}
                openExpenseModal={vi.fn()}
                openExpenseView={vi.fn()}
            />
        );

        expect(screen.getByText('Quote stage')).toBeInTheDocument();
        expect(screen.getByText('Quote Test Project')).toBeInTheDocument();
    });

    it('wraps long project titles on project cards instead of truncating them', () => {
        const longTitle = 'New AI with a very very long title here that will not fit on one line';

        render(
            <ClientDashboard
                client={{ id: 'client-1', title: 'Acme', defaultCurrency: 'USD' }}
                projects={[{
                    id: 'project-1',
                    title: longTitle,
                    preferredClientId: 'client-1',
                    defaultCurrency: 'USD',
                    hourlyRate: 50,
                }]}
                tasks={[]}
                timeEntries={[]}
                onBackToClients={vi.fn()}
                paymentMethods={[]}
                businessInfos={[]}
                clients={[{ id: 'client-1', title: 'Acme', defaultCurrency: 'USD' }]}
                invoices={[]}
                invoiceTemplates={[]}
                activeModal={null}
                navigateToProject={vi.fn()}
                openClientModal={vi.fn()}
                openProjectModal={vi.fn()}
                openBusinessModal={vi.fn()}
                openPaymentMethodModal={vi.fn()}
                openTemplateModal={vi.fn()}
                openExpenseModal={vi.fn()}
                openExpenseView={vi.fn()}
            />
        );

        const title = screen.getByRole('heading', { name: longTitle });

        expect(title.className).toContain('whitespace-normal');
        expect(title.className).toContain('break-words');
        expect(title.className).toContain('[overflow-wrap:anywhere]');
        expect(title.className).not.toContain('truncate');
    });

    it('hides the hourly subtitle for flat-rate project cards', () => {
        render(
            <ClientDashboard
                client={{ id: 'client-1', title: 'Acme', defaultCurrency: 'USD' }}
                projects={[{
                    id: 'project-1',
                    title: 'Quote Test Project',
                    preferredClientId: 'client-1',
                    defaultCurrency: 'USD',
                    hourlyRate: 50,
                    flatRate: true,
                }]}
                tasks={[]}
                timeEntries={[]}
                onBackToClients={vi.fn()}
                paymentMethods={[]}
                businessInfos={[]}
                clients={[{ id: 'client-1', title: 'Acme', defaultCurrency: 'USD' }]}
                invoices={[]}
                invoiceTemplates={[]}
                activeModal={null}
                navigateToProject={vi.fn()}
                openClientModal={vi.fn()}
                openProjectModal={vi.fn()}
                openBusinessModal={vi.fn()}
                openPaymentMethodModal={vi.fn()}
                openTemplateModal={vi.fn()}
                openExpenseModal={vi.fn()}
                openExpenseView={vi.fn()}
            />
        );

        expect(screen.queryByText(/per hour/i)).not.toBeInTheDocument();
        expect(screen.getByText('Quote Test Project')).toBeInTheDocument();
    });

    it('includes converted project expenses in project card invoice totals', async () => {
        vi.spyOn(globalThis, 'fetch').mockResolvedValue({
            ok: true,
            json: async () => ({ rates: { USD: 1, EUR: 0.92, CHF: 0.88 } })
        });
        hookMocks.expenses = [{
            id: 'expense-1',
            title: 'Project expense',
            projectId: 'project-1',
            clientId: 'client-1',
            amount: 40,
            currency: 'EUR',
            billable: true,
            billingStatus: 'unbilled',
            date: new Date().toISOString().slice(0, 10)
        }];

        render(
            <ClientDashboard
                client={{ id: 'client-1', title: 'Acme', defaultCurrency: 'CHF' }}
                projects={[{
                    id: 'project-1',
                    title: 'Health AI',
                    preferredClientId: 'client-1',
                    flatRate: true,
                }]}
                tasks={[{
                    id: 'task-1',
                    projectId: 'project-1',
                    title: 'Build',
                    billable: true,
                    estimatedFlatAmount: 3000,
                }]}
                timeEntries={[]}
                onBackToClients={vi.fn()}
                paymentMethods={[]}
                businessInfos={[]}
                clients={[{ id: 'client-1', title: 'Acme', defaultCurrency: 'CHF' }]}
                invoices={[]}
                invoiceTemplates={[]}
                activeModal={null}
                navigateToProject={vi.fn()}
                openClientModal={vi.fn()}
                openProjectModal={vi.fn()}
                openBusinessModal={vi.fn()}
                openPaymentMethodModal={vi.fn()}
                openTemplateModal={vi.fn()}
                openExpenseModal={vi.fn()}
                openExpenseView={vi.fn()}
            />
        );

        await waitFor(() => {
            expect(screen.getByText('CHF3038.26')).toBeInTheDocument();
        });

        const detailsLayout = screen.getByTestId('project-card-details');
        const detailText = screen.getByTestId('project-card-detail-text');
        const pills = screen.getByTestId('project-card-pills');

        expect(detailsLayout).toHaveClass('flex-wrap', 'items-end');
        expect(detailText.nextElementSibling).toBe(pills);
        expect(pills).toHaveClass('ml-auto', 'justify-end');
        expect(pills).toContainElement(screen.getByText('CHF3038.26').closest('button'));
        expect(pills).not.toHaveClass('mt-auto', 'pt-4');
    });

    it('formats large paid revenue totals with grouping separators', () => {
        render(
            <ClientDashboard
                client={{ id: 'client-1', title: 'Acme', defaultCurrency: 'CHF' }}
                projects={[{
                    id: 'project-1',
                    title: 'Health AI',
                    preferredClientId: 'client-1',
                }]}
                tasks={[]}
                timeEntries={[]}
                onBackToClients={vi.fn()}
                paymentMethods={[]}
                businessInfos={[]}
                clients={[{ id: 'client-1', title: 'Acme', defaultCurrency: 'CHF' }]}
                invoices={[{
                    id: 'invoice-1',
                    clientId: 'client-1',
                    projectId: 'project-1',
                    invoiceNumber: 'INV-1',
                    status: 'paid',
                    total: 12345.67,
                    currency: 'CHF',
                    paidAt: Date.now(),
                }]}
                invoiceTemplates={[]}
                activeModal={null}
                navigateToProject={vi.fn()}
                openClientModal={vi.fn()}
                openProjectModal={vi.fn()}
                openBusinessModal={vi.fn()}
                openPaymentMethodModal={vi.fn()}
                openTemplateModal={vi.fn()}
                openExpenseModal={vi.fn()}
                openExpenseView={vi.fn()}
            />
        );

        expect(screen.getByText('CHF12,345.67')).toBeInTheDocument();
    });

    it('shows an overdue badge on overdue project cards', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-03-24T12:00:00Z'));

        render(
            <ClientDashboard
                client={{ id: 'client-1', title: 'Acme', defaultCurrency: 'USD' }}
                projects={[{
                    id: 'project-1',
                    title: 'Website',
                    preferredClientId: 'client-1',
                    defaultCurrency: 'USD',
                    hourlyRate: 50,
                    deadline: '2026-03-20'
                }]}
                tasks={[]}
                timeEntries={[]}
                onBackToClients={vi.fn()}
                paymentMethods={[]}
                businessInfos={[]}
                clients={[{ id: 'client-1', title: 'Acme', defaultCurrency: 'USD' }]}
                invoices={[]}
                invoiceTemplates={[]}
                activeModal={null}
                navigateToProject={vi.fn()}
                openClientModal={vi.fn()}
                openProjectModal={vi.fn()}
                openBusinessModal={vi.fn()}
                openPaymentMethodModal={vi.fn()}
                openTemplateModal={vi.fn()}
                openExpenseModal={vi.fn()}
                openExpenseView={vi.fn()}
            />
        );

        expect(screen.getByText('Overdue')).toBeInTheDocument();
        expect(screen.getByText(/4 days overdue/i)).toBeInTheDocument();

        vi.useRealTimers();
    });

    it('switches across Projects, Expenses, Invoices, and Profitability tabs and links to Reports', async () => {
        const user = userEvent.setup();
        const navigateToReports = vi.fn();

        render(
            <ClientDashboard
                client={{ id: 'client-1', title: 'Acme', defaultCurrency: 'EUR' }}
                projects={[{ id: 'project-1', title: 'Website', preferredClientId: 'client-1', hourlyRate: 100 }]}
                tasks={[]}
                timeEntries={[]}
                onBackToClients={vi.fn()}
                paymentMethods={[]}
                businessInfos={[]}
                clients={[{ id: 'client-1', title: 'Acme', defaultCurrency: 'EUR' }]}
                invoices={[]}
                invoiceTemplates={[]}
                activeModal={null}
                navigateToProject={vi.fn()}
                navigateToReports={navigateToReports}
                openClientModal={vi.fn()}
                openProjectModal={vi.fn()}
                openBusinessModal={vi.fn()}
                openPaymentMethodModal={vi.fn()}
                openTemplateModal={vi.fn()}
                openExpenseModal={vi.fn()}
                openExpenseView={vi.fn()}
            />
        );

        expect(screen.getByRole('tab', { name: /Projects \(1\)/ })).toHaveAttribute('aria-selected', 'true');

        await user.click(screen.getByRole('tab', { name: /Expenses \(0\)/ }));
        expect(screen.getByText('Expenses section')).toBeInTheDocument();

        await user.click(screen.getByRole('tab', { name: /Invoices \(0\)/ }));
        expect(screen.getByText('Invoices list')).toBeInTheDocument();

        await user.click(screen.getByRole('tab', { name: 'Profitability' }));
        expect(screen.getByTestId('client-profitability-panel')).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Open in Reports' }));
        expect(navigateToReports).toHaveBeenCalledWith({ section: 'statement' });
    });
});
