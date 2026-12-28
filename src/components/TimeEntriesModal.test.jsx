import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import TimeEntriesModal from './TimeEntriesModal'

const createMatchMedia = (matchesByQuery = {}) => vi.fn().mockImplementation((query) => ({
    matches: Boolean(matchesByQuery[query]),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    onchange: null,
    dispatchEvent: vi.fn()
}))

const toastMocks = vi.hoisted(() => ({

    showSuccess: vi.fn(),
    showError: vi.fn()
}))

const timeEntriesHookMocks = vi.hoisted(() => ({

    createManualEntry: vi.fn(() => ({ id: 'generated-id' })),
    updateManualEntry: vi.fn((id, updates) => ({ id, ...updates })),
    deleteManualEntry: vi.fn(() => true)
}))

let mockTimeEntries = []

vi.mock('../hooks/useToast.ts', () => ({

    useToast: () => ({
        showSuccess: toastMocks.showSuccess,
        showError: toastMocks.showError
    })
}))

vi.mock('../hooks/useTimeEntries.ts', () => ({

    useTimeEntries: () => ({
        entries: mockTimeEntries,
        createManualEntry: timeEntriesHookMocks.createManualEntry,
        updateManualEntry: timeEntriesHookMocks.updateManualEntry,
        deleteManualEntry: timeEntriesHookMocks.deleteManualEntry
    })
}))

vi.mock('../hooks/useTasks.ts', () => ({

    useTasks: () => ({
        tasks: [{ id: 'task-1', title: 'Task One', projectId: 'project-1' }],
        activeTasks: [{ id: 'task-1', title: 'Task One', projectId: 'project-1' }],
        updateTask: vi.fn()
    })
}))

vi.mock('../hooks/useProjects.ts', () => ({

    useProjects: () => ({
        projects: [{ id: 'project-1', title: 'Project One', hourlyRate: 50 }],
        isLoading: false
    })
}))

vi.mock('../utils/idUtils.ts', () => ({

    generateId: () => 'generated-id'
}))

describe('TimeEntriesModal', () => {

    const baseTask = {
        id: 'task-1',
        title: 'Task One',
        projectId: 'project-1'
    }

    const baseProps = {
        isOpen: true,
        onClose: vi.fn(),
        task: baseTask,
        allTasks: [baseTask]
    }

    beforeEach(() => {

        toastMocks.showSuccess.mockClear()
        toastMocks.showError.mockClear()
        timeEntriesHookMocks.createManualEntry.mockClear()
        timeEntriesHookMocks.updateManualEntry.mockClear()
        timeEntriesHookMocks.deleteManualEntry.mockClear()
        mockTimeEntries = []
        window.matchMedia = createMatchMedia()
    })

    afterEach(() => {

        vi.restoreAllMocks()
    })

    it('adds a manual time entry', async () => {

        const user = userEvent.setup()

        render(
            <TimeEntriesModal
                {...baseProps}
            />
        )

        await user.click(screen.getByRole('button', { name: 'Add Entry' }))

        await user.clear(screen.getByLabelText('Date started'))
        await user.type(screen.getByLabelText('Date started'), '2026-01-19')
        await user.clear(screen.getByLabelText('Time spent'))
        await user.type(screen.getByLabelText('Time spent'), '1h')
        await user.type(screen.getByLabelText('Note (optional)'), 'Manual entry')

        const addButtons = screen.getAllByRole('button', { name: 'Add Entry' })
        await user.click(addButtons[addButtons.length - 1])

        expect(timeEntriesHookMocks.createManualEntry).toHaveBeenCalledTimes(1)

        const entryData = timeEntriesHookMocks.createManualEntry.mock.calls[0][0]
        expect(entryData).toMatchObject({
            taskId: 'task-1',
            note: 'Manual entry'
        })
        expect(entryData.start).toBeTypeOf('number')
        expect(entryData.end).toBeTypeOf('number')
        expect(toastMocks.showSuccess).toHaveBeenCalledWith('Time entry added successfully')
    })

    it('closes the start time picker when Tab reaches the entry note', async () => {

        const user = userEvent.setup()
        render(<TimeEntriesModal {...baseProps} />)

        await user.click(screen.getByRole('button', { name: 'Add Entry' }))
        await user.click(screen.getByLabelText('Start time'))
        const [hours, minutes] = screen.getAllByRole('spinbutton')

        await user.tab()
        expect(hours).toHaveFocus()
        await user.tab()
        expect(minutes).toHaveFocus()
        await user.tab()

        expect(screen.getByLabelText('Note (optional)')).toHaveFocus()
        expect(minutes).not.toBeInTheDocument()
    })

    it('preserves a manually edited start date when time spent changes', async () => {

        const user = userEvent.setup()

        render(
            <TimeEntriesModal
                {...baseProps}
            />
        )

        await user.click(screen.getByRole('button', { name: 'Add Entry' }))

        const startDateInput = screen.getByLabelText('Date started')
        const timeSpentInput = screen.getByLabelText('Time spent')

        await user.clear(startDateInput)
        await user.type(startDateInput, '2026-01-19')
        await user.clear(timeSpentInput)
        await user.type(timeSpentInput, '1h')

        expect(startDateInput).toHaveValue('2026-01-19')
    })

    it('rejects manual entries with invalid ranges', async () => {

        const user = userEvent.setup()

        render(
            <TimeEntriesModal
                {...baseProps}
            />
        )

        await user.click(screen.getByRole('button', { name: 'Add Entry' }))

        await user.clear(screen.getByLabelText('Date started'))
        await user.type(screen.getByLabelText('Date started'), '2026-01-19')
        await user.clear(screen.getByLabelText('Time spent'))
        await user.type(screen.getByLabelText('Time spent'), '0m')

        const addButtons = screen.getAllByRole('button', { name: 'Add Entry' })
        await user.click(addButtons[addButtons.length - 1])

        expect(timeEntriesHookMocks.createManualEntry).not.toHaveBeenCalled()
        expect(toastMocks.showError).toHaveBeenCalledWith('Time spent must be greater than 0')
    })

    it('shows validation error when required fields are missing', async () => {

        const user = userEvent.setup()

        render(
            <TimeEntriesModal
                {...baseProps}
            />
        )

        await user.click(screen.getByRole('button', { name: 'Add Entry' }))

        await user.clear(screen.getByLabelText('Date started'))

        const addButtons = screen.getAllByRole('button', { name: 'Add Entry' })
        await user.click(addButtons[addButtons.length - 1])

        expect(timeEntriesHookMocks.createManualEntry).not.toHaveBeenCalled()
        expect(toastMocks.showError).toHaveBeenCalledWith('Please fill in date started and start time')
    })

    it('edits an existing time entry', async () => {

        const user = userEvent.setup()
        const entry = {
            id: 'entry-1',
            taskId: 'task-1',
            start: new Date('2026-01-19T10:00:00').getTime(),
            end: new Date('2026-01-19T11:00:00').getTime(),
            note: 'Original'
        }

        // Set up mock entries for this test
        mockTimeEntries = [entry]

        render(
            <TimeEntriesModal
                {...baseProps}
            />
        )

        await user.click(screen.getByTitle('Edit entry'))

        await user.clear(screen.getByLabelText('Time spent'))
        await user.type(screen.getByLabelText('Time spent'), '2h')

        await user.click(screen.getByRole('button', { name: 'Save Changes' }))

        expect(timeEntriesHookMocks.updateManualEntry).toHaveBeenCalledTimes(1)

        const [entryId, updates] = timeEntriesHookMocks.updateManualEntry.mock.calls[0]
        expect(entryId).toBe('entry-1')
        expect(updates.end).toBeGreaterThan(entry.end)
        expect(toastMocks.showSuccess).toHaveBeenCalledWith('Time entry updated successfully')
    })

    it('supports seconds when editing an existing time entry', async () => {

        const user = userEvent.setup()
        const entry = {
            id: 'entry-seconds',
            taskId: 'task-1',
            start: new Date('2026-01-19T10:00:15').getTime(),
            end: new Date('2026-01-19T11:00:45').getTime(),
            note: 'With seconds'
        }

        mockTimeEntries = [entry]

        render(
            <TimeEntriesModal
                {...baseProps}
            />
        )

        await user.click(screen.getByTitle('Edit entry'))

        await user.clear(screen.getByLabelText('Time spent'))
        await user.type(screen.getByLabelText('Time spent'), '1h 30m 45s')

        await user.click(screen.getByRole('button', { name: 'Save Changes' }))

        expect(timeEntriesHookMocks.updateManualEntry).toHaveBeenCalledTimes(1)
        const [entryId, updates] = timeEntriesHookMocks.updateManualEntry.mock.calls[0]
        expect(entryId).toBe('entry-seconds')
        expect(updates.end - updates.start).toBe((1 * 60 * 60 + 30 * 60 + 45) * 1000)
        expect(toastMocks.showSuccess).toHaveBeenCalledWith('Time entry updated successfully')
    })

    it('shows billable minimum alongside actual worked time when present', () => {

        mockTimeEntries = [
            {
                id: 'entry-rounded',
                taskId: 'task-1',
                start: new Date('2026-01-19T10:00:00').getTime(),
                end: new Date('2026-01-19T10:05:00').getTime(),
                billedDurationMs: 15 * 60 * 1000,
                billingIncrementMinutes: 15,
            }
        ]

        render(
            <TimeEntriesModal
                {...baseProps}
            />
        )

        expect(screen.getAllByText('5m').length).toBeGreaterThan(0)
        expect(screen.getByText('Billed:')).toBeInTheDocument()
        expect(screen.getByText('15m')).toHaveClass('font-bold')
        expect(screen.queryByText(/via project minimum/i)).not.toBeInTheDocument()
    })

    it('uses a higher-contrast badge for billed entries', async () => {

        const user = userEvent.setup()

        mockTimeEntries = [
            {
                id: 'entry-billed',
                taskId: 'task-1',
                start: new Date('2026-01-19T10:00:00').getTime(),
                end: new Date('2026-01-19T10:15:00').getTime(),
            }
        ]

        render(
            <TimeEntriesModal
                {...baseProps}
                task={{
                    ...baseTask,
                    lastBilledAt: new Date('2026-01-19T12:00:00').getTime(),
                }}
            />
        )

        await user.click(screen.getByRole('button', { name: 'Billed Time Entries (1)' }))

        expect(screen.getByText('Billed')).toHaveClass('bg-background', 'text-foreground')
    })

    it('does not allow seconds when adding a new manual time entry', async () => {

        const user = userEvent.setup()

        render(
            <TimeEntriesModal
                {...baseProps}
            />
        )

        await user.click(screen.getByRole('button', { name: 'Add Entry' }))

        await user.clear(screen.getByLabelText('Date started'))
        await user.type(screen.getByLabelText('Date started'), '2026-01-19')
        await user.clear(screen.getByLabelText('Time spent'))
        await user.type(screen.getByLabelText('Time spent'), '30s')

        const addButtons = screen.getAllByRole('button', { name: 'Add Entry' })
        await user.click(addButtons[addButtons.length - 1])

        expect(timeEntriesHookMocks.createManualEntry).not.toHaveBeenCalled()
        expect(toastMocks.showError).toHaveBeenCalledWith('Use format like 2w 4d 6h 45m')
    })

    it('deletes an existing time entry', async () => {

        const user = userEvent.setup()
        const entry = {
            id: 'entry-1',
            taskId: 'task-1',
            start: new Date('2026-01-19T10:00:00').getTime(),
            end: new Date('2026-01-19T11:00:00').getTime()
        }

        // Set up mock entries for this test
        mockTimeEntries = [entry]

        render(
            <TimeEntriesModal
                {...baseProps}
            />
        )

        await user.click(screen.getByTitle('Delete entry'))

        await user.click(screen.getByRole('button', { name: 'Delete' }))
        expect(timeEntriesHookMocks.deleteManualEntry).toHaveBeenCalledTimes(1)
        expect(timeEntriesHookMocks.deleteManualEntry).toHaveBeenCalledWith('entry-1')
        expect(toastMocks.showSuccess).toHaveBeenCalledWith('Time entry deleted successfully')
    })

    it('uses separate summary and time-action rows for mobile-friendly entry layout', () => {

        window.matchMedia = createMatchMedia({
            '(max-width: 767px)': true,
        })

        const entry = {
            id: 'entry-layout',
            taskId: 'task-1',
            start: new Date('2026-01-19T10:00:00').getTime(),
            end: new Date('2026-01-19T10:15:00').getTime()
        }

        mockTimeEntries = [entry]

        render(
            <TimeEntriesModal
                {...baseProps}
            />
        )

        const summary = screen.getByTestId('time-entry-summary-entry-layout')
        const row = screen.getByTestId('time-entry-row-entry-layout')
        const range = screen.getByTestId('time-entry-range-entry-layout')
        const actions = screen.getByTestId('time-entry-actions-entry-layout')

        expect(summary.textContent?.trim().length).toBeGreaterThan(0)
        expect(summary.textContent).toContain('15m')
        expect(row.className.includes('items-center')).toBe(true)
        expect(range.textContent).toContain('10:00:00')
        expect(range.textContent).toContain('10:15:00')
        expect(actions.className.includes('flex-col')).toBe(false)
        expect(actions.className.includes('items-center')).toBe(true)
    })

    it('preserves the original inline desktop row layout behind the responsive breakpoint', () => {

        const entry = {
            id: 'entry-desktop-layout',
            taskId: 'task-1',
            start: new Date('2026-01-19T10:00:00').getTime(),
            end: new Date('2026-01-19T10:15:00').getTime()
        }

        mockTimeEntries = [entry]

        render(
            <TimeEntriesModal
                {...baseProps}
            />
        )

        const desktopRow = screen.getByTestId('time-entry-desktop-entry-desktop-layout')
        const desktopActions = screen.getByTestId('time-entry-desktop-actions-entry-desktop-layout')

        expect(desktopRow.className.includes('items-center')).toBe(true)
        expect(desktopRow.className.includes('justify-between')).toBe(true)
        expect(desktopActions.className.includes('space-x-2')).toBe(true)
    })
})
