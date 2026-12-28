import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import TaskViewModal from './TaskViewModal'
import { toDisplayDate } from '@/utils/dateUtils'

const hookMocks = vi.hoisted(() => ({

    projects: [],
    clients: [],
    tasks: [],
    useTasks: vi.fn(),
    timeEntries: [],
    recurringStatus: null,
    isCompleted: false,
    showSuccess: vi.fn(),
    updateTask: vi.fn(),
    unarchiveTask: vi.fn(),
    toggleRecurringCompletion: vi.fn(),
    skipRecurringOccurrence: vi.fn(),
    createEntry: vi.fn(),
    getTimerForTask: vi.fn(() => null),
    clearTimer: vi.fn(),
    isTaskTimerActive: vi.fn(() => false),
    deleteAttachment: vi.fn(),
}))

vi.mock('@/utils/dateUtils', async () => {

    const actual = await vi.importActual('@/utils/dateUtils')
    return {
        ...actual,
        getTodayString: () => '2026-02-19',
    }
})

vi.mock('@/hooks/useDayRollover', () => ({
    useTodayString: () => '2026-02-19',
}))

vi.mock('../Modal', () => ({

    default: ({ isOpen, title, footer, children }) => {
        if (!isOpen) return null
        return (
            <div>
                <h2>{title}</h2>
                <div>{children}</div>
                <div>{footer}</div>
            </div>
        )
    }
}))

vi.mock('../TimerControls', () => ({

    default: () => <div>Timer controls</div>
}))

vi.mock('../task/TaskActionsMenu', () => ({

    default: () => <div>Task actions</div>
}))

vi.mock('./AddTimeEntryModal', () => ({

    default: () => null
}))

vi.mock('@/hooks/useToast', () => ({

    useToast: () => ({
        showSuccess: hookMocks.showSuccess,
    })
}))

vi.mock('@/hooks/useProjects', () => ({

    useProjects: () => ({
        projects: hookMocks.projects,
    })
}))

vi.mock('@/hooks/useClients', () => ({

    useClients: () => ({
        clients: hookMocks.clients,
    })
}))

vi.mock('@/hooks/useTasks', () => ({

    useTasks: (options) => {
        hookMocks.useTasks(options)

        return {
            tasks: hookMocks.tasks,
            updateTask: hookMocks.updateTask,
            unarchiveTask: hookMocks.unarchiveTask,
            toggleRecurringCompletion: hookMocks.toggleRecurringCompletion,
            skipRecurringOccurrence: hookMocks.skipRecurringOccurrence,
            isCompletedOnDate: () => hookMocks.isCompleted,
            getRecurringStatus: () => hookMocks.recurringStatus,
        }
    }
}))

vi.mock('@/hooks/useTimeEntries', () => ({

    useTimeEntries: () => ({
        entries: hookMocks.timeEntries,
        createEntry: hookMocks.createEntry,
    })
}))

vi.mock('@/hooks/useTimers', () => ({

    useTimers: () => ({
        getTimerForTask: hookMocks.getTimerForTask,
        clearTimer: hookMocks.clearTimer,
        isTaskTimerActive: hookMocks.isTaskTimerActive,
    })
}))

vi.mock('@/hooks/usePlannerAttachments', () => ({

    usePlannerAttachments: () => ({
        deleteAttachment: hookMocks.deleteAttachment,
    })
}))

describe('TaskViewModal recurring actions', () => {

    const recurringTask = {
        id: 'task-1',
        title: 'Recurring task',
        recurring: { type: 'weekly', weeklyDays: [1, 3, 5] },
        archived: false,
        completed: false,
        projectId: null,
        promptTimeEntry: false,
    }

    const renderModal = (props = {}) => {
        render(
            <TaskViewModal
                isOpen={true}
                onClose={vi.fn()}
                task={recurringTask}
                dateStr={null}
                attachment={null}
                onEdit={vi.fn()}
                onDelete={vi.fn()}
                onArchive={vi.fn()}
                onNavigateToProject={vi.fn()}
                onOpenTimeEntries={vi.fn()}
                onOpenPlannerOptions={vi.fn()}
                {...props}
            />
        )
    }

    beforeEach(() => {
        vi.clearAllMocks()
        hookMocks.useTasks.mockReset()
        hookMocks.clients = []
        hookMocks.projects = []
        hookMocks.tasks = [recurringTask]
        hookMocks.timeEntries = []
        hookMocks.isCompleted = false
        hookMocks.recurringStatus = {
            isDueToday: false,
            isOverdue: false,
            lastDueDateStr: null,
            nextDueDateStr: '2026-02-21',
            effectiveDateStr: null,
            isSkipped: false,
        }
    })

    it('hides skip button for future viewed dates and shows date-specific done label', () => {
        renderModal({ dateStr: '2026-02-21' })

        const expectedDateLabel = toDisplayDate('2026-02-21', { month: 'short', day: 'numeric' })
        expect(screen.getByRole('button', { name: `Done for ${expectedDateLabel}` })).toBeInTheDocument()
        expect(screen.queryByTitle('Skip until next recurring')).not.toBeInTheDocument()
    })

    it('requests archived tasks so archived subtasks remain available in the modal', () => {
        renderModal()

        expect(hookMocks.useTasks).toHaveBeenCalledWith({ includeArchived: true })
    })

    it('keeps the title clean and marks disabled recurrence under Schedule', () => {
        const disabledTask = {
            ...recurringTask,
            recurring: { ...recurringTask.recurring, paused: true },
        }
        hookMocks.tasks = [disabledTask]

        renderModal({ task: disabledTask })

        const title = screen.getByRole('heading', { name: 'Recurring task' })
        const schedule = screen.getByText('Schedule').parentElement
        const disabledBadge = screen.getByLabelText('Recurring task disabled')
        const repeatRow = screen.getByText('Repeats: Every Mo, We, Fr').parentElement

        expect(title).toHaveTextContent(/^Recurring task$/)
        expect(title.querySelector('[aria-label="Recurring task disabled"]')).not.toBeInTheDocument()
        expect(schedule).toContainElement(disabledBadge)
        expect(schedule).toHaveTextContent('Repeats: Every Mo, We, Fr')
        expect(repeatRow).toContainElement(disabledBadge)
        expect(repeatRow).toHaveClass('flex', 'flex-wrap', 'items-center')
        expect(disabledBadge).toHaveTextContent('Disabled')
        expect(disabledBadge).toHaveClass('w-fit')
        expect(disabledBadge.querySelector('svg')).toHaveClass('lucide-calendar-off')
    })

    it('hides skip button for already skipped occurrence and keeps date-specific done label', () => {
        hookMocks.recurringStatus = {
            isDueToday: false,
            isOverdue: false,
            lastDueDateStr: '2026-02-17',
            nextDueDateStr: '2026-02-21',
            effectiveDateStr: null,
            isSkipped: true,
        }

        renderModal({ dateStr: '2026-02-17' })

        const expectedDateLabel = toDisplayDate('2026-02-17', { month: 'short', day: 'numeric' })
        expect(screen.getByRole('button', { name: `Done for ${expectedDateLabel}` })).toBeInTheDocument()
        expect(screen.queryByTitle('Skip until next recurring')).not.toBeInTheDocument()
    })

    it('shows today labels and skip button when recurring task is due today', () => {
        hookMocks.recurringStatus = {
            isDueToday: true,
            isOverdue: false,
            lastDueDateStr: '2026-02-19',
            nextDueDateStr: null,
            effectiveDateStr: '2026-02-19',
            isSkipped: false,
        }

        renderModal()

        expect(screen.getByRole('button', { name: 'Done for today' })).toBeInTheDocument()
        expect(screen.getByTitle('Skip until next recurring')).toBeInTheDocument()
    })

    it('shows overdue date label and skip button when recurring task is overdue', () => {
        hookMocks.recurringStatus = {
            isDueToday: false,
            isOverdue: true,
            lastDueDateStr: '2026-02-17',
            nextDueDateStr: '2026-02-21',
            effectiveDateStr: '2026-02-17',
            isSkipped: false,
        }

        renderModal()

        const expectedDateLabel = toDisplayDate('2026-02-17', { month: 'short', day: 'numeric' })
        expect(screen.getByRole('button', { name: `Done for ${expectedDateLabel}` })).toBeInTheDocument()
        expect(screen.getByTitle('Skip until next recurring')).toBeInTheDocument()
    })

    it('keeps footer actions and linked details in flexible wrap layouts', () => {
        hookMocks.projects = [{ id: 'project-1', title: 'Client Work' }]
        hookMocks.tasks = [
            {
                ...recurringTask,
                projectId: 'project-1',
            },
        ]

        renderModal({ task: hookMocks.tasks[0] })

        const projectSection = screen.getByText('Project').parentElement?.parentElement
        const footer = screen.getByText('Timer controls').parentElement

        expect(projectSection?.className).toContain('grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))]')
        expect(projectSection?.className).not.toContain('sm:grid-cols-2')
        expect(footer?.className).toContain('flex-wrap')
        expect(footer?.className).not.toContain('flex-col')
    })
})

describe('TaskViewModal billable toggle', () => {
    const task = {
        id: 'task-billable-1',
        title: 'Billable task',
        recurring: null,
        archived: false,
        completed: false,
        projectId: 'project-1',
        billable: false,
    }

    const renderModal = (props = {}) => {
        render(
            <TaskViewModal
                isOpen={true}
                onClose={vi.fn()}
                task={task}
                dateStr={null}
                attachment={null}
                onEdit={vi.fn()}
                onDelete={vi.fn()}
                onArchive={vi.fn()}
                onNavigateToProject={vi.fn()}
                onOpenTimeEntries={vi.fn()}
                onOpenPlannerOptions={vi.fn()}
                {...props}
            />
        )
    }

    beforeEach(() => {
        vi.clearAllMocks()
        hookMocks.clients = [{ id: 'client', title: 'Client' }]
        hookMocks.tasks = [task]
        hookMocks.projects = [{ id: 'project-1', title: 'Client Work', isPersonal: false, preferredClientId: 'client' }]
        hookMocks.timeEntries = []
    })

    it('shows the billable toggle for non-personal project tasks', () => {
        renderModal()

        expect(screen.getByRole('button', { name: 'Mark as billable' })).toBeInTheDocument()
        expect(screen.queryByText('Billing')).not.toBeInTheDocument()
    })

    it('hides the billable toggle for personal project tasks', () => {
        hookMocks.projects = [{ id: 'project-1', title: 'Personal Work', isPersonal: true }]

        renderModal()

        expect(screen.queryByRole('button', { name: 'Mark as billable' })).not.toBeInTheDocument()
    })

    it('hides billable controls when the project has no client', () => {
        hookMocks.projects = [{ id: 'project-1', title: 'Internal', hourlyRate: 100 }];
        renderModal();
        expect(screen.queryByRole('button', { name: 'Mark as billable' })).not.toBeInTheDocument();
    });

    it('updates billable state from the modal using the existing task update behavior', () => {
        const dateNowSpy = vi.spyOn(Date, 'now').mockReturnValue(123)

        renderModal()

        fireEvent.click(screen.getByRole('button', { name: 'Mark as billable' }))

        expect(hookMocks.updateTask).toHaveBeenCalledWith('task-billable-1', {
            billable: true,
            billableSetByUser: true,
            lastActive: 123,
        })
        expect(hookMocks.showSuccess).toHaveBeenCalledWith('Task marked as billable')

        dateNowSpy.mockRestore()
    })
})

describe('TaskViewModal archived footer actions', () => {
    const archivedTask = {
        id: 'task-archived-1',
        title: 'Archived task',
        recurring: null,
        archived: true,
        completed: true,
        projectId: null,
    }

    beforeEach(() => {
        vi.clearAllMocks()
        hookMocks.clients = []
        hookMocks.tasks = [archivedTask]
        hookMocks.timeEntries = []
    })

    it('shows delete on the left side of the archived footer and keeps unarchive available', () => {
        const onClose = vi.fn()
        const onDelete = vi.fn()

        render(
            <TaskViewModal
                isOpen={true}
                onClose={onClose}
                task={archivedTask}
                dateStr={null}
                attachment={null}
                onEdit={vi.fn()}
                onDelete={onDelete}
                onArchive={vi.fn()}
                onNavigateToProject={vi.fn()}
                onOpenTimeEntries={vi.fn()}
                onOpenPlannerOptions={vi.fn()}
            />
        )

        expect(screen.getByRole('button', { name: 'Unarchive' })).toBeInTheDocument()
        expect(screen.getByTestId('archived-task-modal-footer').className).toContain('justify-between')

        fireEvent.click(screen.getByRole('button', { name: 'Delete task' }))

        expect(onClose).toHaveBeenCalledTimes(1)
        expect(onDelete).toHaveBeenCalledWith(archivedTask)
    })
})

describe('TaskViewModal time display', () => {
    const task = {
        id: 'task-time-1',
        title: 'Timed task',
        recurring: null,
        archived: false,
        completed: false,
        projectId: null,
    }

    beforeEach(() => {
        vi.clearAllMocks()
        hookMocks.clients = []
        hookMocks.projects = []
        hookMocks.tasks = [task]
        hookMocks.timeEntries = [
            {
                id: 'entry-1',
                taskId: 'task-time-1',
                start: 0,
                end: 65000,
            },
        ]
    })

    it('shows seconds in the task time summary', () => {
        render(
            <TaskViewModal
                isOpen={true}
                onClose={vi.fn()}
                task={task}
                dateStr={null}
                attachment={null}
                onEdit={vi.fn()}
                onDelete={vi.fn()}
                onArchive={vi.fn()}
                onNavigateToProject={vi.fn()}
                onOpenTimeEntries={vi.fn()}
                onOpenPlannerOptions={vi.fn()}
            />
        )

        expect(screen.getByText('1m 5s')).toBeInTheDocument()
    })

    it('shows estimate progress when a task has estimated hours', () => {
        hookMocks.projects = [{ id: 'project-1', title: 'Client Work', preferredClientId: 'client-1', flatRate: false, hourlyRate: 100 }]
        hookMocks.clients = [{ id: 'client-1', title: 'Acme', defaultCurrency: 'USD' }]
        hookMocks.tasks = [{ ...task, projectId: 'project-1', estimatedHours: 2 }]

        render(
            <TaskViewModal
                isOpen={true}
                onClose={vi.fn()}
                task={hookMocks.tasks[0]}
                dateStr={null}
                attachment={null}
                onEdit={vi.fn()}
                onDelete={vi.fn()}
                onArchive={vi.fn()}
                onNavigateToProject={vi.fn()}
                onOpenTimeEntries={vi.fn()}
                onOpenPlannerOptions={vi.fn()}
            />
        )

        expect(screen.getByText('Estimate progress')).toBeInTheDocument()
        expect(screen.getByText((_, node) => node?.textContent === '0.02 of 2 hours tracked')).toBeInTheDocument()
        expect(screen.getByText('Estimated value:')).toBeInTheDocument()
        expect(screen.getByText('$200.00')).toBeInTheDocument()
    })

    it('shows quote amount details for flat-rate task estimates', () => {
        hookMocks.projects = [{ id: 'project-1', title: 'Quoted Work', preferredClientId: 'client-1', flatRate: true, hourlyRate: null }]
        hookMocks.clients = [{ id: 'client-1', title: 'Acme', defaultCurrency: 'CHF' }]
        hookMocks.tasks = [{ ...task, projectId: 'project-1', estimatedFlatAmount: 900 }]

        render(
            <TaskViewModal
                isOpen={true}
                onClose={vi.fn()}
                task={hookMocks.tasks[0]}
                dateStr={null}
                attachment={null}
                onEdit={vi.fn()}
                onDelete={vi.fn()}
                onArchive={vi.fn()}
                onNavigateToProject={vi.fn()}
                onOpenTimeEntries={vi.fn()}
                onOpenPlannerOptions={vi.fn()}
            />
        )

        expect(screen.getByText('Estimate progress')).toBeInTheDocument()
        expect(screen.getByText('Quote amount:')).toBeInTheDocument()
        expect(screen.getByText('CHF900.00')).toBeInTheDocument()
    })
})
