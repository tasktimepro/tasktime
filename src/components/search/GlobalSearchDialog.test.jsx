import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import GlobalSearchDialog from './GlobalSearchDialog';

const baseProps = {
    isOpen: true,
    onOpenChange: vi.fn(),
    onSelectItem: vi.fn(),
    projects: [
        { id: 'proj-1', title: 'Acme Redesign', preferredClientId: 'client-1', color: '#2563eb', archived: false, updatedAt: 500 },
        { id: 'proj-2', title: 'Studio Ops', color: '#10b981', archived: false, updatedAt: 400 },
    ],
    clients: [
        { id: 'client-1', title: 'Acme Studio', email: 'hello@acme.test', color: '#2563eb', archived: false },
    ],
    tasks: [
        { id: 'task-1', title: 'Finalize homepage layout', projectId: 'proj-1', completed: false },
    ],
    invoices: [
        { id: 'inv-1', invoiceNumber: 'INV-2026-100', clientId: 'client-1', status: 'paid', total: 1200, currency: 'EUR', issueDate: '2026-11-10' },
    ],
    expenses: [
        { id: 'exp-1', title: 'Figma Subscription', vendor: 'Figma', categoryId: 'cat-1', status: 'paid', amount: 30, currency: 'EUR', expenseDate: '2026-11-05' },
    ],
    categories: [
        { id: 'cat-1', name: 'Software' },
    ],
    timers: [
        { projectId: 'proj-1', taskId: 'task-1', paused: false },
    ],
    darkMode: false,
    totalsHidden: false,
    preferredCurrency: 'EUR',
};

describe('GlobalSearchDialog', () => {
    it('shows active timers, quick-jump projects, actions, and pages before typing', () => {
        render(<GlobalSearchDialog {...baseProps} />);

        const input = screen.getByRole('combobox', { name: 'Search workspace' });
        expect(input).toBeInTheDocument();
        expect(screen.getByText('Active timers')).toBeInTheDocument();
        expect(screen.getByText('Quick jump · Projects')).toBeInTheDocument();
        expect(screen.getByText('Actions')).toBeInTheDocument();
        expect(screen.getByText('Quick jump')).toBeInTheDocument();
        expect(screen.getAllByText('Running').length).toBeGreaterThan(0);
    });

    it('filters results live, supports arrow/home/end navigation, and selects on Enter', async () => {
        const user = userEvent.setup();
        const onOpenChange = vi.fn();
        const onSelectItem = vi.fn();

        render(
            <GlobalSearchDialog
                {...baseProps}
                onOpenChange={onOpenChange}
                onSelectItem={onSelectItem}
            />
        );

        const input = screen.getByRole('combobox', { name: 'Search workspace' });
        await user.type(input, 'acme');

        const options = screen.getAllByRole('option');
        expect(options.length).toBeGreaterThanOrEqual(2);
        expect(options[0]).toHaveAttribute('aria-selected', 'true');

        await user.keyboard('{ArrowDown}');
        expect(options[1]).toHaveAttribute('aria-selected', 'true');

        await user.keyboard('{ArrowUp}');
        expect(options[0]).toHaveAttribute('aria-selected', 'true');

        await user.keyboard('{End}');
        expect(options[options.length - 1]).toHaveAttribute('aria-selected', 'true');

        await user.keyboard('{Home}');
        expect(options[0]).toHaveAttribute('aria-selected', 'true');

        await user.keyboard('{Enter}');
        expect(onOpenChange).toHaveBeenCalledWith(false);
        expect(onSelectItem).toHaveBeenCalledWith(expect.objectContaining({
            entityId: expect.any(String),
        }));
    });

    it('renders invoice and expense status badges, clears query, and shows an empty state with no full stops', async () => {
        const user = userEvent.setup();
        const onSelectItem = vi.fn();
        const onOpenChange = vi.fn();

        render(
            <GlobalSearchDialog
                {...baseProps}
                onOpenChange={onOpenChange}
                onSelectItem={onSelectItem}
            />
        );

        const input = screen.getByRole('combobox', { name: 'Search workspace' });
        await user.type(input, 'INV-2026-100');

        const listbox = screen.getByRole('listbox', { name: 'Search results' });
        expect(within(listbox).getByText('Paid')).toBeInTheDocument();
        expect(screen.getByText('1 match')).toBeInTheDocument();

        // Clear query button resets input back to Quick jump
        await user.click(screen.getByRole('button', { name: 'Clear search' }));
        expect(input).toHaveValue('');
        expect(screen.getByText('Quick jump')).toBeInTheDocument();

        // Expense match
        await user.type(input, 'figma');
        expect(within(listbox).getByText('Paid')).toBeInTheDocument();

        // Unmatched query displays clean empty state without trailing periods
        await user.clear(input);
        await user.type(input, 'no-such-entity-xyz');
        expect(screen.getByText('No matching results')).toBeInTheDocument();
        expect(screen.getByText('Try searching by project, client, task, invoice number, expense, or action')).toBeInTheDocument();
    });

    it('updates active item on hover and selects on click', async () => {
        const user = userEvent.setup();
        const onSelectItem = vi.fn();
        const onOpenChange = vi.fn();

        render(
            <GlobalSearchDialog
                {...baseProps}
                onOpenChange={onOpenChange}
                onSelectItem={onSelectItem}
            />
        );

        const options = screen.getAllByRole('option');
        await user.pointer({ target: options[1], coords: { x: 10, y: 10 } });
        expect(options[1]).toHaveAttribute('aria-selected', 'true');

        await user.click(options[1]);
        expect(onOpenChange).toHaveBeenCalledWith(false);
        expect(onSelectItem).toHaveBeenCalledTimes(1);
    });
});
