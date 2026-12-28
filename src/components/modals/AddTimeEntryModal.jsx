import { canTaskBeBillable } from '@/domain/time/taskBillability';
/**
 * AddTimeEntryModal - Modal for adding a new time entry
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Modal from '../Modal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeDateInput } from '@/components/ui/native-date-input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { TimePicker } from '@/components/ui/time-picker';
import { useToast } from '@/hooks/useToast';
import { useTimeEntries } from '@/hooks/useTimeEntries';
import { useTasks } from '@/hooks/useTasks';
import { useProjects } from '@/hooks/useProjects';
import { BILLABLE_TIME_THRESHOLD_MS } from '@/constants/app';
import { getCurrentTimeString, getTodayString, parseStoredDate, timestampToDateString, timestampToTimeString, toStorageDate } from '@/utils/dateUtils.ts';
import { getBillableDurationMs } from '@/utils/timeEntryDurationUtils.ts';

/**
 * @param {Object} props
 * @param {boolean} props.isOpen
 * @param {() => void} props.onClose
 * @param {Object|null} props.task
 * @param {Object|null} [props.entry]
 * @param {string|null} [props.initialDateStr]
 */
const AddTimeEntryModal = ({
    isOpen,
    onClose,
    task,
    entry = null,
    initialDateStr = null
}) => {

    const { showSuccess, showError } = useToast();
    const { entries: timeEntries, createManualEntry, updateManualEntry } = useTimeEntries();
    const { updateTask } = useTasks();
    const { projects } = useProjects();

    const timeSpentInputRef = useRef(null);
    const hasManualStartOverrideRef = useRef(false);

    const MINUTES_PER_HOUR = 60;
    const HOURS_PER_DAY = 24;
    const DAYS_PER_WEEK = 7;
    const MINUTES_PER_DAY = HOURS_PER_DAY * MINUTES_PER_HOUR;
    const MINUTES_PER_WEEK = DAYS_PER_WEEK * MINUTES_PER_DAY;
    const allowSeconds = Boolean(entry);

    const [formData, setFormData] = useState({
        startDate: '',
        startTime: '',
        timeSpent: '',
        note: ''
    });
    const [isSaving, setIsSaving] = useState(false);

    const getDefaultStartTime = () => getCurrentTimeString().slice(0, 5);
    const formatStartTime = (timestamp, showSeconds = false) => {
        const time = timestampToTimeString(timestamp);
        return showSeconds ? time : time.slice(0, 5);
    };

    const formatDurationForInput = useCallback((durationMs, showSeconds = false) => {
        if (!durationMs || durationMs <= 0) return '';

        let remainingMs = durationMs;

        const weeksMs = MINUTES_PER_WEEK * 60 * 1000;
        const daysMs = MINUTES_PER_DAY * 60 * 1000;
        const hoursMs = MINUTES_PER_HOUR * 60 * 1000;
        const minutesMs = 60 * 1000;

        const weeks = Math.floor(remainingMs / weeksMs);
        remainingMs -= weeks * weeksMs;

        const days = Math.floor(remainingMs / daysMs);
        remainingMs -= days * daysMs;

        const hours = Math.floor(remainingMs / hoursMs);
        remainingMs -= hours * hoursMs;

        const minutes = Math.floor(remainingMs / minutesMs);
        remainingMs -= minutes * minutesMs;

        const seconds = Math.floor(remainingMs / 1000);

        const parts = [];

        if (weeks) parts.push(`${weeks}w`);
        if (days) parts.push(`${days}d`);
        if (hours) parts.push(`${hours}h`);
        if (minutes) parts.push(`${minutes}m`);
        if (showSeconds && seconds) parts.push(`${seconds}s`);
        if (parts.length === 0) {
            parts.push(showSeconds ? '0s' : '0m');
        }

        return parts.join(' ');
    }, [MINUTES_PER_DAY, MINUTES_PER_HOUR, MINUTES_PER_WEEK]);

    const resetForm = useCallback(() => {
        hasManualStartOverrideRef.current = false;

        if (entry) {
            setFormData({
                startDate: timestampToDateString(entry.start) || '',
                startTime: formatStartTime(entry.start, true),
                timeSpent: formatDurationForInput(entry.end - entry.start, true),
                note: entry.note || ''
            });
            return;
        }

        const todayDate = initialDateStr || getTodayString();
        const currentTime = getDefaultStartTime();

        setFormData({
            startDate: todayDate || '',
            startTime: currentTime,
            timeSpent: '',
            note: ''
        });
    }, [entry, initialDateStr, formatDurationForInput]);

    useEffect(() => {
        if (isOpen) {
            resetForm();
        }
    }, [isOpen, resetForm]);

    useEffect(() => {
        if (isOpen && timeSpentInputRef.current) {
            timeSpentInputRef.current.focus();
        }
    }, [isOpen]);

    const parseTimeSpentInput = (value) => {
        if (!value || !value.trim()) {
            return { isValid: false, error: 'Please enter time spent' };
        }

        const normalized = value.toLowerCase().replace(/,/g, ' ').trim();
        const compact = normalized.replace(/\s+/g, '');
        const allowedUnits = allowSeconds ? 'wdhms' : 'wdhm';
        const matches = [...compact.matchAll(new RegExp(`(\\d+)([${allowedUnits}])`, 'g'))];

        if (matches.length === 0) {
            return { isValid: false, error: allowSeconds ? 'Use format like 2w 4d 6h 45m 30s' : 'Use format like 2w 4d 6h 45m' };
        }

        const reconstructed = matches.map(match => `${match[1]}${match[2]}`).join('');
        if (reconstructed.length !== compact.length) {
            return { isValid: false, error: allowSeconds ? 'Use format like 2w 4d 6h 45m 30s' : 'Use format like 2w 4d 6h 45m' };
        }

        let totalMs = 0;

        matches.forEach(match => {
            const amount = parseInt(match[1], 10);
            const unit = match[2];

            if (Number.isNaN(amount) || amount <= 0) {
                return;
            }

            switch (unit) {
                case 'w':
                    totalMs += amount * MINUTES_PER_WEEK * 60 * 1000;
                    break;
                case 'd':
                    totalMs += amount * MINUTES_PER_DAY * 60 * 1000;
                    break;
                case 'h':
                    totalMs += amount * MINUTES_PER_HOUR * 60 * 1000;
                    break;
                case 'm':
                    totalMs += amount * 60 * 1000;
                    break;
                case 's':
                    totalMs += amount * 1000;
                    break;
                default:
                    break;
            }
        });

        if (totalMs <= 0) {
            return { isValid: false, error: 'Time spent must be greater than 0' };
        }

        return { isValid: true, durationMs: totalMs };
    };

    const updateFormForTimeSpent = (value) => {
        const durationResult = parseTimeSpentInput(value);
        const shouldAutoSetStart = !initialDateStr && !entry && !hasManualStartOverrideRef.current;
        const now = Date.now();

        setFormData(prev => {
            const nextForm = {
                ...prev,
                timeSpent: value
            };

            if (durationResult.isValid && shouldAutoSetStart) {
                const startTimestamp = now - durationResult.durationMs;
                nextForm.startDate = timestampToDateString(startTimestamp);
                nextForm.startTime = formatStartTime(startTimestamp, false);
            }

            return nextForm;
        });
    };

    const handleStartDateChange = (event) => {
        hasManualStartOverrideRef.current = true;
        setFormData(prev => ({ ...prev, startDate: event.target.value }));
    };

    const handleStartTimeChange = (event) => {
        hasManualStartOverrideRef.current = true;
        setFormData(prev => ({ ...prev, startTime: event.target.value }));
    };

    const projectHasHourlyRate = useMemo(() => {
        if (!task?.projectId) return false;
        const project = projects.find(p => p.id === task.projectId);
        return canTaskBeBillable(task, project) && typeof project.hourlyRate === 'number' && project.hourlyRate > 0;
    }, [task, projects]);

    const taskBillableTimeMs = useMemo(() => {
        if (!task) return 0;
        const taskLastBilledAt = task.lastBilledAt || task.createdAt || 0;
        return timeEntries
            .filter(entry => entry.taskId === task.id && entry.end && entry.start > taskLastBilledAt)
            .reduce((sum, entry) => sum + getBillableDurationMs(entry), 0);
    }, [task, timeEntries]);

    const maybeMarkTaskBillable = useCallback((addedDurationMs) => {
        if (!task || task.billable || task.billableSetByUser) return;
        if (!projectHasHourlyRate) return;

        const newTotalTime = taskBillableTimeMs + addedDurationMs;
        if (newTotalTime >= BILLABLE_TIME_THRESHOLD_MS) {
            updateTask(task.id, { billable: true, lastActive: Date.now() });
        }
    }, [task, projectHasHourlyRate, taskBillableTimeMs, updateTask]);

    const handleSubmit = async () => {
        if (!task || isSaving) return;

        if (!formData.startDate || !formData.startTime) {
            showError('Please fill in date started and start time');
            return;
        }

        const durationResult = parseTimeSpentInput(formData.timeSpent);
        if (!durationResult.isValid) {
            showError(durationResult.error);
            return;
        }

        const selectedDate = parseStoredDate(formData.startDate);
        const timeParts = formData.startTime.split(':').map(Number);
        const [hours, minutes, seconds = 0] = timeParts;
        if (
            !selectedDate
            || toStorageDate(selectedDate) !== formData.startDate
            || !/^\d{2}:\d{2}(?::\d{2})?$/.test(formData.startTime)
            || hours > 23
            || minutes > 59
            || seconds > 59
        ) {
            showError('Please enter a valid start date and time');
            return;
        }

        const startTimestamp = selectedDate.setHours(hours, minutes, seconds, 0);
        const localStart = new Date(startTimestamp);
        if (localStart.getHours() !== hours || localStart.getMinutes() !== minutes) {
            showError('This start time does not exist on the selected date');
            return;
        }
        const endTimestamp = startTimestamp + durationResult.durationMs;

        setIsSaving(true);
        try {
            if (entry) {
                const updated = await updateManualEntry(entry.id, {
                    start: startTimestamp,
                    end: endTimestamp,
                    note: formData.note.trim() || null,
                });
                if (!updated) {
                    showError('Time entry could not be found to update.');
                    return;
                }
                showSuccess('Time entry updated successfully');
                onClose();
                return;
            }

            await createManualEntry({
                taskId: task.id,
                start: startTimestamp,
                end: endTimestamp,
                note: formData.note.trim() || undefined,
            });
        } catch (error) {
            showError(error instanceof Error ? error.message : 'Could not save the time entry');
            return;
        } finally {
            setIsSaving(false);
        }

        maybeMarkTaskBillable(durationResult.durationMs);
        showSuccess('Time entry added successfully');
        onClose();
    };

    const modalFooter = (
        <div className="flex flex-row flex-wrap justify-end gap-2">
            <Button
                variant="secondary"
                size="sm"
                onClick={onClose}
                disabled={isSaving}
            >
                Cancel
            </Button>
            <Button
                size="sm"
                onClick={handleSubmit}
                disabled={isSaving}
            >
                {isSaving ? 'Saving…' : (entry ? 'Save Changes' : 'Add Entry')}
            </Button>
        </div>
    );

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title={entry ? 'Edit Time Entry' : 'Add Time Entry'}
            size="md"
            footer={modalFooter}
        >
            <div className="space-y-3">
                <div className="space-y-2">
                    <Label htmlFor="add-time-spent">Time spent</Label>
                    <Input
                        id="add-time-spent"
                        type="text"
                        value={formData.timeSpent}
                        onChange={(e) => updateFormForTimeSpent(e.target.value)}
                        className="bg-background text-foreground"
                        ref={timeSpentInputRef}
                    />
                    <p className="text-xs text-muted-foreground">Format: {allowSeconds ? '2w 4d 6h 45m 30s' : '2w 4d 6h 45m'}</p>
                </div>
                <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                        <Label htmlFor="add-start-date">Date started</Label>
                        <NativeDateInput
                            id="add-start-date"
                            value={formData.startDate}
                            onChange={handleStartDateChange}
                            className="bg-background text-foreground dark:[color-scheme:dark]"
                        />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="add-start-time">Start time</Label>
                        <TimePicker
                            id="add-start-time"
                            value={formData.startTime}
                            onChange={handleStartTimeChange}
                            className="bg-background"
                            showSeconds={allowSeconds}
                        />
                    </div>
                </div>
                <div className="space-y-2">
                    <Label htmlFor="add-note">Note (optional)</Label>
                    <Textarea
                        id="add-note"
                        value={formData.note}
                        onChange={(e) => setFormData(prev => ({ ...prev, note: e.target.value }))}
                        placeholder="What was done during this time..."
                        rows={2}
                    />
                </div>
            </div>
        </Modal>
    );
};

export default AddTimeEntryModal;
