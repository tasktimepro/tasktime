import { Fragment } from 'react';
import { StatusBadge } from '@/components/ui/status-badge';
import { Notice } from '@/components/ui/notice';
import { pluralize } from '@/domain/reports/reportOverviewAnalytics';
import { formatCurrency } from '@/utils/currencyUtils';
import { formatDuration, formatDurationWithSeconds, toDisplayDate } from '@/utils/dateUtils';
import { getInvoiceProjectTitle, getInvoiceStatus, getInvoiceTotal } from '@/utils/invoiceUtils';
import { cn } from '@/lib/utils';

const renderSensitive = (value, className = '') => (
    <span className={cn('sensitive-data', className)}>{value}</span>
);

/**
 * Compact bordered summary card replacing stacks of individual rounded mini-cards.
 */
export function CompactSummaryCard({ title, emptyMessage, rows }) {
    return (
        <div className="flex flex-col rounded-xl border border-border bg-card shadow-sm">
            <div className="border-b border-border px-3.5 py-2.5">
                <h3 className="text-sm font-semibold text-foreground">{title}</h3>
            </div>
            {rows.length === 0 ? (
                <div className="p-3.5 text-xs text-muted-foreground">{emptyMessage}</div>
            ) : (
                <ul className="divide-y divide-border">
                    {rows.map((row) => (
                        <li key={row.key || row.label} className="flex items-start justify-between gap-3 px-3.5 py-2.5 text-sm">
                            <div className="min-w-0 flex-1">
                                <div className={cn('truncate font-medium text-foreground', row.capitalize ? 'capitalize' : '')}>
                                    {row.label}
                                </div>
                                {row.meta ? (
                                    <div className="mt-0.5 text-xs text-muted-foreground">{row.meta}</div>
                                ) : null}
                            </div>
                            <span className="shrink-0 text-right font-semibold tabular-nums text-foreground">
                                {row.sensitive ? renderSensitive(row.value) : row.value}
                            </span>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

/**
 * Compact responsive Issued Invoices register table (table on desktop, dense cards on mobile).
 */
export function InvoicesRegisterTable({
    invoices,
    clientsById,
    businessInfosById,
    projectsById,
    preferredCurrency,
    emptyClient,
    emptyProject,
    emptyBusiness,
}) {
    return (
        <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
            <div className="overflow-x-auto">
                <table className="w-full min-w-[38rem] border-collapse text-left text-sm">
                    <thead className="border-b border-border bg-muted/35 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        <tr>
                            <th scope="col" className="px-4 py-2.5">Invoice</th>
                            <th scope="col" className="px-4 py-2.5">Client &amp; project</th>
                            <th scope="col" className="px-4 py-2.5">Dates</th>
                            <th scope="col" className="px-4 py-2.5">Status</th>
                            <th scope="col" className="px-4 py-2.5 text-right">Tax</th>
                            <th scope="col" className="px-4 py-2.5 text-right">Total</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                        {invoices.map((invoice) => {
                            const client = clientsById.get(invoice.clientId);
                            const business = invoice.businessInfoId ? businessInfosById.get(invoice.businessInfoId) : null;
                            const project = invoice.projectId ? projectsById.get(invoice.projectId) : null;
                            const status = getInvoiceStatus(invoice);
                            const currency = invoice.currency || preferredCurrency;

                            return (
                                <Fragment key={invoice.id}>
                                    <tr className="transition-colors hover:bg-muted/25">
                                        <td className="px-4 py-2.5 align-top font-semibold text-foreground whitespace-nowrap">
                                            {invoice.invoiceNumber}
                                        </td>
                                        <td className="px-4 py-2.5 align-top">
                                            <p className="font-medium text-foreground">
                                                {client?.title || emptyClient}
                                                {' · '}
                                                <span className="font-normal text-muted-foreground">
                                                    {getInvoiceProjectTitle(invoice, projectsById) || project?.title || emptyProject}
                                                </span>
                                            </p>
                                            <p className="mt-0.5 text-xs text-muted-foreground">
                                                {business?.businessName || business?.name || business?.title || emptyBusiness}
                                            </p>
                                        </td>
                                        <td className="px-4 py-2.5 align-top text-xs text-muted-foreground whitespace-nowrap">
                                            <div>Issued {toDisplayDate(invoice.date)}</div>
                                            {invoice.dueDate ? <div className="mt-0.5">Due {toDisplayDate(invoice.dueDate)}</div> : null}
                                        </td>
                                        <td className="px-4 py-2.5 align-top whitespace-nowrap">
                                            <StatusBadge status={status} />
                                        </td>
                                        <td className="px-4 py-2.5 align-top text-right text-xs tabular-nums text-muted-foreground whitespace-nowrap">
                                            {renderSensitive(formatCurrency(invoice.tax || 0, currency))}
                                        </td>
                                        <td className="px-4 py-2.5 align-top text-right font-semibold tabular-nums text-foreground whitespace-nowrap">
                                            {renderSensitive(formatCurrency(getInvoiceTotal(invoice), currency))}
                                        </td>
                                    </tr>
                                    {status === 'canceled' ? (
                                        <tr className="bg-muted/15">
                                            <td colSpan={6} className="px-4 py-2">
                                                <Notice
                                                    compact
                                                    title={`Canceled${invoice.canceledAt ? ` ${toDisplayDate(invoice.canceledAt, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}` : ''}`}
                                                >
                                                    <p className="break-words">{invoice.cancellationReason || 'No cancellation reason recorded'}</p>
                                                    <p className="mt-0.5">Original face value retained for audit; excluded from financial totals.</p>
                                                </Notice>
                                            </td>
                                        </tr>
                                    ) : null}
                                </Fragment>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

/**
 * Compact responsive Outstanding & Aging invoices table.
 */
export function OutstandingInvoicesTable({ rows }) {
    return (
        <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
            <div className="overflow-x-auto">
                <table className="w-full min-w-[34rem] border-collapse text-left text-sm">
                    <thead className="border-b border-border bg-muted/35 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        <tr>
                            <th scope="col" className="px-4 py-2.5">Invoice</th>
                            <th scope="col" className="px-4 py-2.5">Client &amp; project</th>
                            <th scope="col" className="px-4 py-2.5">Dates</th>
                            <th scope="col" className="px-4 py-2.5">Status</th>
                            <th scope="col" className="px-4 py-2.5 text-right">Amount</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                        {rows.map((row) => (
                            <tr key={row.id} className="transition-colors hover:bg-muted/25">
                                <td className="px-4 py-2.5 align-top font-semibold text-foreground whitespace-nowrap">
                                    {row.invoiceNumber}
                                </td>
                                <td className="px-4 py-2.5 align-top">
                                    <p className="font-medium text-foreground">
                                        {row.client}
                                        {' · '}
                                        <span className="font-normal text-muted-foreground">{row.project}</span>
                                    </p>
                                    <p className="mt-0.5 text-xs text-muted-foreground">{row.business}</p>
                                </td>
                                <td className="px-4 py-2.5 align-top text-xs text-muted-foreground whitespace-nowrap">
                                    <div>Issued {toDisplayDate(row.invoiceDate)}</div>
                                    <div className="mt-0.5">{row.dueDate ? `Due ${toDisplayDate(row.dueDate)}` : 'No due date'}</div>
                                </td>
                                <td className="px-4 py-2.5 align-top whitespace-nowrap">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <StatusBadge status={row.status} />
                                        {row.daysOverdue > 0 ? <StatusBadge status="overdue" label={`${row.daysOverdue}d overdue`} /> : null}
                                    </div>
                                </td>
                                <td className="px-4 py-2.5 align-top text-right whitespace-nowrap">
                                    <div className="font-semibold tabular-nums text-foreground">
                                        {renderSensitive(formatCurrency(row.total, row.currency))}
                                    </div>
                                    <div className="mt-0.5 text-xs text-muted-foreground">
                                        {row.daysOverdue > 0 ? `${pluralize(row.daysOverdue, 'day')} overdue` : 'Not due yet'}
                                    </div>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

/**
 * Compact responsive Hours Worked table with inline billable-ratio bars.
 */
export function HoursWorkedTable({ rows }) {
    return (
        <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
            <div className="overflow-x-auto">
                <table className="w-full min-w-[34rem] border-collapse text-left text-sm">
                    <thead className="border-b border-border bg-muted/35 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        <tr>
                            <th scope="col" className="px-4 py-2.5">Project</th>
                            <th scope="col" className="px-4 py-2.5">Client</th>
                            <th scope="col" className="px-4 py-2.5 text-right">Entries</th>
                            <th scope="col" className="px-4 py-2.5">Billable share</th>
                            <th scope="col" className="px-4 py-2.5 text-right">Billable</th>
                            <th scope="col" className="px-4 py-2.5 text-right">Total</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                        {rows.map((row) => {
                            const billablePct = row.totalMs > 0
                                ? Math.min(100, Math.round((row.billableMs / row.totalMs) * 100))
                                : 0;

                            return (
                                <tr key={row.key} className="transition-colors hover:bg-muted/25">
                                    <td className="px-4 py-2.5 font-semibold text-foreground">{row.projectTitle}</td>
                                    <td className="px-4 py-2.5 text-muted-foreground">{row.clientTitle}</td>
                                    <td className="px-4 py-2.5 text-right text-xs tabular-nums text-muted-foreground whitespace-nowrap">
                                        {pluralize(row.entriesCount, 'entry', 'entries')}
                                    </td>
                                    <td className="px-4 py-2.5">
                                        <div className="flex min-w-[7rem] items-center gap-2">
                                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                                                <div
                                                    className="h-full rounded-full bg-[hsl(var(--status-info-accent))]"
                                                    style={{ width: `${billablePct}%` }}
                                                />
                                            </div>
                                            <span className="w-8 text-right text-xs tabular-nums text-muted-foreground">{billablePct}%</span>
                                        </div>
                                    </td>
                                    <td className="px-4 py-2.5 text-right text-xs tabular-nums text-muted-foreground whitespace-nowrap">
                                        Billable {formatDurationWithSeconds(row.billableMs)}
                                    </td>
                                    <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-foreground whitespace-nowrap">
                                        {formatDurationWithSeconds(row.totalMs)}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

/**
 * Compact responsive To Invoice table.
 */
export function ToInvoiceTable({ rows, formatMoney }) {
    return (
        <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
            <div className="overflow-x-auto">
                <table className="w-full min-w-[34rem] border-collapse text-left text-sm">
                    <thead className="border-b border-border bg-muted/35 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        <tr>
                            <th scope="col" className="px-4 py-2.5">Project</th>
                            <th scope="col" className="px-4 py-2.5">Client</th>
                            <th scope="col" className="px-4 py-2.5 text-right">Uninvoiced time</th>
                            <th scope="col" className="px-4 py-2.5 text-right">Billable expenses</th>
                            <th scope="col" className="px-4 py-2.5 text-right">Time value</th>
                            <th scope="col" className="px-4 py-2.5 text-right">Total value</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                        {rows.map((row) => (
                            <tr key={row.key} className="transition-colors hover:bg-muted/25">
                                <td className="px-4 py-2.5 font-semibold text-foreground">{row.projectTitle}</td>
                                <td className="px-4 py-2.5 text-muted-foreground">{row.clientTitle}</td>
                                <td className="px-4 py-2.5 text-right tabular-nums text-foreground whitespace-nowrap">
                                    {formatDuration(row.uninvoicedHoursMs)}
                                </td>
                                <td className="px-4 py-2.5 text-right text-xs tabular-nums text-muted-foreground whitespace-nowrap">
                                    {pluralize(row.expenseCount, 'billable expense')}
                                </td>
                                <td className="px-4 py-2.5 text-right text-xs tabular-nums text-muted-foreground whitespace-nowrap">
                                    Time {renderSensitive(formatMoney(row.estimatedAmountsByCurrency))}
                                </td>
                                <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-foreground whitespace-nowrap">
                                    {renderSensitive(formatMoney(row.totalAmountsByCurrency))}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

/**
 * Compact responsive Work Summary tasks table.
 */
export function WorkSummaryTasksTable({ rows }) {
    return (
        <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
            <div className="overflow-x-auto">
                <table className="w-full min-w-[34rem] border-collapse text-left text-sm">
                    <thead className="border-b border-border bg-muted/35 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        <tr>
                            <th scope="col" className="px-4 py-2.5">Task</th>
                            <th scope="col" className="px-4 py-2.5">Activity</th>
                            <th scope="col" className="px-4 py-2.5">Dates</th>
                            <th scope="col" className="px-4 py-2.5 text-right">Billable</th>
                            <th scope="col" className="px-4 py-2.5 text-right">Total</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                        {rows.map((row) => (
                            <tr key={row.task} className="transition-colors hover:bg-muted/25">
                                <td className="px-4 py-2.5 font-semibold text-foreground">{row.task}</td>
                                <td className="px-4 py-2.5 text-xs text-muted-foreground whitespace-nowrap">
                                    {pluralize(row.entries, 'entry', 'entries')}
                                    {' · '}
                                    {pluralize(row.notes, 'note')}
                                </td>
                                <td className="px-4 py-2.5 text-xs text-muted-foreground whitespace-nowrap">
                                    {row.firstWorked ? `First ${row.firstWorked}` : ''}
                                    {row.firstWorked && row.lastWorked ? ' · ' : ''}
                                    {row.lastWorked ? `Last ${row.lastWorked}` : ''}
                                </td>
                                <td className="px-4 py-2.5 text-right text-xs tabular-nums text-muted-foreground whitespace-nowrap">
                                    Billable {row.billableDuration}
                                </td>
                                <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-foreground whitespace-nowrap">
                                    {row.totalDuration}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
