import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Expenses from './Expenses';

const createMatchMedia = (matchesByQuery = {}) => vi.fn().mockImplementation((query) => ({
    matches: Boolean(matchesByQuery[query]),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
}));

const toLocalStorageDate = (date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
};

const expensesState = vi.hoisted(() => ({
    expenses: [],
    markAsPaid: vi.fn(),
    markAsUnpaid: vi.fn(),
    createExpenseWithPaymentSnapshot: vi.fn(),
    isLoading: false,
    error: null,
    retryHistory: vi.fn(),
}));

const recurrenceState = vi.hoisted(() => ({
    recurrences: [],
    isLoading: false,
    generatePendingExpenses: vi.fn(),
    pauseRecurrence: vi.fn(),
    resumeRecurrence: vi.fn(),
    deleteRecurrence: vi.fn(),
}));

const expenseCategoryState = vi.hoisted(() => ({
    expenseCategories: [
        { id: 'category-1', name: 'Software & subscriptions', archived: false },
    ],
}));

const urlState = vi.hoisted(() => ({ section: 'all' }));

vi.mock('@/hooks/useUrlState.ts', () => ({
    useUrlState: () => ({
        urlParams: { section: urlState.section, create: null },
        updateUrl: vi.fn(),
    }),
}));

vi.mock('@/hooks/useExpenses.ts', () => ({
    useExpenses: () => expensesState,
}));

vi.mock('@/hooks/useExpenseRecurrences.ts', () => ({
    useExpenseRecurrences: () => recurrenceState,
}));

vi.mock('@/hooks/useClients.ts', () => ({
    useClients: () => ({
        clients: [
            { id: 'client-1', title: 'Acme Co', archived: false, color: '#3b82f6' },
        ],
    }),
}));

vi.mock('@/hooks/useProjects.ts', () => ({
    useProjects: () => ({
        projects: [
            { id: 'project-1', title: 'Website', archived: false, preferredClientId: 'client-1', color: '#22c55e' },
        ],
        getProjectsByClient: vi.fn(() => [
            { id: 'project-1', title: 'Website', archived: false, preferredClientId: 'client-1', color: '#22c55e' },
        ]),
    }),
}));

vi.mock('@/hooks/usePreferences.ts', () => ({
    usePreferences: () => ({
        preferences: {
            currency: 'EUR',
        },
    }),
}));

vi.mock('@/hooks/useExpenseCategories.ts', () => ({
    useExpenseCategories: () => expenseCategoryState,
}));

vi.mock('@/hooks/useToast.ts', () => ({
    useToast: () => ({
        showSuccess: vi.fn(),
    }),
}));

vi.mock('@/components/expenses/ExpenseList', () => ({
    default: () => <div data-testid="expense-list">Expense list</div>,
}));

vi.mock('@/components/expenses/ExpenseSpendingChart', () => ({
    default: () => <div>Monthly paid expenses</div>,
}));

vi.mock('@/components/PaymentMethods', () => ({
    default: () => <div data-testid="payment-methods">Payment methods</div>,
}));

vi.mock('@/components/BusinessInfo', () => ({
    default: () => <div data-testid="business-info">Business info</div>,
}));

vi.mock('@/components/modals/ExpenseCategoryManagerModal', () => ({
    default: ({ isOpen }) => isOpen ? <div data-testid="expense-category-manager">Expense category manager</div> : null,
}));

describe('Expenses', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        expensesState.expenses = [];
        expensesState.isLoading = false;
        expensesState.error = null;
        recurrenceState.recurrences = [];
        expenseCategoryState.allExpenseCategories = undefined;
        urlState.section = 'all';
        window.matchMedia = createMatchMedia();
    });

    it('uses the expense category color for recurring cards instead of project or client colors', () => {
        urlState.section = 'recurring';
        expenseCategoryState.allExpenseCategories = [{ id: 'software', name: 'Software', color: '#ef4444', archived: false }];
        recurrenceState.recurrences = [{
            id: 'recurrence-1',
            title: 'Monthly Hosting',
            categoryId: 'software',
            clientId: 'client-1',
            projectId: 'project-1',
            repeat: 'monthly',
            startDate: '2026-09-01',
            amount: 20,
            amountType: 'fixed',
            currency: 'EUR',
            active: true,
        }];

        render(<Expenses openExpenseModal={vi.fn()} openExpenseView={vi.fn()} />);

        const card = screen.getByText('Monthly Hosting').closest('.border-l-4');
        expect(card).toHaveStyle({ borderLeftColor: '#ef4444' });
    });

    it('adds paid spending summaries while keeping old outstanding expenses visible', () => {
        const today = toLocalStorageDate(new Date());
        expenseCategoryState.allExpenseCategories = [{ id: 'archived-category', name: 'Archived software', archived: true }];
        expensesState.expenses = [
            { id: 'paid', title: 'Software', date: today, amount: 50, currency: 'EUR', paymentStatus: 'paid', categoryId: 'archived-category' },
            { id: 'overdue', title: 'Old unpaid', date: '2020-01-01', amount: 999, currency: 'EUR', paymentStatus: 'unpaid' },
        ];
        render(<Expenses openExpenseModal={vi.fn()} openExpenseView={vi.fn()} />);
        expect(screen.getByRole('region', { name: 'Expense summary' })).toHaveTextContent('€50.00');
        expect(screen.getByRole('region', { name: 'Expense summary' })).toHaveTextContent('Archived software');
        expect(screen.getByRole('tab', { name: 'Outstanding (1)' })).toBeInTheDocument();
        expect(screen.getByRole('region', { name: 'Spending overview' })).toBeInTheDocument();
        expect(screen.getByRole('region', { name: 'Recent activity' })).toBeInTheDocument();
    });

    it('prioritizes history retry over loading without showing incomplete overview totals', () => {
        expensesState.isLoading = true;
        expensesState.error = 'Unable to load expense history.';
        render(<Expenses openExpenseModal={vi.fn()} openExpenseView={vi.fn()} />);
        expect(screen.getByRole('alert')).toHaveTextContent('Unable to load expense history.');
        expect(screen.getAllByLabelText('Unavailable')).toHaveLength(4);
        expect(screen.queryByRole('region', { name: 'Spending overview' })).not.toBeInTheDocument();
        expect(screen.queryByText('Loading expense overview…')).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        expect(expensesState.retryHistory).toHaveBeenCalledOnce();
        expect(recurrenceState.generatePendingExpenses).not.toHaveBeenCalled();
    });

    it('opens the mobile filter sheet', () => {
        render(
            <Expenses
                openExpenseModal={vi.fn()}
                openExpenseView={vi.fn()}
                openPaymentMethodModal={vi.fn()}
                editPaymentMethodModal={vi.fn()}
                openBusinessModal={vi.fn()}
                editBusinessModal={vi.fn()}
            />
        );

        fireEvent.click(screen.getByRole('button', { name: 'Filters' }));

        const dialog = screen.getByRole('dialog');

        expect(within(dialog).getByText('Filters')).toBeInTheDocument();
        expect(within(dialog).getByText('Reset filters')).toBeInTheDocument();
        expect(within(dialog).getByText('Apply filters')).toBeInTheDocument();
        expect(within(dialog).getByText('Paid status')).toBeInTheDocument();
    });

    it('uses neutral styling for the outstanding expenses tab', () => {
        expensesState.expenses = [
            {
                id: 'expense-1',
                title: 'Hosting',
                amount: 25,
                date: toLocalStorageDate(new Date()),
                paymentStatus: 'unpaid',
                archived: false,
            },
        ];

        render(
            <Expenses
                openExpenseModal={vi.fn()}
                openExpenseView={vi.fn()}
                openPaymentMethodModal={vi.fn()}
                editPaymentMethodModal={vi.fn()}
                openBusinessModal={vi.fn()}
                editBusinessModal={vi.fn()}
            />
        );

        expect(screen.getByRole('tab', { name: 'Outstanding (1)' }).className.includes('status-warning-tab')).toBe(false);
    });

    it('uses compact segmented pill styling for secondary status tabs on desktop', () => {
        render(
            <Expenses
                openExpenseModal={vi.fn()}
                openExpenseView={vi.fn()}
                openPaymentMethodModal={vi.fn()}
                editPaymentMethodModal={vi.fn()}
                openBusinessModal={vi.fn()}
                editBusinessModal={vi.fn()}
            />
        );

        const outstandingTab = screen.getByRole('tab', { name: 'Outstanding (0)' });
        const tabList = outstandingTab.closest('[role="tablist"]');
        expect(tabList).toHaveClass('rounded-lg', 'border', 'flex-wrap');
        expect(tabList).not.toHaveClass('border-b');
        expect(outstandingTab).toHaveClass('rounded-md');
    });

    it('uses segmented pill tabs on mobile without the old scroll-strip classes', () => {
        window.matchMedia = createMatchMedia({
            '(max-width: 767px)': true,
        });
        expensesState.expenses = [
            {
                id: 'expense-1',
                title: 'Hosting',
                amount: 25,
                date: toLocalStorageDate(new Date()),
                paymentStatus: 'unpaid',
                archived: false,
            },
        ];

        render(
            <Expenses
                openExpenseModal={vi.fn()}
                openExpenseView={vi.fn()}
                openPaymentMethodModal={vi.fn()}
                editPaymentMethodModal={vi.fn()}
                openBusinessModal={vi.fn()}
                editBusinessModal={vi.fn()}
            />
        );

        const outstandingTab = screen.getByRole('tab', { name: 'Outstanding (1)' });
        const tabList = outstandingTab.closest('[role="tablist"]');

        expect(tabList).not.toBeNull();
        expect(tabList.className).toContain('flex-wrap');
        expect(tabList).not.toHaveClass('overflow-x-auto');
        expect(tabList).not.toHaveClass('border-b');
        expect(outstandingTab.className).toContain('rounded-md');
        expect(outstandingTab.className.includes('rounded-none')).toBe(false);
    });

    it('matches the invoices mobile spacing between the top tabs and page title', () => {
        window.matchMedia = createMatchMedia({
            '(max-width: 767px)': true,
        });

        const { container } = render(
            <Expenses
                openExpenseModal={vi.fn()}
                openExpenseView={vi.fn()}
                openPaymentMethodModal={vi.fn()}
                editPaymentMethodModal={vi.fn()}
                openBusinessModal={vi.fn()}
                editBusinessModal={vi.fn()}
            />
        );

        expect(container.firstChild).not.toBeNull();
        expect(container.firstChild.className).toContain('space-y-4');
        expect(container.firstChild.className).not.toContain('overflow-x-hidden');
    });

    it('opens the category manager from the more actions menu', async () => {
        const user = userEvent.setup();

        render(
            <Expenses
                openExpenseModal={vi.fn()}
                openExpenseView={vi.fn()}
                openPaymentMethodModal={vi.fn()}
                editPaymentMethodModal={vi.fn()}
                openBusinessModal={vi.fn()}
                editBusinessModal={vi.fn()}
            />
        );

        await user.click(screen.getByRole('button', { name: 'More actions' }));
        const manageCategoriesItem = await screen.findByRole('menuitem', { name: 'Manage categories' });

        expect(manageCategoriesItem.querySelector('svg')).not.toBeNull();

        await user.click(manageCategoriesItem);

        expect(screen.getByTestId('expense-category-manager')).toBeInTheDocument();
    });
});
