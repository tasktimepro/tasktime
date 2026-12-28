import { describe, expect, it } from 'vitest';
import {
    BACKUP_VERSION,
    createBackupPayload,
    getBackupImportCounts,
    parseBackupImportJson,
} from './backupData';

const baseInput = {
    projects: [],
    tasks: [],
    timeEntries: [],
    invoices: [],
    paymentMethods: [],
    businessInfos: [],
    businessBrandAssets: [],
    clients: [],
    invoiceTemplates: [],
    emailTemplates: [],
    expenses: [],
    expenseRecurrences: [],
    dailyGoals: [],
    plannerAttachments: [],
    preferences: {},
};

describe('backupData', () => {
    it('creates a backup payload with the provided backup type', () => {
        const payload = createBackupPayload({
            ...baseInput,
            exportDate: '2026-04-22T00:00:00.000Z',
            backupType: 'manual',
        });

        expect(payload).toEqual(expect.objectContaining({
            version: BACKUP_VERSION,
            exportDate: '2026-04-22T00:00:00.000Z',
            backupType: 'manual',
            emailTemplates: [],
        }));
    });

    it('omits backupType when none is provided', () => {
        const payload = createBackupPayload(baseInput);

        expect(payload.version).toBe(BACKUP_VERSION);
        expect(payload).not.toHaveProperty('backupType');
        expect(payload.emailTemplates).toEqual([]);
    });

    it('preserves additive project and task planning fields', () => {
        const payload = createBackupPayload({
            ...baseInput,
            projects: [{
                id: 'project-1',
                title: 'Quoted project',
                statusMode: 'quote',
                deadline: '2026-06-15',
                budgetAmount: 2400,
            }],
            tasks: [{
                id: 'task-1',
                title: 'Discovery',
                projectId: 'project-1',
                estimatedHours: 6,
                estimatedFlatAmount: 900,
            }],
        });

        expect(payload.projects).toEqual([
            expect.objectContaining({
                id: 'project-1',
                statusMode: 'quote',
                deadline: '2026-06-15',
                budgetAmount: 2400,
            }),
        ]);
        expect(payload.tasks).toEqual([
            expect.objectContaining({
                id: 'task-1',
                estimatedHours: 6,
                estimatedFlatAmount: 900,
            }),
        ]);
    });

    it('parses supported backup imports and fills optional collections safely', () => {
        const parsed = parseBackupImportJson(JSON.stringify({
            version: BACKUP_VERSION,
            exportDate: '2026-04-22T00:00:00.000Z',
            backupType: 'automatic',
            projects: [{ id: 'project-1', title: 'Project' }],
            tasks: [{ id: 'task-1', title: 'Task', projectId: 'project-1' }],
            timeEntries: [{ id: 'entry-1', taskId: 'task-1', start: 10, end: 20 }],
            invoices: [{
                id: 'invoice-1',
                projectId: 'project-1',
                clientId: 'client-1',
                invoiceNumber: 'INV-1',
                date: '2026-04-22',
                status: 'draft',
                items: [],
                subtotal: 0,
                total: 0,
            }],
            clients: [{ id: 'client-1', title: 'Client' }],
            preferences: { theme: 'dark' },
        }));

        expect(parsed).toEqual(expect.objectContaining({
            version: BACKUP_VERSION,
            exportDate: '2026-04-22T00:00:00.000Z',
            backupType: 'automatic',
            projects: [{ id: 'project-1', title: 'Project' }],
            tasks: [{ id: 'task-1', title: 'Task', projectId: 'project-1' }],
            preferences: { theme: 'dark' },
        }));
        expect(parsed.clients).toEqual([{ id: 'client-1', title: 'Client' }]);
        expect(parsed.expenseCategories).toEqual([]);
    });

    it.each(['1.0', '1.1', '1.3', '1.4', '1.5'])('imports advertised backup version %s', (version) => {
        const parsed = parseBackupImportJson(JSON.stringify({
            version,
            exportDate: '2024-01-02T00:00:00.000Z',
            projects: [{ id: 'project-legacy', title: 'Legacy project' }],
            tasks: [{ id: 'task-legacy', title: 'Legacy task', projectId: 'project-legacy' }],
            timeEntries: [{ id: 'entry-legacy', taskId: 'task-legacy', start: 10, end: 20 }],
            clients: [{ id: 'client-legacy', title: 'Legacy client' }],
            invoices: [{
                id: 'invoice-legacy',
                project: { id: 'project-legacy' },
                client: { id: 'client-legacy' },
                invoiceNumber: 'INV-LEGACY',
                date: '2024-01-02',
                status: 'sent',
                subtotal: 100,
                totalAmount: 100,
                tasks: [{ id: 'task-legacy', title: 'Legacy task', hours: 1, hourlyRate: 100 }],
            }],
        }));

        expect(parsed.version).toBe(version);
        expect(parsed.invoices).toEqual([
            expect.objectContaining({
                id: 'invoice-legacy',
                projectId: 'project-legacy',
                clientId: 'client-legacy',
                total: 100,
                items: [expect.objectContaining({ taskId: 'task-legacy', amount: 100 })],
            }),
        ]);
    });

    it('rejects malformed import JSON and unsupported versions', () => {
        expect(() => parseBackupImportJson('{')).toThrow('Backup JSON could not be parsed.');
        expect(() => parseBackupImportJson('[]')).toThrow('Backup JSON must be an object.');
        expect(() => parseBackupImportJson(JSON.stringify({
            version: '0.1',
            projects: [],
        }))).toThrow('Unsupported export version');
    });

    it('rejects invalid import collection shapes and duplicate ids', () => {
        expect(() => parseBackupImportJson(JSON.stringify({
            projects: {},
        }))).toThrow('projects must be an array');

        expect(() => parseBackupImportJson(JSON.stringify({
            projects: [{ id: 'project-1', title: 'Project' }],
            tasks: {},
        }))).toThrow('tasks must be an array');

        expect(() => parseBackupImportJson(JSON.stringify({
            projects: [{ id: 'project-1', title: 'One' }, { id: 'project-1', title: 'Two' }],
        }))).toThrow('Duplicate project id: project-1');
    });

    it('rejects invalid import entity fields and references', () => {
        expect(() => parseBackupImportJson(JSON.stringify({
            projects: [{ id: 'project-1' }],
        }))).toThrow('missing or non-string title');

        expect(() => parseBackupImportJson(JSON.stringify({
            projects: [{ id: 'project-1', title: 'Project' }],
            tasks: [{ id: 'task-1', title: 'Task', projectId: 'missing-project' }],
        }))).toThrow('references non-existent project');

        expect(() => parseBackupImportJson(JSON.stringify({
            projects: [{ id: 'project-1', title: 'Project' }],
            tasks: [{ id: 'task-1', title: 'Task', parentTaskId: 'missing-task' }],
        }))).toThrow('references non-existent parent task');

        expect(() => parseBackupImportJson(JSON.stringify({
            projects: [{ id: 'project-1', title: 'Project' }],
            timeEntries: [{ id: 'entry-1', start: '10', end: 20 }],
        }))).toThrow('start and end must be numbers');

        expect(() => parseBackupImportJson(JSON.stringify({
            projects: [{ id: 'project-1', title: 'Project' }],
            timeEntries: [{ id: 'entry-1', start: 30, end: 20 }],
        }))).toThrow('start time is after end time');

        expect(() => parseBackupImportJson(JSON.stringify({
            projects: [{ id: 'project-1', title: 'Project' }],
            tasks: [{ id: 'task-1', title: 'Task' }],
            timeEntries: [{ id: 'entry-1', taskId: 'missing-task', start: 10, end: 20 }],
        }))).toThrow('references non-existent task');
    });

    it('rejects invalid invoice references and non-object preferences', () => {
        expect(() => parseBackupImportJson(JSON.stringify({
            projects: [{ id: 'project-1', title: 'Project', invoiceIds: ['missing-invoice'] }],
            invoices: [],
        }))).toThrow('references non-existent invoice');

        expect(() => parseBackupImportJson(JSON.stringify({
            projects: [{ id: 'project-1', title: 'Project' }],
            preferences: [],
        }))).toThrow('preferences must be an object');
    });

    it('rejects schema-invalid invoice data during preview validation', () => {
        expect(() => parseBackupImportJson(JSON.stringify({
            projects: [],
            invoices: [{ id: 'invoice-1' }],
        }))).toThrow('Invalid invoices entity in backup invoice invoice-1');
    });

    it('round-trips canceled invoices in version 1.5 while retaining project relationships and face value', () => {
        const canceledAt = Date.parse('2026-07-14T09:30:00Z');
        const payload = createBackupPayload({
            ...baseInput,
            exportDate: '2026-07-14T10:00:00.000Z',
            projects: [{
                id: 'project-canceled',
                title: 'Canceled invoice project',
                invoiceIds: ['invoice-canceled'],
            }],
            clients: [{ id: 'client-canceled', title: 'Canceled invoice client' }],
            invoices: [{
                id: 'invoice-canceled',
                projectId: 'project-canceled',
                projectIds: ['project-canceled'],
                clientId: 'client-canceled',
                invoiceNumber: 'INV-CANCELED-1',
                date: '2026-07-01',
                status: 'canceled',
                canceledAt,
                cancellationReason: 'Duplicate invoice',
                items: [],
                subtotal: 100,
                tax: 20,
                total: 120,
            }],
        });
        const parsed = parseBackupImportJson(JSON.stringify(payload));

        expect(parsed.version).toBe('1.5');
        expect(parsed.projects[0].invoiceIds).toEqual(['invoice-canceled']);
        expect(parsed.invoices).toEqual([
            expect.objectContaining({
                id: 'invoice-canceled',
                invoiceNumber: 'INV-CANCELED-1',
                status: 'canceled',
                canceledAt,
                cancellationReason: 'Duplicate invoice',
                subtotal: 100,
                tax: 20,
                total: 120,
            }),
        ]);
    });

    it('rejects malformed canceled metadata before returning a replacement payload', () => {
        const buildCanceledBackup = (invoiceUpdates: Record<string, unknown>) => JSON.stringify({
            version: '1.5',
            projects: [{ id: 'project-canceled', title: 'Canceled project', invoiceIds: ['invoice-canceled'] }],
            clients: [{ id: 'client-canceled', title: 'Canceled client' }],
            invoices: [{
                id: 'invoice-canceled',
                projectId: 'project-canceled',
                clientId: 'client-canceled',
                invoiceNumber: 'INV-CANCELED',
                date: '2026-07-01',
                status: 'canceled',
                canceledAt: 100,
                cancellationReason: 'Duplicate',
                items: [],
                subtotal: 100,
                total: 100,
                ...invoiceUpdates,
            }],
        });

        expect(() => parseBackupImportJson(buildCanceledBackup({ canceledAt: undefined }))).toThrow(/canceledAt/);
        expect(() => parseBackupImportJson(buildCanceledBackup({ cancellationReason: '   ' }))).toThrow(/cancellationReason/);
        expect(() => parseBackupImportJson(buildCanceledBackup({ cancellationReason: 'x'.repeat(501) }))).toThrow(/cancellationReason/);
    });

    it('counts imported collections with missing arrays treated as empty', () => {
        const counts = getBackupImportCounts({
            projects: [{ id: 'project-1', title: 'Project' }],
            tasks: [],
            timeEntries: [],
            invoices: [{ id: 'invoice-1' }],
            paymentMethods: [],
            businessInfos: [],
            businessBrandAssets: [],
            clients: [],
            invoiceTemplates: [],
            emailTemplates: [],
            expenses: [],
            expenseRecurrences: [],
            dailyGoals: [],
            plannerAttachments: [],
            preferences: {},
        });

        expect(counts).toEqual(expect.objectContaining({
            projects: 1,
            invoices: 1,
            tasks: 0,
            expenseCategories: 0,
            taxReturnPeriods: 0,
        }));
    });

    it('rejects duplicate timeEntry ids, circular task hierarchies, and missing invoice clients (HIGH-04, LOW-04)', () => {
        expect(() => parseBackupImportJson(JSON.stringify({
            projects: [{ id: 'p1', title: 'P1' }],
            tasks: [{ id: 't1', title: 'T1', projectId: 'p1' }],
            timeEntries: [
                { id: 'e1', taskId: 't1', start: 10, end: 20 },
                { id: 'e1', taskId: 't1', start: 30, end: 40 },
            ],
        }))).toThrow('Duplicate time entry id: e1');

        expect(() => parseBackupImportJson(JSON.stringify({
            projects: [{ id: 'p1', title: 'P1' }],
            tasks: [
                { id: 't1', title: 'T1', projectId: 'p1', parentTaskId: 't2' },
                { id: 't2', title: 'T2', projectId: 'p1', parentTaskId: 't1' },
            ],
        }))).toThrow(/circular parentTaskId/);

        expect(() => parseBackupImportJson(JSON.stringify({
            projects: [{ id: 'p1', title: 'P1' }],
            clients: [{ id: 'c1', title: 'Client 1' }],
            invoices: [{
                id: 'inv1',
                projectId: 'p1',
                clientId: 'missing-client',
                invoiceNumber: 'INV-1',
                date: '2026-04-22',
                status: 'sent',
                items: [],
                subtotal: 100,
                total: 100,
            }],
        }))).toThrow(/non-existent client/);
    });
});
