import PropTypes from 'prop-types';
import { Badge } from '@/components/ui/badge';
import { CheckIcon, PaperAirplaneIcon } from '@/components/ui/icons';
import { cn } from '@/lib/utils';

const STATUS_BADGE_CONFIG = {
    // Invoice statuses
    paid: { variant: 'success', label: 'Paid', icon: CheckIcon },
    overdue: { variant: 'error', label: 'Overdue' },
    canceled: { variant: 'error', label: 'Canceled' },
    draft: { variant: 'secondary', label: 'Draft' },
    outstanding: { variant: 'warning', label: 'Outstanding' },
    sent: { variant: 'warning', label: 'Outstanding' },
    delivered: { variant: 'outline', label: 'Sent', icon: PaperAirplaneIcon },

    // Expense payment & billing statuses
    unpaid: { variant: 'warning', label: 'Unpaid' },
    'expense-overdue': { variant: 'warning', label: 'Overdue' },
    today: { variant: 'secondary', label: 'Today' },
    upcoming: { variant: 'secondary', label: 'Upcoming' },
    recurring: { variant: 'secondary', label: 'Recurring' },
    billed: { variant: 'secondary', label: 'Billed', icon: CheckIcon },
    unbilled: { variant: 'secondary', label: 'Unbilled' },
    billable: { variant: 'secondary', label: 'Billable' },

    // Tax claim statuses
    claimed: { variant: 'success', label: 'Claimed', icon: CheckIcon },
    unclaimed: { variant: 'outline', label: 'Unclaimed' },
    excluded: { variant: 'secondary', label: 'Excluded' },
};

const normalizeStatusKey = (status) => {
    if (typeof status !== 'string') {
        return '';
    }

    return status.trim().toLowerCase();
};

/**
 * Canonical status pill shared across Invoices, Expenses, and Reports so
 * Paid, Outstanding, Overdue, Draft, Canceled, Unpaid, Billed, and Claim
 * badges share consistent variants, casing, and icons everywhere.
 */
function StatusBadge({
    status,
    label = null,
    amount = null,
    showIcon = true,
    className = '',
    ...props
}) {
    const key = normalizeStatusKey(status);
    const config = STATUS_BADGE_CONFIG[key] || {
        variant: 'secondary',
        label: typeof status === 'string' && status.trim()
            ? status.trim().charAt(0).toUpperCase() + status.trim().slice(1)
            : 'Unknown',
    };
    const Icon = showIcon ? config.icon : null;
    const resolvedLabel = label ?? config.label;

    return (
        <Badge
            variant={config.variant}
            className={cn('whitespace-nowrap', className)}
            {...props}
        >
            {Icon ? <Icon className="mr-1 h-3 w-3 shrink-0" aria-hidden="true" /> : null}
            {resolvedLabel}
            {amount ? (
                <>
                    <span className="mx-1" aria-hidden="true">•</span>
                    <span className="sensitive-data">{amount}</span>
                </>
            ) : null}
        </Badge>
    );
}

StatusBadge.propTypes = {
    status: PropTypes.string.isRequired,
    label: PropTypes.node,
    amount: PropTypes.node,
    showIcon: PropTypes.bool,
    className: PropTypes.string,
};

export { StatusBadge };
export default StatusBadge;
