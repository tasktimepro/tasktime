import { canTaskBeBillable } from '@/domain/time/taskBillability';
import React, { useMemo, useState, useCallback, useEffect } from 'react';
import TaskHeader from './task/TaskHeader';
import TaskActions from './task/TaskActions';
import StartDateBadge from './task/StartDateBadge';
import SubtaskSection from './task/SubtaskSection';
import TimeEntriesModal from './TimeEntriesModal';
import AddTimeEntryModal from './modals/AddTimeEntryModal';
import { useToast } from '../hooks/useToast';
import { useTasks } from '../hooks/useTasks';
import { useTimeEntries } from '../hooks/useTimeEntries';
import { useTimers } from '../hooks/useTimers';
import { useProjects } from '../hooks/useProjects';
import useIsMobileLayout from '../hooks/useIsMobileLayout';
import { cn } from '@/lib/utils';
import { BILLABLE_TIME_THRESHOLD_MS } from '../constants/app';
import { formatDurationWithSeconds, getTodayString } from '../utils/dateUtils.ts';
import { getBillableDurationMs } from '../utils/timeEntryDurationUtils.ts';
import { startOfDay, endOfDay } from 'date-fns';

const EMPTY_ARRAY = [];

/**
 * TaskItem component - Displays individual task with timer controls and subtasks.
 * Uses Yjs hooks directly for state management
 * @param {Object} props
 */
const TaskItem = ({
    task,
    project = undefined,
    taskCollection,
    subtasksByParentId = undefined,
    timeEntriesByTaskId = undefined,
    recurringCompletionDate,
    onDelete,
    onCreateSubtask,
    onArchive,
    onUnarchive,
    onToggleBillable,
    onEditTask,
    onViewTask,
    dragHandle = null,
    dragActivatorRef = null,
    dragAttributes = {},
    dragListeners = {},
    isDragging = false,
    manualSortEnabled = false,
    subtaskDragPreview = null,
    showDecorativeSubtaskDragHandles = false,
}) => {
    const isMobileLayout = useIsMobileLayout();

    const [isEditing, setIsEditing] = useState(false);
    const [editTitle, setEditTitle] = useState(task.title);
    const [showTimeEntriesModal, setShowTimeEntriesModal] = useState(false);
    const [showAddEntryModal, setShowAddEntryModal] = useState(false);
    const [addEntryDateStr, setAddEntryDateStr] = useState(null);
    const [showCreateSubtaskForm, setShowCreateSubtaskForm] = useState(false);
    const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
    const [newSubtaskNote, setNewSubtaskNote] = useState('');
    const [newSubtaskStartDate, setNewSubtaskStartDate] = useState('');
    const [newSubtaskEstimatedHours, setNewSubtaskEstimatedHours] = useState('');
    const [newSubtaskEstimatedFlatAmount, setNewSubtaskEstimatedFlatAmount] = useState('');
    const { showSuccess, showError } = useToast();
    
    // Yjs hooks for state — disable per-row collection observers when TaskTree provides shared snapshots
    const { tasks, updateTask, toggleRecurringCompletion, isCompletedOnDate } = useTasks({
        enabled: !taskCollection && !subtasksByParentId,
    });
    const { entries: hookTimeEntries } = useTimeEntries({
        enabled: !timeEntriesByTaskId,
    });
    const { getTimerForTask, stopTimer } = useTimers({ clockTaskId: task.id });
    const { projects } = useProjects({ enabled: project === undefined });

    const subtasks = useMemo(() => {
        if (subtasksByParentId) {
            return subtasksByParentId.get(task.id) || EMPTY_ARRAY;
        }
        const sourceTasks = taskCollection || tasks;

        return sourceTasks.filter((candidate) => candidate.parentTaskId === task.id);
    }, [subtasksByParentId, taskCollection, tasks, task.id]);

    // Compute task state
    const timerKey = task.projectId || task.id;
    const projectTimer = getTimerForTask(task.id, task.projectId);
    const isAnyTimerActive = !!projectTimer;
    const isTimerActive = !!projectTimer && projectTimer.taskId === task.id;
    const isCompleted = task.recurring && recurringCompletionDate
        ? isCompletedOnDate(task, recurringCompletionDate)
        : (task.completed || false);
    const isArchived = task.archived || false;
    
    // Check if this task or any subtask has active timer
    const subtaskIds = useMemo(() => subtasks.map(s => s.id), [subtasks]);
    const isRelatedToActiveTimer = isAnyTimerActive && projectTimer && (
        projectTimer.taskId === task.id || subtaskIds.includes(projectTimer.taskId)
    );
    
    // Should dim if another task (not related) has an active timer
    const shouldDimTask = isAnyTimerActive && !projectTimer?.isPaused && !isRelatedToActiveTimer;

    const effectiveDateStr = useMemo(() => {
        if (!task.recurring) return null;
        return recurringCompletionDate || getTodayString();
    }, [task.recurring, recurringCompletionDate]);

    const currentProject = useMemo(() => {
        if (project !== undefined) {
            return project;
        }
        if (!task.projectId) {
            return null;
        }

        return projects.find((candidate) => candidate.id === task.projectId) || null;
    }, [project, projects, task.projectId]);
    const showSubtaskEstimateFields = Boolean(
        currentProject
        && !currentProject.isPersonal
        && currentProject.preferredClientId
    );
    const canBillTask = canTaskBeBillable(task, currentProject);
    const isFlatRateProject = Boolean(currentProject?.flatRate);

    const getEntryOverlapMs = useCallback((entry, dayStart, dayEnd) => {
        if (!entry || typeof entry.end !== 'number') return 0;
        if (entry.source === 'invoice-adjustment') return 0;
        if (entry.end <= entry.start) return 0;

        const overlapStart = Math.max(entry.start, dayStart);
        const overlapEnd = Math.min(entry.end, dayEnd);

        if (overlapEnd <= overlapStart) return 0;
        return overlapEnd - overlapStart;
    }, []);

    const taskOwnEntries = useMemo(() => {
        if (timeEntriesByTaskId) {
            return timeEntriesByTaskId.get(task.id) || EMPTY_ARRAY;
        }
        return hookTimeEntries.filter((entry) => entry.taskId === task.id);
    }, [timeEntriesByTaskId, hookTimeEntries, task.id]);

    const taskSubtreeEntries = useMemo(() => {
        if (timeEntriesByTaskId) {
            if (subtaskIds.length === 0) {
                return taskOwnEntries;
            }
            const combined = [...taskOwnEntries];
            for (const subId of subtaskIds) {
                const subEntries = timeEntriesByTaskId.get(subId);
                if (subEntries && subEntries.length > 0) {
                    combined.push(...subEntries);
                }
            }
            return combined;
        }
        const allIds = new Set([task.id, ...subtaskIds]);
        return hookTimeEntries.filter((entry) => allIds.has(entry.taskId));
    }, [timeEntriesByTaskId, hookTimeEntries, taskOwnEntries, task.id, subtaskIds]);

    // Calculate total time for this task
    const mainTaskTime = useMemo(() => {
        if (task.recurring && effectiveDateStr) {
            const [year, month, day] = effectiveDateStr.split('-').map(Number);
            const date = new Date(year, month - 1, day);
            const dayStart = startOfDay(date).getTime();
            const dayEnd = endOfDay(date).getTime();

            return taskOwnEntries
                .reduce((sum, e) => sum + getEntryOverlapMs(e, dayStart, dayEnd), 0);
        }

        return taskOwnEntries
            .filter(e => e.source !== 'invoice-adjustment' && typeof e.end === 'number')
            .reduce((sum, e) => sum + (e.end - e.start), 0);
    }, [taskOwnEntries, task.recurring, effectiveDateStr, getEntryOverlapMs]);

    const liveTaskTime = useMemo(() => {
        const timerTime = isTimerActive ? (projectTimer?.elapsedTime || 0) : 0;
        return mainTaskTime + timerTime;
    }, [mainTaskTime, isTimerActive, projectTimer]);

    // Calculate total time including subtasks
    const totalTimeWithSubtasks = useMemo(() => {
        if (task.recurring && effectiveDateStr) {
            const [year, month, day] = effectiveDateStr.split('-').map(Number);
            const date = new Date(year, month - 1, day);
            const dayStart = startOfDay(date).getTime();
            const dayEnd = endOfDay(date).getTime();

            return taskSubtreeEntries
                .reduce((sum, e) => sum + getEntryOverlapMs(e, dayStart, dayEnd), 0);
        }

        return taskSubtreeEntries
            .filter(e => e.source !== 'invoice-adjustment' && typeof e.end === 'number')
            .reduce((sum, e) => sum + (e.end - e.start), 0);
    }, [taskSubtreeEntries, task.recurring, effectiveDateStr, getEntryOverlapMs]);

    // Auto-mark billable when significant time logged (post last billed) and user hasn't set it
    const hasSignificantBillableTime = useMemo(() => {
        const cutoff = task.lastBilledAt || task.createdAt || 0;
        const relevantEntries = taskSubtreeEntries.filter((entry) => {
            if (!entry || typeof entry.end !== 'number') return false;
            if (entry.end <= entry.start) return false;
            if (entry.source === 'invoice-adjustment') return false;
            return entry.start > cutoff;
        });

        const totalBillableMs = relevantEntries.reduce((total, entry) => {
            return total + getBillableDurationMs(entry);
        }, 0);

        return totalBillableMs >= BILLABLE_TIME_THRESHOLD_MS;
    }, [taskSubtreeEntries, task.lastBilledAt, task.createdAt]);

    useEffect(() => {
        if (canBillTask && !task.archived && hasSignificantBillableTime && !task.billableSetByUser && !task.billable) {
            updateTask(task.id, { billable: true, lastActive: Date.now() });
        }
    }, [canBillTask, task.archived, hasSignificantBillableTime, task.billableSetByUser, task.billable, task.id, updateTask]);

    /**
     * Toggle task completion status.
     * @param {boolean} checked
     */
    const handleToggleComplete = useCallback(async (checked) => {
        const now = Date.now();

        // If timer is active for this task, stop it and create entry
        if (isTimerActive && projectTimer?.startTime) {
            try {
                if (!await stopTimer(timerKey)) return;
            } catch (error) {
                showError(error instanceof Error ? error.message : 'Could not stop the timer.');
                return;
            }
        }

        if (task.recurring && recurringCompletionDate) {
            toggleRecurringCompletion(task.id, recurringCompletionDate);
            if (checked && task.promptTimeEntry) {
                setAddEntryDateStr(effectiveDateStr);
                setShowAddEntryModal(true);
            }
            return;
        }

        const todayStr = getTodayString();
        updateTask(task.id, {
            completed: checked,
            completedOnDate: checked ? todayStr : null,
            lastActive: now
        });
    }, [isTimerActive, projectTimer, task.id, task.recurring, task.promptTimeEntry, recurringCompletionDate, effectiveDateStr, showError, stopTimer, updateTask, toggleRecurringCompletion, timerKey]);

    /**
     * Update task title.
     * @param {Event} e
     */
    const handleUpdateTitle = useCallback((e) => {
        e.preventDefault();

        if (!editTitle.trim()) return;

        updateTask(task.id, { title: editTitle.trim(), lastActive: Date.now() });
        setIsEditing(false);
    }, [editTitle, task.id, updateTask]);

    /**
     * Cancel editing.
     */
    const cancelEdit = useCallback(() => {
        setEditTitle(task.title);
        setIsEditing(false);
    }, [task.title]);

    const handleEditTask = useCallback(() => {
        if (onEditTask) {
            onEditTask(task);
            return;
        }
        setIsEditing(true);
    }, [onEditTask, task]);

    const handleViewTask = useCallback(() => {
        if (!onViewTask) return;
        onViewTask(task, { dateStr: recurringCompletionDate || null });
    }, [onViewTask, task, recurringCompletionDate]);

    /**
     * Create a new subtask.
     * @param {Event} e
     */
    const handleCreateSubtask = useCallback((e) => {
        e.preventDefault();

        if (!newSubtaskTitle.trim()) return;

        if (onCreateSubtask) {
            onCreateSubtask({
                parentTaskId: task.id,
                title: newSubtaskTitle,
                note: newSubtaskNote,
                startDate: newSubtaskStartDate || null,
                recurring: null,
                ...(showSubtaskEstimateFields ? {
                    estimatedHours: newSubtaskEstimatedHours,
                    estimatedFlatAmount: isFlatRateProject ? newSubtaskEstimatedFlatAmount : undefined,
                } : {})
            });

            setNewSubtaskTitle('');
            setNewSubtaskNote('');
            setNewSubtaskStartDate('');
            setNewSubtaskEstimatedHours('');
            setNewSubtaskEstimatedFlatAmount('');
            setShowCreateSubtaskForm(false);
        }
    }, [isFlatRateProject, newSubtaskEstimatedFlatAmount, newSubtaskEstimatedHours, newSubtaskNote, newSubtaskStartDate, newSubtaskTitle, onCreateSubtask, showSubtaskEstimateFields, task.id]);

    /**
     * Cancel subtask creation.
     */
    const cancelCreateSubtask = useCallback(() => {
        setNewSubtaskTitle('');
        setNewSubtaskNote('');
        setNewSubtaskStartDate('');
        setNewSubtaskEstimatedHours('');
        setNewSubtaskEstimatedFlatAmount('');
        setShowCreateSubtaskForm(false);
    }, []);

    const resolvedDragHandle = dragHandle ? (
        <span
            ref={dragActivatorRef}
            className="inline-flex cursor-grab active:cursor-grabbing"
            {...dragAttributes}
            {...dragListeners}
        >
            {dragHandle}
        </span>
    ) : null;

    return (
        <div className={`bg-card border border-border rounded-lg overflow-hidden ${shouldDimTask ? 'opacity-50 pointer-events-none' : ''} ${isCompleted ? 'bg-muted/50' : ''} ${isDragging ? 'shadow-md' : ''}`}>
            <div className={cn(isMobileLayout ? 'p-3' : 'p-4')}>
                {isMobileLayout ? (
                    <div>
                        <TaskHeader
                            task={task}
                            isEditing={isEditing}
                            editTitle={editTitle}
                            setEditTitle={setEditTitle}
                            isCompleted={isCompleted}
                            isArchived={isArchived}
                            onToggleComplete={handleToggleComplete}
                            onSaveTitle={handleUpdateTitle}
                            onCancelEdit={cancelEdit}
                            onShowTimeEntries={() => setShowTimeEntriesModal(true)}
                            mainTaskTime={mainTaskTime}
                            totalTimeWithSubtasks={totalTimeWithSubtasks}
                            isSubtask={false}
                            showTimeDisplay={false}
                            showCheckbox={!task.recurring || Boolean(recurringCompletionDate)}
                            onTitleClick={handleViewTask}
                            leadingAccessory={resolvedDragHandle}
                        />

                        <div className="mt-1.5 flex w-full flex-wrap items-center justify-end gap-2" data-testid={`task-item-secondary-${task.id}`}>
                            {(task.startDate || task.recurring) && (
                                <StartDateBadge
                                    startDate={task.startDate}
                                    recurring={task.recurring}
                                    completed={isCompleted}
                                />
                            )}

                            {liveTaskTime > 0 && (
                                <div className="flex-shrink-0 text-xs text-muted-foreground">
                                    {formatDurationWithSeconds(liveTaskTime)}
                                </div>
                            )}

                            <TaskActions
                                task={task}
                                isEditing={isEditing}
                                isTimerActive={isTimerActive}
                                anyTimerActive={isAnyTimerActive}
                                isArchived={isArchived}
                                isCompleted={isCompleted}
                                isRelatedToActiveTimer={isRelatedToActiveTimer}
                                onArchive={onArchive}
                                onUnarchive={onUnarchive}
                                onDelete={onDelete}
                                onToggleBillable={canBillTask ? onToggleBillable : undefined}
                                onShowTimeEntries={() => setShowTimeEntriesModal(true)}
                                onEdit={handleEditTask}
                            />
                        </div>
                    </div>
                ) : (
                    <div className="flex items-center justify-between gap-3">
                        <TaskHeader
                            task={task}
                            isEditing={isEditing}
                            editTitle={editTitle}
                            setEditTitle={setEditTitle}
                            isCompleted={isCompleted}
                            isArchived={isArchived}
                            onToggleComplete={handleToggleComplete}
                            onSaveTitle={handleUpdateTitle}
                            onCancelEdit={cancelEdit}
                            onShowTimeEntries={() => setShowTimeEntriesModal(true)}
                            mainTaskTime={mainTaskTime}
                            totalTimeWithSubtasks={totalTimeWithSubtasks}
                            isSubtask={false}
                            showTimeDisplay={false}
                            showCheckbox={!task.recurring || Boolean(recurringCompletionDate)}
                            onTitleClick={handleViewTask}
                            leadingAccessory={resolvedDragHandle}
                        />

                        {(task.startDate || task.recurring) && (
                            <StartDateBadge
                                startDate={task.startDate}
                                recurring={task.recurring}
                                completed={isCompleted}
                            />
                        )}

                        {liveTaskTime > 0 && (
                            <div className="flex-shrink-0 text-xs text-muted-foreground">
                                {formatDurationWithSeconds(liveTaskTime)}
                            </div>
                        )}

                        <TaskActions
                            task={task}
                            isEditing={isEditing}
                            isTimerActive={isTimerActive}
                            anyTimerActive={isAnyTimerActive}
                            isArchived={isArchived}
                            isCompleted={isCompleted}
                            isRelatedToActiveTimer={isRelatedToActiveTimer}
                            onArchive={onArchive}
                            onUnarchive={onUnarchive}
                            onDelete={onDelete}
                            onToggleBillable={canBillTask ? onToggleBillable : undefined}
                            onShowTimeEntries={() => setShowTimeEntriesModal(true)}
                            onEdit={handleEditTask}
                        />
                    </div>
                )}
            </div>

            {showTimeEntriesModal && (
                <TimeEntriesModal
                    isOpen={showTimeEntriesModal}
                    onClose={() => setShowTimeEntriesModal(false)}
                    task={task}
                />
            )}

            {showAddEntryModal && (
                <AddTimeEntryModal
                    isOpen={showAddEntryModal}
                    onClose={() => {
                        setShowAddEntryModal(false);
                        setAddEntryDateStr(null);
                    }}
                    task={task}
                    initialDateStr={addEntryDateStr}
                />
            )}

            {!task.recurring && (
                <SubtaskSection
                    subtasks={subtasks}
                    task={task}
                    onToggleBillable={canBillTask ? onToggleBillable : undefined}
                    onCreateSubtask={onCreateSubtask}
                    showCreateSubtaskForm={showCreateSubtaskForm}
                    setShowCreateSubtaskForm={setShowCreateSubtaskForm}
                    newSubtaskTitle={newSubtaskTitle}
                    setNewSubtaskTitle={setNewSubtaskTitle}
                    newSubtaskNote={newSubtaskNote}
                    setNewSubtaskNote={setNewSubtaskNote}
                    newSubtaskStartDate={newSubtaskStartDate}
                    setNewSubtaskStartDate={setNewSubtaskStartDate}
                    newSubtaskEstimatedHours={newSubtaskEstimatedHours}
                    setNewSubtaskEstimatedHours={setNewSubtaskEstimatedHours}
                    newSubtaskEstimatedFlatAmount={newSubtaskEstimatedFlatAmount}
                    setNewSubtaskEstimatedFlatAmount={setNewSubtaskEstimatedFlatAmount}
                    showEstimateFields={showSubtaskEstimateFields}
                    isFlatRateProject={isFlatRateProject}
                    handleCreateSubtask={handleCreateSubtask}
                    cancelCreateSubtask={cancelCreateSubtask}
                    isArchived={isArchived}
                    anyTimerActive={isAnyTimerActive}
                    isRelatedToActiveTimer={isRelatedToActiveTimer}
                    showSuccess={showSuccess}
                    onEditTask={onEditTask}
                    onViewTask={onViewTask}
                    manualSortEnabled={manualSortEnabled}
                    useExternalDragContext={manualSortEnabled}
                    dragPreview={subtaskDragPreview}
                    showDecorativeDragHandles={showDecorativeSubtaskDragHandles}
                />
            )}
        </div>
    );
};

export default React.memo(TaskItem);
