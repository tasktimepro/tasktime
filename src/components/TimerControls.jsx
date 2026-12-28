import React, { useCallback, useRef } from 'react';
import { PlayIcon, PauseIcon, StopIcon } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { useToast } from '../hooks/useToast.ts';
import { useTimers } from '../hooks/useTimers.ts';
import { useTasks } from '../hooks/useTasks.ts';

/**
 * TimerControls component - Handles task timer functionality using Yjs hooks directly
 * 
 * @param {Object} props - Component props
 * @param {Object} props.task - Task object for this timer
 * @param {string} props.size - Size variant ('sm' or normal)
 * @param {Function} props.onComplete - Function called when timer is completely stopped
 * @param {Function} props.onStart - Function called when timer is started or resumed
 */
function TimerControls({
    task,
    size = 'normal',
    onComplete = null,
    onStart = null,
    timer = null,
}) {
    const { showError } = useToast();
    const pausePointerDownAtRef = useRef(null);
    const actionInFlightRef = useRef(false);
    
    // Use Yjs hooks directly
    const {
        getTimerForTask,
        startTimer: timerStart,
        pauseTimer: timerPause,
        resumeTimer: timerResume,
        stopTimer,
    } = useTimers();
    
    const { updateTask } = useTasks();
    
    const projectId = task.projectId;
    const timerKey = projectId || task.id;
    const projectTimer = timer || getTimerForTask(task.id, projectId);
    const isTimerActive = !!projectTimer && projectTimer.taskId === task.id;
    const isTimerPaused = isTimerActive && projectTimer.isPaused;

    /**
     * Start timer for current task
     */
    const handleStart = useCallback(async () => {
        if (actionInFlightRef.current) return;

        // If this task's timer is paused, resume it
        if (isTimerPaused) {
            timerResume(timerKey);
            if (onStart) {
                onStart();
            }
            return;
        }
        
        actionInFlightRef.current = true;
        try {
            // If another timer in this project is running, stop it first and create its entry
            if (projectTimer && projectTimer.taskId !== task.id) {
                try {
                    if (!await stopTimer(timerKey)) {
                        showError('Could not stop the existing timer.');
                        return;
                    }
                } catch (error) {
                    showError(error instanceof Error ? error.message : 'Could not stop the existing timer.');
                    return;
                }
            }

            // Start new timer
            timerStart(task.id);
            if (onStart) {
                onStart();
            }
        } finally {
            actionInFlightRef.current = false;
        }
    }, [isTimerPaused, projectTimer, task.id, timerKey, timerResume, stopTimer, showError, timerStart, onStart]);

    /**
     * Pause the timer
     */
    const handlePause = useCallback(() => {
        if (!isTimerActive || actionInFlightRef.current) return;

        const capturedPointer = pausePointerDownAtRef.current;
        pausePointerDownAtRef.current = null;
        const now = Date.now();
        const pauseTimestamp = capturedPointer
            && typeof capturedPointer.capturedAt === 'number'
            && (now - capturedPointer.capturedAt) <= 2_000
            ? capturedPointer.pauseAt
            : undefined;
        timerPause(timerKey, pauseTimestamp);
        
        // Update task's lastActive
        updateTask(task.id, { lastActive: now });
    }, [isTimerActive, timerPause, updateTask, task.id, timerKey]);

    /**
     * Resume a paused timer
     */
    const handleResume = useCallback(() => {
        if (!isTimerPaused || actionInFlightRef.current) return;
        try {
            timerResume(timerKey);
        } catch (error) {
            showError(error instanceof Error ? error.message : 'Could not resume the timer.');
            return;
        }
        if (onStart) {
            onStart();
        }
    }, [isTimerPaused, timerResume, timerKey, onStart, showError]);

    /**
     * Stop timer and create time entry
     */
    const handleStop = useCallback(async () => {
        if (!isTimerActive || !projectTimer || actionInFlightRef.current) return;

        actionInFlightRef.current = true;
        const now = Date.now();
        try {
            if (!await stopTimer(timerKey)) return;
        } catch (error) {
            showError(error instanceof Error ? error.message : 'Could not stop the timer.');
            return;
        } finally {
            actionInFlightRef.current = false;
        }
        
        // Update task's lastActive
        updateTask(task.id, { lastActive: now });
        
        // Call completion callback
        if (onComplete) {
            onComplete();
        }
    }, [isTimerActive, projectTimer, task.id,
        stopTimer, updateTask, onComplete, showError, timerKey]);

    // Determine icon size based on size prop
    const iconSize = size === 'sm' ? 'h-5 w-5' : 'h-5 w-5';

    return (
        <div className="flex shrink-0 items-center gap-2">
            {!isTimerActive ? (
                // Start button - shown when no timer active for this task
                <Button
                    variant="ghost"
                    size="icon"
                    onClick={handleStart}
                    className="status-success-action h-8 w-8 shrink-0 status-success-text-strong"
                    title="Start Timer"
                >
                    <PlayIcon className={iconSize} />
                </Button>
            ) : isTimerPaused ? (
                // For paused state, show resume and stop buttons (icons only)
                <div className="flex shrink-0 gap-2">
                    <Button
                        variant="ghost"
                        size="icon"
                        onClick={handleResume}
                        className="status-success-action h-8 w-8 shrink-0 status-success-text-strong"
                        title="Resume Timer"
                    >
                        <PlayIcon className={iconSize} />
                    </Button>
                    <Button
                        variant="ghost"
                        size="icon"
                        onClick={handleStop}
                        className="status-danger-action h-8 w-8 shrink-0 status-danger-text-strong"
                        title="Save & Stop Timer"
                    >
                        <StopIcon className={iconSize} />
                    </Button>
                </div>
            ) : (
                // For active (running) state, show pause and stop buttons
                <div className="flex shrink-0 gap-2">
                    <Button
                        variant="ghost"
                        size="icon"
                        onClick={handlePause}
                        onPointerDown={() => {
                            const capturedAt = Date.now();
                            const displayedPauseTime = projectTimer
                                && typeof projectTimer.startTime === 'number'
                                && typeof projectTimer.elapsedTime === 'number'
                                ? projectTimer.startTime + projectTimer.elapsedTime
                                : capturedAt;

                            pausePointerDownAtRef.current = {
                                pauseAt: displayedPauseTime,
                                capturedAt,
                            };
                        }}
                        onPointerCancel={() => {
                            pausePointerDownAtRef.current = null;
                        }}
                        onPointerLeave={() => {
                            pausePointerDownAtRef.current = null;
                        }}
                        className="status-warning-action h-8 w-8 shrink-0 status-warning-text-strong"
                        title="Pause Timer"
                    >
                        <PauseIcon className={iconSize} />
                    </Button>
                    <Button
                        variant="ghost"
                        size="icon"
                        onClick={handleStop}
                        className="status-danger-action h-8 w-8 shrink-0 status-danger-text-strong"
                        title="Save & Stop Timer"
                    >
                        <StopIcon className={iconSize} />
                    </Button>
                </div>
            )}
        </div>
    );
}

export default React.memo(TimerControls);
