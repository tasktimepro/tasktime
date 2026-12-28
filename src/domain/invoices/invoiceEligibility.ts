import type { Invoice, Task, TimeEntry } from '@/stores/yjs/types';
import { isStoredDateWithinBillingRange } from '@/utils/billingPeriodUtils';
import { getBillableDurationMs } from '@/utils/timeEntryDurationUtils';
import { isInvoiceCanceled } from '@/utils/invoiceUtils';
import { isTimestampStartWithinStoredDateRange } from '@/utils/reportDateBoundary';

const HOUR_IN_MS = 60 * 60 * 1000;

type LegacyInvoiceTask = {
    id?: string;
    originalHours?: number | null;
    originalTimeMs?: number | null;
    mergedSubtasks?: Array<string | { id?: string }>;
};

type LegacyInvoice = Invoice & {
    tasks?: LegacyInvoiceTask[];
};

type InvoiceEligibilityInput = {
    tasks: Task[];
    timeEntries: TimeEntry[];
    invoices?: Invoice[];
    billingPeriodStart?: string;
    billingPeriodEnd?: string;
    /** Optional precomputed set from collectLegacyBilledTimeEntryIds to avoid redundant passes. */
    legacyBilledEntryIds?: Set<string>;
};

const isValidSourceEntry = (entry: TimeEntry): boolean => (
    typeof entry.start === 'number'
    && typeof entry.end === 'number'
    && entry.end > entry.start
    && entry.source !== 'invoice-adjustment'
);

export const hasExplicitBillingMarker = (entry: TimeEntry): boolean => Boolean(
    entry.billedInvoiceId
    || entry.billedAt
    || entry.billedHourlyRate
);

const getLegacyInvoiceTaskIds = (invoiceTask: LegacyInvoiceTask): Set<string> => {
    const taskIds = new Set<string>();

    if (invoiceTask.id) {
        taskIds.add(invoiceTask.id);
    }

    (invoiceTask.mergedSubtasks || []).forEach((subtask) => {
        const taskId = typeof subtask === 'string' ? subtask : subtask?.id;

        if (taskId) {
            taskIds.add(taskId);
        }
    });

    return taskIds;
};

const getLegacyInvoiceTaskDuration = (invoiceTask: LegacyInvoiceTask) => {
    if (
        typeof invoiceTask.originalTimeMs === 'number'
        && Number.isFinite(invoiceTask.originalTimeMs)
        && invoiceTask.originalTimeMs >= 0
    ) {
        return {
            durationMs: invoiceTask.originalTimeMs,
            exact: true,
        };
    }

    if (
        typeof invoiceTask.originalHours === 'number'
        && Number.isFinite(invoiceTask.originalHours)
        && invoiceTask.originalHours >= 0
    ) {
        return {
            durationMs: invoiceTask.originalHours * HOUR_IN_MS,
            exact: false,
        };
    }

    return null;
};

const durationsMatch = (expectedMs: number, actualMs: number, exact: boolean): boolean => {
    if (exact) {
        return Math.abs(expectedMs - actualMs) < 1;
    }

    const expectedHours = Math.round((expectedMs / HOUR_IN_MS) * 100) / 100;
    const actualHours = Math.round((actualMs / HOUR_IN_MS) * 100) / 100;

    return expectedHours === actualHours;
};

/**
 * Recover exact legacy billing evidence without mutating persisted entries.
 *
 * Older finalized invoices could record task source duration and advance the
 * task cutoff without writing an entry-level billing marker to every source
 * entry. Markerless entries are considered legacy-billed only when the stored
 * invoice duration can account for every candidate exactly. Ambiguous records
 * remain eligible so genuinely late-arriving work is never silently consumed.
 */
export const collectLegacyBilledTimeEntryIds = ({
    tasks,
    timeEntries,
    invoices = [],
}: Omit<InvoiceEligibilityInput, 'billingPeriodStart' | 'billingPeriodEnd' | 'legacyBilledEntryIds'>): Set<string> => {
    const taskMap = new Map(tasks.map((task) => [task.id, task]));
    const legacyBilledEntryIds = new Set<string>();
    const sortedInvoices = [...invoices]
        .filter((invoice) => (
            invoice.status !== 'draft'
            && !isInvoiceCanceled(invoice)
            && !invoice.billingSelectionSnapshot
        ))
        .sort((left, right) => (left.createdAt || 0) - (right.createdAt || 0));

    if (sortedInvoices.length === 0) {
        return legacyBilledEntryIds;
    }

    // Pre-index valid source entries by taskId once so invoice-task matching is
    // O(E + I * T * E_task) rather than O(I * T * E).
    const entriesByTaskId = new Map<string, TimeEntry[]>();
    for (const entry of timeEntries) {
        if (!taskMap.has(entry.taskId) || !isValidSourceEntry(entry)) {
            continue;
        }
        const bucket = entriesByTaskId.get(entry.taskId);
        if (bucket) {
            bucket.push(entry);
        } else {
            entriesByTaskId.set(entry.taskId, [entry]);
        }
    }

    sortedInvoices.forEach((invoiceRecord) => {
        const invoice = invoiceRecord as LegacyInvoice;

        if (!invoice.billingPeriodStart || !invoice.billingPeriodEnd) {
            return;
        }

        (invoice.tasks || []).forEach((invoiceTask) => {
            const sourceTaskIds = getLegacyInvoiceTaskIds(invoiceTask);
            const taskDuration = getLegacyInvoiceTaskDuration(invoiceTask);

            if (!taskDuration || sourceTaskIds.size === 0) {
                return;
            }

            const hasKnownTask = Array.from(sourceTaskIds).some((taskId) => taskMap.has(taskId));

            if (!hasKnownTask) {
                return;
            }

            const collectMarkerlessForBoundary = (
                matcher: (timestamp: number, start: string, end: string) => boolean
            ) => {
                const matchedEntries: TimeEntry[] = [];
                for (const taskId of sourceTaskIds) {
                    const taskEntries = entriesByTaskId.get(taskId);
                    if (!taskEntries) continue;
                    for (const entry of taskEntries) {
                        if (matcher(
                            entry.start,
                            invoice.billingPeriodStart || '',
                            invoice.billingPeriodEnd || ''
                        )) {
                            matchedEntries.push(entry);
                        }
                    }
                }
                const explicitlyLinkedDurationMs = matchedEntries
                    .filter((entry) => entry.billedInvoiceId === invoice.id)
                    .reduce((total, entry) => total + getBillableDurationMs(entry), 0);
                const markerlessCandidates = matchedEntries.filter((entry) => (
                    !hasExplicitBillingMarker(entry)
                    && !legacyBilledEntryIds.has(entry.id)
                    && (
                        typeof invoice.createdAt !== 'number'
                        || typeof entry.createdAt !== 'number'
                        || entry.createdAt <= invoice.createdAt
                    )
                ));
                const markerlessDurationMs = markerlessCandidates
                    .reduce((total, entry) => total + getBillableDurationMs(entry), 0);
                const matches = markerlessCandidates.length > 0
                    && durationsMatch(
                        taskDuration.durationMs,
                        explicitlyLinkedDurationMs + markerlessDurationMs,
                        taskDuration.exact
                    );
                return { matches, markerlessCandidates };
            };

            // Preserve the historical instant-to-midnight boundary first, then
            // fall back to local calendar end-day inclusive matching so pre-fix
            // snapshot-less invoices that billed end-day entries do not double-bill.
            const midnightResult = collectMarkerlessForBoundary(isStoredDateWithinBillingRange);
            const matchedCandidates = midnightResult.matches
                ? midnightResult.markerlessCandidates
                : (() => {
                    const inclusiveResult = collectMarkerlessForBoundary(isTimestampStartWithinStoredDateRange);
                    return inclusiveResult.matches ? inclusiveResult.markerlessCandidates : [];
                })();

            matchedCandidates.forEach((entry) => legacyBilledEntryIds.add(entry.id));
        });
    });

    return legacyBilledEntryIds;
};

/**
 * Return the shared UI/agent invoice candidates for the supplied tasks.
 */
export const getInvoiceEligibleTimeEntries = ({
    tasks,
    timeEntries,
    invoices = [],
    billingPeriodStart = '',
    billingPeriodEnd = '',
    legacyBilledEntryIds: precomputedLegacyBilledEntryIds,
}: InvoiceEligibilityInput): TimeEntry[] => {
    const billableTaskIds = new Set(
        tasks
            .filter((task) => task.billable === true)
            .map((task) => task.id)
    );
    const legacyBilledEntryIds = precomputedLegacyBilledEntryIds ?? collectLegacyBilledTimeEntryIds({
        tasks,
        timeEntries,
        invoices,
    });

    return timeEntries.filter((entry) => (
        billableTaskIds.has(entry.taskId)
        && isValidSourceEntry(entry)
        && !hasExplicitBillingMarker(entry)
        && !legacyBilledEntryIds.has(entry.id)
        && isTimestampStartWithinStoredDateRange(entry.start, billingPeriodStart, billingPeriodEnd)
    ));
};
