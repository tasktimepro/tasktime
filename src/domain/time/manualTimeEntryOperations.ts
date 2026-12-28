import { hasExplicitBillingMarker } from '@/domain/invoices/invoiceEligibility';
import type { MultiTimerState, Task, TimeEntry } from '@/stores/yjs/types';
import { buildBillableDurationFields } from '@/utils/timeEntryDurationUtils';
import { checkTimeOverlap } from '@/utils/timeValidationUtils';

export class TimeEntryOperationError extends Error {
    constructor(
        public readonly code: 'INVALID_INPUT' | 'NOT_FOUND' | 'CONFLICT',
        message: string,
        public readonly details?: Record<string, unknown>,
    ) {
        super(message);
        this.name = 'TimeEntryOperationError';
    }
}

export function isTimeEntryBilled(entry: TimeEntry): boolean {
    return hasExplicitBillingMarker(entry);
}

export function isManualTimeEntryLocked(entry: TimeEntry, task?: Task | null): boolean {
    return isTimeEntryBilled(entry) || Boolean(task?.lastBilledAt && entry.start <= task.lastBilledAt);
}

function assertTiming(start: number, end: number): void {
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
        throw new TimeEntryOperationError('INVALID_INPUT', 'Time entry start/end are invalid.');
    }
}

function assertAfterBillingCutoff(task: Task, start: number): void {
    const billingCutoff = task.lastBilledAt || 0;
    if (billingCutoff > 0 && start <= billingCutoff) {
        throw new TimeEntryOperationError(
            'CONFLICT',
            'Cannot place time entries on or before the latest billed time entry.',
            { billingCutoff },
        );
    }
}

function assertNoOverlap({
    task,
    tasks,
    entries,
    timers = [],
    start,
    end,
    now,
    excludeEntryId,
}: {
    task: Task;
    tasks: Task[];
    entries: TimeEntry[];
    timers?: MultiTimerState[];
    start: number;
    end: number;
    now: number;
    excludeEntryId?: string;
}): void {
    const targetProjectKey = task.projectId || task.id;
    const overlap = checkTimeOverlap(
        start,
        end,
        targetProjectKey,
        entries,
        tasks.map((candidate) => ({
            ...candidate,
            projectId: candidate.projectId || candidate.id,
        })),
        excludeEntryId || null,
    );

    if (!overlap.isValid) {
        throw new TimeEntryOperationError('CONFLICT', overlap.error || 'Time entry overlaps an existing entry.');
    }

    for (const timer of timers) {
        const timerTask = tasks.find((candidate) => candidate.id === timer.taskId);
        const timerProjectKey = timerTask ? (timerTask.projectId || timerTask.id) : timer.projectId;
        if (timerProjectKey !== targetProjectKey) continue;

        const timerStart = timer.startTime;
        const timerEnd = timer.paused
            ? timer.startTime + Math.max(0, timer.pausedElapsedTime || 0)
            : Math.max(now, timer.startTime);

        if (start < timerEnd && end > timerStart) {
            const taskTitle = timerTask?.title || 'Active timer';
            throw new TimeEntryOperationError(
                'CONFLICT',
                `Time range overlaps with an active or paused timer for "${taskTitle}".`,
            );
        }
    }
}

export function buildManualTimeEntry({
    id,
    task,
    tasks,
    entries,
    timers = [],
    start,
    end,
    note,
    billingIncrementMinutes,
    now,
}: {
    id: string;
    task: Task;
    tasks: Task[];
    entries: TimeEntry[];
    timers?: MultiTimerState[];
    start: number;
    end: number;
    note?: string | null;
    billingIncrementMinutes?: number | null;
    now: number;
}): TimeEntry {
    assertTiming(start, end);
    assertAfterBillingCutoff(task, start);
    assertNoOverlap({ task, tasks, entries, timers, start, end, now });

    return {
        id,
        taskId: task.id,
        start,
        end,
        note: note?.trim() || undefined,
        ...buildBillableDurationFields({ start, end, billingIncrementMinutes }),
        createdAt: now,
        updatedAt: now,
    };
}

export function buildManualTimeEntryUpdate({
    entry,
    sourceTask,
    task,
    tasks,
    entries,
    timers = [],
    updates,
    now,
}: {
    entry: TimeEntry;
    sourceTask?: Task | null;
    task: Task;
    tasks: Task[];
    entries: TimeEntry[];
    timers?: MultiTimerState[];
    updates: Partial<Pick<TimeEntry, 'taskId' | 'start' | 'end' | 'note' | 'billingIncrementMinutes'>>;
    now: number;
}): TimeEntry {
    if (isManualTimeEntryLocked(entry, sourceTask || task)) {
        throw new TimeEntryOperationError('CONFLICT', 'Billed time entries cannot be edited.', { entryId: entry.id });
    }

    const start = updates.start ?? entry.start;
    const end = updates.end ?? entry.end;
    assertTiming(start, end);
    assertAfterBillingCutoff(task, start);
    assertNoOverlap({ task, tasks, entries, timers, start, end, now, excludeEntryId: entry.id });

    const hasIncrementUpdate = Object.prototype.hasOwnProperty.call(updates, 'billingIncrementMinutes');
    const timingChanged = start !== entry.start || end !== entry.end;
    let durationFields: Pick<TimeEntry, 'billedDurationMs' | 'billingIncrementMinutes'> = {};

    if (hasIncrementUpdate) {
        const rebuilt = buildBillableDurationFields({
            start,
            end,
            billingIncrementMinutes: updates.billingIncrementMinutes,
        });
        durationFields = {
            billedDurationMs: rebuilt.billedDurationMs ?? null,
            billingIncrementMinutes: rebuilt.billingIncrementMinutes ?? null,
        };
    } else if (timingChanged && typeof entry.billingIncrementMinutes === 'number') {
        const rebuilt = buildBillableDurationFields({
            start,
            end,
            billingIncrementMinutes: entry.billingIncrementMinutes,
        });
        durationFields = {
            billedDurationMs: rebuilt.billedDurationMs ?? null,
            billingIncrementMinutes: rebuilt.billingIncrementMinutes ?? entry.billingIncrementMinutes,
        };
    } else if (timingChanged && end <= start && entry.billedDurationMs) {
        durationFields = {
            billedDurationMs: null,
        };
    }

    return {
        ...entry,
        taskId: task.id,
        start,
        end,
        note: typeof updates.note === 'string'
            ? updates.note.trim() || undefined
            : (updates.note === null ? undefined : entry.note),
        ...durationFields,
        updatedAt: now,
    };
}

export function assertManualTimeEntryDeletion(entry: TimeEntry, task?: Task | null): void {
    if (isManualTimeEntryLocked(entry, task)) {
        throw new TimeEntryOperationError('CONFLICT', 'Billed time entries cannot be deleted.', { entryId: entry.id });
    }
}
