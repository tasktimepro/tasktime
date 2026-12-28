import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StatusBadge } from './status-badge';

describe('StatusBadge', () => {
    it.each([
        ['paid', 'Paid', 'status-success-surface', true],
        ['overdue', 'Overdue', 'status-danger-surface', false],
        ['canceled', 'Canceled', 'status-danger-surface', false],
        ['draft', 'Draft', 'bg-secondary', false],
        ['outstanding', 'Outstanding', 'status-warning-surface', false],
        ['sent', 'Outstanding', 'status-warning-surface', false],
        ['delivered', 'Sent', 'border-border', true],
        ['unpaid', 'Unpaid', 'status-warning-surface', false],
        ['expense-overdue', 'Overdue', 'status-warning-surface', false],
        ['today', 'Today', 'bg-secondary', false],
        ['upcoming', 'Upcoming', 'bg-secondary', false],
        ['recurring', 'Recurring', 'bg-secondary', false],
        ['billed', 'Billed', 'bg-secondary', true],
        ['unbilled', 'Unbilled', 'bg-secondary', false],
        ['billable', 'Billable', 'bg-secondary', false],
        ['claimed', 'Claimed', 'status-success-surface', true],
        ['unclaimed', 'Unclaimed', 'border-border', false],
        ['excluded', 'Excluded', 'bg-secondary', false],
    ])('renders canonical styling and casing for status %s', (status, expectedLabel, expectedClass, hasIcon) => {
        const { container } = render(<StatusBadge status={status} />);
        const badge = screen.getByText(expectedLabel).closest('div');

        expect(badge).toHaveClass(expectedClass);
        expect(Boolean(container.querySelector('svg'))).toBe(hasIcon);
    });

    it('renders optional sensitive amount and custom label overrides', () => {
        render(
            <>
                <StatusBadge status="paid" amount="€1,220.00" />
                <StatusBadge status="overdue" label="14d overdue" />
                <StatusBadge status="custom-state" />
            </>,
        );

        expect(screen.getByText('€1,220.00')).toHaveClass('sensitive-data');
        expect(screen.getByText('14d overdue').closest('div')).toHaveClass('status-danger-surface');
        expect(screen.getByText('Custom-state').closest('div')).toHaveClass('bg-secondary');
    });

    it('supports hiding the icon and handles non-string fallback status safely', () => {
        const { container } = render(
            <>
                <StatusBadge status="paid" showIcon={false} />
                <StatusBadge status="" />
            </>,
        );

        expect(container.querySelector('svg')).toBeNull();
        expect(screen.getByText('Unknown')).toBeInTheDocument();
    });
});
