import { persistInvoiceDraft, saveInvoiceDraft, deleteInvoiceDraft, refreshInvoiceDraft, finalizeSavedInvoice } from '@/stores/yjs/invoiceDraftOperations';
import { getInvoiceDraftEditorRecord, getInvoiceDraftItems, updateDraftSelectionPricing, synchronizeInvoiceDraftLayout } from '@/domain/invoices/invoiceDraftDocument';
import { collectValidatedEntities, validateCollectionEntity } from '@/stores/yjs/validation';
import { collectEntities, objectToYMap, readEntity } from '@/stores/yjs/entityUtils';
import type { BusinessBrandAsset, BusinessInfo, Client, EmailTemplate, Expense, Invoice, InvoiceTemplate, PaymentMethod, Project, Task, TimeEntry } from '@/stores/yjs/types';
import { getProjectInvoicePreview, type ProjectInvoicePreview } from '@/utils/invoicePreviewUtils';
import { parseStoredDate, toStorageDate } from '@/utils/dateUtils';
import type { EmailSendType } from '@/utils/emailTemplateUtils';
import type { EmailSendError } from '@/utils/emailService';
import {
    createInvoicePaymentCurrencySnapshot,
    getInvoiceSequenceRollback,
    getInvoiceUndoBlockReason,
    getNextSequentialNumberForTemplate,
    isInvoiceCanceled,
    isInvoicePaid,
    matchesInvoiceStatusFilter,
    resolveCurrentInvoiceTemplate,
} from '@/utils/invoiceUtils';
import { normalizeCurrencyCode } from '@/utils/currencyUtils';
import { calculateDueDate, generateInvoiceNumber } from '@/components/invoice/utils/invoiceDateUtils';
import {
    buildQuoteDocumentData,
    getQuoteDownloadFilename,
    getQuoteNumberTimestamp,
} from '@/utils/quoteUtils';
import {
    buildInvoiceCancellationApplication,
    buildInvoiceCancellationResult,
    getInvoiceCancellationBlockReason,
    normalizeInvoiceCancellationReason,
    type InvoiceCancellationResult,
} from '@/domain/invoices/invoiceCancellation';
import { buildInvoiceBillingSelectionSnapshot } from '@/domain/invoices/invoiceBillingSelection';
import {
    isInvoiceBillingOperation,
    type InvoiceBillingOperation,
} from '@/domain/invoices/invoiceBillingOperation';
import {
    buildDraftInvoiceItems,
    buildDraftInvoiceUpdates,
    InvoiceDraftValidationError,
} from '@/domain/invoices/invoiceDraft';
import { resolveInvoiceEmailDraft, type InvoiceEmailDraft, type InvoiceEmailDraftOverrides } from '@/domain/invoices/invoiceEmail';
import { buildMarkInvoicePaidUpdates, buildMarkInvoiceUnpaidUpdates } from '@/domain/invoices/invoicePayment';
import {
    buildInvoiceUndoApplication,
} from '@/domain/invoices/invoiceUndoApplication';
import type { AgentCommandContext } from '@/agent/types';
import { AgentCommandError } from '@/agent/types';
import {
    assertPermission,
    assertReady,
    getId,
    getNow,
    readRequiredEntity,
    requireString,
    updateValidatedEntity,
    withIdempotency,
} from './shared';
import { BILLING_FEATURES } from '@/config/billingFeatures';
import { evaluateEntitlementFeature } from '@/domain/entitlements/entitlementPolicy';

const DEFAULT_INVOICE_LIMIT = 25;
const MAX_INVOICE_LIMIT = 100;

function assertAgentHostedEmailEntitlement(context: AgentCommandContext): void {
    if (!BILLING_FEATURES.emailEntitlementEnforcement) return;
    const resolution = context.entitlementResolution ?? { kind: 'unresolved' as const, reason: 'lifecycle' as const };
    if (resolution.kind === 'canonical' && resolution.snapshot.accessStatus === 'suspended') {
        throw new AgentCommandError(
            'BILLING_SUSPENDED',
            'Resolve billing before starting a new hosted email send. Preview, PDF export, and manual delivery remain available.',
            { recoveryRoute: '/account?section=billing' },
        );
    }
    const decision = evaluateEntitlementFeature(resolution, 'invoice.email.send');
    if (!decision.allowed) {
        throw new AgentCommandError(
            decision.reason === 'status_unavailable'
                ? 'ENTITLEMENT_STATUS_UNAVAILABLE'
                : 'ENTITLEMENT_REQUIRED',
            decision.reason === 'status_unavailable'
                ? 'Confirm the active TaskTime cloud account and refresh plan status before sending hosted email.'
                : 'Hosted email sending requires a Pro trial or subscription. Preview, PDF export, and manual delivery remain available.',
            {
                feature: 'invoice.email.send',
                recoveryRoute: decision.reason === 'status_unavailable'
                    ? '/account?section=sync'
                    : '/account?section=billing',
            },
        );
    }
}

function billingLifecycleForAgent(context: AgentCommandContext) {
    const hostedSessionId = typeof context.hostedServiceSessionId === 'string'
        ? context.hostedServiceSessionId.trim()
        : (typeof context.driveSessionId === 'string' ? context.driveSessionId.trim() : '');
    if (!context.activeStorageProvider
        || context.activeStorageGeneration === null
        || context.activeStorageGeneration === undefined
        || !context.activeStorageSessionId
        || context.activeStorageSessionId !== hostedSessionId) return undefined;
    return {
        provider: context.activeStorageProvider,
        generation: context.activeStorageGeneration,
        sessionId: context.activeStorageSessionId,
    };
}

function mapHostedEmailErrorForAgent(error: EmailSendError): AgentCommandError {
    switch (error.type) {
        case 'quota_exceeded':
            return new AgentCommandError('RATE_LIMITED', error.message, {
                remaining: error.remaining,
            });
        case 'rate_limited':
            return new AgentCommandError('RATE_LIMITED', error.message);
        case 'already_sent':
            return new AgentCommandError('CONFLICT', error.message);
        case 'validation':
            return new AgentCommandError('INVALID_INPUT', error.message);
        case 'entitlement_required':
            return new AgentCommandError('ENTITLEMENT_REQUIRED', error.message);
        case 'billing_suspended':
            return new AgentCommandError('BILLING_SUSPENDED', error.message, {
                recoveryRoute: '/account?section=billing',
            });
        case 'client_upgrade_required':
            return new AgentCommandError('UNAVAILABLE', error.message, {
                recoveryAction: 'update_client',
                manualDeliveryAvailable: true,
            });
        case 'pending':
            return new AgentCommandError('UNAVAILABLE', error.message, {
                attemptId: error.attemptId,
                recoveryCommand: 'get_email_send_status',
                retrySafe: true,
            });
        case 'auth':
            return new AgentCommandError('UNAVAILABLE', error.message, {
                recoveryRoute: '/account?section=sync',
            });
        case 'provider':
        case 'attempt_capacity':
        case 'attempt_conflict':
        case 'attempt_not_found':
        case 'network':
            return new AgentCommandError('UNAVAILABLE', error.message);
        case 'attempt_dormant':
            return new AgentCommandError('UNAVAILABLE', error.message, {
                attemptId: error.attemptId,
                recoveryRoute: '/account?section=sync',
            });
    }
}

function parseHostedEmailAcceptedAt(value: string | undefined, required: boolean): number | null {
    if (value === undefined) {
        if (required) {
            throw new AgentCommandError(
                'UNAVAILABLE',
                'Hosted email delivery did not return its acceptance time.',
            );
        }
        return null;
    }
    const acceptedAt = Date.parse(value);
    if (!Number.isFinite(acceptedAt)) {
        throw new AgentCommandError(
            'UNAVAILABLE',
            'Hosted email delivery returned an invalid acceptance time.',
        );
    }
    return acceptedAt;
}

export interface ListInvoicesCommandInput {
    clientId?: string | null;
    projectId?: string | null;
    status?: Invoice['status'] | null;
    limit?: number;
}

export interface InvoiceSummary {
    id: string;
    invoiceNumber: string;
    clientId: string;
    projectId: string | null;
    projectIds?: string[];
    date: string;
    dueDate?: string | null;
    status: Invoice['status'];
    subtotal: number;
    total: number;
    createdAt?: number;
    updatedAt?: number;
    canceledAt?: number;
    cancellationReason?: string;
}

export interface PreviewInvoiceFromUnbilledWorkInput {
    projectId: string;
    billingPeriodStart?: string;
    billingPeriodEnd?: string;
    includeClientLevelExpenses?: boolean;
    exchangeRates?: Record<string, number> | null;
}

export interface CreateInvoiceDraftFromUnbilledWorkInput extends PreviewInvoiceFromUnbilledWorkInput {
    id?: string;
    clientId?: string;
    invoiceNumber?: string;
    invoiceDate?: string;
    dueDate?: string | null;
    templateId?: string | null;
    businessInfoId?: string | null;
    paymentMethodId?: string | null;
    notes?: string;
    idempotencyKey?: string;
}

export interface UpdateInvoiceDraftInput {
    invoiceId: string;
    updates: Partial<Invoice> & Record<string, unknown>;
}

export interface FinalizeInvoiceInput {
    invoiceId: string;
    confirmFinalize: boolean;
    finalizedAt?: number;
    idempotencyKey?: string;
}

export interface MarkInvoicePaidInput {
    invoiceId: string;
    confirmPaid: boolean;
    paidAt?: number;
    exchangeRates?: Record<string, number> | null;
    idempotencyKey?: string;
}

export interface MarkInvoiceUnpaidInput {
    invoiceId: string;
    confirmUnpaid: boolean;
    referenceAt?: number;
    idempotencyKey?: string;
}

export interface CancelInvoiceInput {
    invoiceId: string;
    reason: string;
    confirmCancel: boolean;
    confirmationText: string;
    canceledAt?: number;
    idempotencyKey?: string;
}

export interface UndoLatestInvoiceInput {
    invoiceId: string;
    confirmUndo: boolean;
    confirmationText: string;
    undoneAt?: number;
    idempotencyKey?: string;
}

export interface ExportInvoicePdfInput {
    invoiceId: string;
    filename?: string;
}

export interface PreviewInvoiceEmailInput extends InvoiceEmailDraftOverrides {
    invoiceId: string;
    sendType?: EmailSendType;
}

export interface SendInvoiceEmailInput extends PreviewInvoiceEmailInput {
    confirmSend: boolean;
    idempotencyKey?: string;
}

export interface ProjectQuoteTaskInput {
    id?: string;
    title: string;
    hours?: number;
    hourlyRate?: number;
    flatRate?: number;
    quantity?: number;
    useFlatRate?: boolean;
    parentTaskId?: string | null;
}

export interface ProjectQuoteInput {
    projectId: string;
    clientId?: string | null;
    businessInfoId?: string | null;
    paymentMethodId?: string | null;
    invoiceTemplateId?: string | null;
    note?: string;
    quoteDate?: string;
    quoteTimestamp?: string;
    quoteTasks?: ProjectQuoteTaskInput[];
    additionalTasks?: ProjectQuoteTaskInput[];
}

export interface ExportProjectQuotePdfInput extends ProjectQuoteInput {
    filename?: string;
}

export interface PreviewProjectQuoteEmailInput extends ProjectQuoteInput, Omit<InvoiceEmailDraftOverrides, 'templateId'> {
    emailTemplateId?: string | null;
}

export interface SendProjectQuoteEmailInput extends PreviewProjectQuoteEmailInput {
    confirmSend: boolean;
    idempotencyKey?: string;
}

export interface GetEmailSendStatusInput {
    attemptId: string;
}

export interface InvoiceUnbilledWorkPreview {
    projectId: string;
    projectTitle: string;
    clientId?: string | null;
    billingPeriodStart?: string;
    billingPeriodEnd?: string;
    includeClientLevelExpenses: boolean;
    preview: ProjectInvoicePreview;
    sideEffects: {
        createsInvoice: false;
        marksEntriesBilled: false;
        marksExpensesBilled: false;
        updatesTaskBillingCutoffs: false;
        advancesInvoiceSequence: false;
    };
}

export interface InvoiceDraftFromUnbilledWork {
    invoice: Invoice;
    preview: ProjectInvoicePreview;
    sideEffects: {
        createsInvoice: true;
        marksEntriesBilled: false;
        marksExpensesBilled: false;
        updatesTaskBillingCutoffs: false;
        updatesProjectInvoiceReferences: false;
        advancesInvoiceSequence: false;
    };
}

export interface UpdatedInvoiceDraftResult {
    invoice: Invoice;
    sideEffects: {
        createsInvoice: false;
        marksEntriesBilled: false;
        marksExpensesBilled: false;
        updatesTaskBillingCutoffs: false;
        updatesProjectInvoiceReferences: false;
        advancesInvoiceSequence: false;
    };
}

export interface FinalizedInvoiceResult {
    invoice: Invoice;
    billedEntryCount: number;
    billedExpenseCount: number;
    updatedTaskCount: number;
    updatedProjectInvoiceReferences: boolean;
    advancedInvoiceSequence: boolean;
}

export interface MarkInvoicePaidResult {
    invoice: Invoice;
    paymentCurrencySnapshotStored: boolean;
}

export interface MarkInvoiceUnpaidResult {
    invoice: Invoice;
    paymentCurrencySnapshotCleared: boolean;
}

export interface UndoLatestInvoiceResult {
    invoiceNumber: string;
    clearedTimeEntryCount: number;
    deletedAdjustmentCount: number;
    unbilledExpenseCount: number;
    rewoundSequence: boolean;
}

export interface ExportInvoicePdfResult {
    invoiceId: string;
    invoiceNumber: string;
    filename: string;
    downloadStarted: true;
}

export interface SendInvoiceEmailResult {
    invoiceId: string;
    invoiceNumber: string;
    sendType: EmailSendType;
    to: string;
    forwarded: boolean | null;
    remaining: number | null;
    updatedInvoice: boolean;
    status: Invoice['status'];
    sentAt: number | null;
}

export interface ProjectQuotePreviewResult {
    projectId: string;
    quote: Record<string, unknown>;
    sideEffects: {
        createsInvoice: false;
        marksEntriesBilled: false;
        marksExpensesBilled: false;
        updatesTaskBillingCutoffs: false;
        updatesProjectInvoiceReferences: false;
        advancesInvoiceSequence: false;
    };
}

export interface ExportProjectQuotePdfResult {
    projectId: string;
    quoteId: string;
    quoteNumber: string;
    filename: string;
    downloadStarted: true;
}

export interface SendProjectQuoteEmailResult {
    projectId: string;
    quoteId: string;
    quoteNumber: string;
    sendType: 'quote';
    to: string;
    forwarded: boolean | null;
    remaining: number | null;
    updatedInvoice: false;
    sentAt: null;
}

function getLimit(limit?: number): number {
    if (!Number.isFinite(limit)) {
        return DEFAULT_INVOICE_LIMIT;
    }

    return Math.max(1, Math.min(MAX_INVOICE_LIMIT, Math.floor(limit as number)));
}

function invoiceMatchesProject(invoice: Invoice, projectId: string): boolean {
    return invoice.projectId === projectId || Boolean(invoice.projectIds?.includes(projectId));
}

function summarizeInvoice(invoice: Invoice): InvoiceSummary {
    const summary: InvoiceSummary = {
        id: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        clientId: invoice.clientId,
        projectId: invoice.projectId,
        date: invoice.date,
        status: invoice.status,
        subtotal: invoice.subtotal,
        total: invoice.total,
    };

    if (invoice.projectIds) summary.projectIds = invoice.projectIds;
    if (invoice.dueDate) summary.dueDate = invoice.dueDate;
    if (invoice.createdAt) summary.createdAt = invoice.createdAt;
    if (invoice.updatedAt) summary.updatedAt = invoice.updatedAt;
    if (invoice.canceledAt) summary.canceledAt = invoice.canceledAt;
    if (invoice.cancellationReason) summary.cancellationReason = invoice.cancellationReason;

    return summary;
}

const BLOCKED_DRAFT_UPDATE_KEYS = new Set([
    'id',
    'status',
    'createdAt',
    'paidAt',
    'paymentCurrencySnapshot',
    'sentAt',
    'sentToEmail',
    'billingStateSnapshot',
    'billingSelectionSnapshot',
    'agentDraft',
]);

const ALLOWED_DRAFT_UPDATE_KEYS = new Set([
    'project',
    'projectId',
    'projectIds',
    'projectBreakdowns',
    'clientExpenseItems',
    'invoiceOnlyExpenseItems',
    'client',
    'clientId',
    'businessInfo',
    'businessInfoId',
    'paymentMethod',
    'paymentMethodId',
    'invoiceNumber',
    'draftNumberMode',
    'date',
    'dateOverride',
    'dueDate',
    'items',
    'tasks',
    'additionalTasks',
    'expenseItems',
    'taskFlatRates',
    'useFlatRate',
    'taskHourlyRates',
    'taskQuantities',
    'mergedSubtasks',
    'note',
    'notes',
    'totalHours',
    'subtotal',
    'discount',
    'discountType',
    'discountValue',
    'shipping',
    'tax',
    'taxRate',
    'taxLabel',
    'taxOverride',
    'billingPeriodPreset',
    'billingPeriodStart',
    'billingPeriodEnd',
    'currency',
    'template',
    'templateId',
    'brandingSnapshot',
    'htmlContent',
]);

function assertDraftInvoiceUpdateKeys(updates: Record<string, unknown>) {
    const keys = Object.keys(updates);
    const blockedKeys = keys.filter((key) => BLOCKED_DRAFT_UPDATE_KEYS.has(key));

    if (blockedKeys.length > 0) {
        throw new AgentCommandError('INVALID_INPUT', 'Draft invoice updates cannot change invoice lifecycle, billing, payment, or identity fields.', {
            keys: blockedKeys,
        });
    }

    const unsupportedKeys = keys.filter((key) => !ALLOWED_DRAFT_UPDATE_KEYS.has(key));

    if (unsupportedKeys.length > 0) {
        throw new AgentCommandError('INVALID_INPUT', 'Unsupported draft invoice update fields.', {
            keys: unsupportedKeys,
        });
    }
}

function assertOptionalReference<T>(
    map: unknown,
    id: unknown,
    label: string
) {
    if (id === undefined || id === null || id === '') {
        return;
    }

    readRequiredEntity<T>(map as any, requireString(id, label), label);
}

export function listInvoicesCommand(context: AgentCommandContext, input: ListInvoicesCommandInput = {}): InvoiceSummary[] {
    assertReady(context);
    assertPermission(context, 'read');

    return collectValidatedEntities<Invoice>('invoices', context.store.invoices as any, 'agent list invoices')
        .filter((invoice) => !input.clientId || invoice.clientId === input.clientId)
        .filter((invoice) => !input.projectId || invoiceMatchesProject(invoice, input.projectId))
        .filter((invoice) => !input.status || matchesInvoiceStatusFilter(invoice, input.status))
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0) || (b.date || '').localeCompare(a.date || ''))
        .slice(0, getLimit(input.limit))
        .map(summarizeInvoice);
}

export async function previewInvoiceFromUnbilledWorkCommand(
    context: AgentCommandContext,
    input: PreviewInvoiceFromUnbilledWorkInput
): Promise<InvoiceUnbilledWorkPreview> {
    assertReady(context);
    assertPermission(context, 'read');

    const project = readRequiredEntity<Project>(context.store.projects as any, input.projectId, 'Project');
    const clients = collectValidatedEntities<Client>('clients', context.store.clients as any, 'agent invoice preview clients');
    const [tasks, expenses, timeEntries, invoices] = await Promise.all([
        typeof context.store.getAllTasks === 'function'
            ? context.store.getAllTasks()
            : Promise.resolve(collectValidatedEntities<Task>('tasks', context.store.tasks as any, 'agent invoice preview tasks')),
        typeof context.store.getAllExpenses === 'function'
            ? context.store.getAllExpenses()
            : Promise.resolve(collectValidatedEntities<Expense>('expenses', context.store.expenses as any, 'agent invoice preview expenses')),
        typeof context.store.loadAllTimeEntries === 'function'
            ? context.store.loadAllTimeEntries()
            : Promise.resolve(context.store.getAllTimeEntries()),
        typeof context.store.getAllInvoices === 'function'
            ? context.store.getAllInvoices()
            : Promise.resolve(collectValidatedEntities<Invoice>('invoices', context.store.invoices as any, 'agent invoice preview invoices')),
    ]);
    const preview = getProjectInvoicePreview(project, {
        clients,
        tasks,
        expenses,
        timeEntries,
        invoices,
        exchangeRates: input.exchangeRates ?? null,
        billingPeriodStart: input.billingPeriodStart,
        billingPeriodEnd: input.billingPeriodEnd,
        includeClientLevelExpenses: input.includeClientLevelExpenses === true,
        preferredCurrency: context.store.preferences.get('currency') as string | undefined,
    });

    return {
        projectId: project.id,
        projectTitle: project.title,
        clientId: project.preferredClientId,
        billingPeriodStart: input.billingPeriodStart,
        billingPeriodEnd: input.billingPeriodEnd,
        includeClientLevelExpenses: input.includeClientLevelExpenses === true,
        preview,
        sideEffects: {
            createsInvoice: false,
            marksEntriesBilled: false,
            marksExpensesBilled: false,
            updatesTaskBillingCutoffs: false,
            advancesInvoiceSequence: false,
        },
    };
}

export async function createInvoiceDraftFromUnbilledWorkCommand(
    context: AgentCommandContext,
    input: CreateInvoiceDraftFromUnbilledWorkInput
): Promise<InvoiceDraftFromUnbilledWork> {
    assertReady(context);
    assertPermission(context, 'read');
    assertPermission(context, 'write');

    return withIdempotency(context, input.idempotencyKey, async () => {
        const projectId = requireString(input.projectId, 'projectId');
        const project = readRequiredEntity<Project>(context.store.projects as any, projectId, 'Project');
        const clientId = input.clientId || project.preferredClientId;

        if (!clientId) {
            throw new AgentCommandError('INVALID_INPUT', 'Project must have a client before an invoice draft can be created.');
        }

        readRequiredEntity<Client>(context.store.clients as any, clientId, 'Client');

        const previewResult = await previewInvoiceFromUnbilledWorkCommand(context, {
            projectId,
            billingPeriodStart: input.billingPeriodStart,
            billingPeriodEnd: input.billingPeriodEnd,
            includeClientLevelExpenses: input.includeClientLevelExpenses,
            exchangeRates: input.exchangeRates,
        });
        const preview = previewResult.preview;

        if (preview.total <= 0) {
            throw new AgentCommandError('INVALID_INPUT', 'No billable unbilled work is available for this invoice draft.');
        }

        const now = getNow(context);
        const invoiceDate = input.invoiceDate || toStorageDate(new Date(now));
        const invoiceTemplates = collectValidatedEntities<InvoiceTemplate & Record<string, unknown>>(
            'invoiceTemplates',
            context.store.invoiceTemplates as any,
            'agent invoice draft templates'
        );
        const selectedTemplate = input.templateId
            ? invoiceTemplates.find((template) => template.id === input.templateId) || null
            : invoiceTemplates.find((template) => template.isDefault) || null;
        const resolvedTemplate = selectedTemplate
            ? resolveCurrentInvoiceTemplate(selectedTemplate, invoiceTemplates)
            : null;
        const archivedInvoicesMap = await context.store.loadArchivedInvoices();
        const existingInvoices = [
            ...collectValidatedEntities<Invoice>('invoices', context.store.invoices as any, 'agent invoice draft existing invoices'),
            ...collectValidatedEntities<Invoice>('invoices', archivedInvoicesMap as any, 'agent invoice draft archived invoices'),
        ];
        const nextSequentialNumber = resolvedTemplate
            ? getNextSequentialNumberForTemplate(resolvedTemplate, existingInvoices, { issuedAt: invoiceDate })
            : null;
        const templateForInvoiceNumber = resolvedTemplate && nextSequentialNumber !== null
            ? {
                ...resolvedTemplate,
                currentSequentialNumber: nextSequentialNumber,
            }
            : resolvedTemplate;
        const invoiceNumber = input.invoiceNumber
            || (templateForInvoiceNumber
                ? generateInvoiceNumber(templateForInvoiceNumber as any, project, { issuedAt: invoiceDate, timestamp: now })
                : `DRAFT-${project.id.slice(-8)}-${now}`);
        const dueDate = Object.prototype.hasOwnProperty.call(input, 'dueDate')
            ? input.dueDate ?? null
            : calculateDueDate(resolvedTemplate as any, parseStoredDate(invoiceDate) || new Date(invoiceDate));
        const invoice = persistInvoiceDraft(context.store, {
            id: input.id || getId(context),
            projectId: project.id,
            projectIds: [project.id],
            projectBreakdowns: [{
                projectId: project.id,
                projectTitle: project.title,
                clientId,
                pricingMode: project.flatRate ? 'flat' : 'hourly',
                totalHours: preview.unbilledHours,
                subtotal: preview.total,
                allocatedTotal: preview.total,
            }],
            clientId,
            businessInfoId: input.businessInfoId ?? null,
            paymentMethodId: input.paymentMethodId ?? null,
            invoiceNumber,
            draftNumberMode: input.invoiceNumber ? 'manual' : 'automatic',
            date: invoiceDate,
            dueDate,
            status: 'draft',
            items: buildDraftInvoiceItems(project, preview),
            subtotal: preview.total,
            tax: 0,
            taxRate: 0,
            total: preview.total,
            notes: input.notes,
            billingPeriodPreset: input.billingPeriodStart || input.billingPeriodEnd ? 'custom' : undefined,
            billingPeriodStart: input.billingPeriodStart ?? null,
            billingPeriodEnd: input.billingPeriodEnd ?? null,
            currency: preview.currency,
            billingSelectionSnapshot: buildInvoiceBillingSelectionSnapshot({
                preview,
                capturedAt: now,
            }),
            template: resolvedTemplate ? { ...resolvedTemplate } : null,
            templateId: resolvedTemplate?.id || null,
            agentDraft: {
                version: 1,
                source: 'tasktime-agent',
                projectId: project.id,
                projectClientIdAtPreview: project.preferredClientId ?? null,
                clientId,
                billingPeriodStart: input.billingPeriodStart ?? null,
                billingPeriodEnd: input.billingPeriodEnd ?? null,
                includeClientLevelExpenses: input.includeClientLevelExpenses === true,
                preview,
                finalizationState: 'draft',
            },
            createdAt: now,
            updatedAt: now,
        }, null, now);

        return {
            invoice,
            preview,
            sideEffects: {
                createsInvoice: true,
                marksEntriesBilled: false,
                marksExpensesBilled: false,
                updatesTaskBillingCutoffs: false,
                updatesProjectInvoiceReferences: false,
                advancesInvoiceSequence: false,
            },
        };
    });
}

export async function updateInvoiceDraftCommand(
    context: AgentCommandContext,
    input: UpdateInvoiceDraftInput
): Promise<UpdatedInvoiceDraftResult> {
    assertReady(context);
    assertPermission(context, 'read');
    assertPermission(context, 'write');

    const invoiceId = requireString(input.invoiceId, 'invoiceId');
    const updates = { ...input.updates };
    assertDraftInvoiceUpdateKeys(updates);

    const existing = readRequiredEntity<Invoice & Record<string, unknown>>(context.store.invoices as any, invoiceId, 'Invoice');

    if (existing.status !== 'draft') {
        throw new AgentCommandError('CONFLICT', 'Only draft invoices can be edited by an agent.', {
            invoiceId,
            status: existing.status,
        });
    }

    assertOptionalReference<Client>(context.store.clients, Object.prototype.hasOwnProperty.call(updates, 'clientId') ? updates.clientId : existing.clientId, 'Client');
    assertOptionalReference<Project>(context.store.projects, Object.prototype.hasOwnProperty.call(updates, 'projectId') ? updates.projectId : existing.projectId, 'Project');
    assertOptionalReference<BusinessInfo>(context.store.businessInfos, Object.prototype.hasOwnProperty.call(updates, 'businessInfoId') ? updates.businessInfoId : existing.businessInfoId, 'Business info');
    assertOptionalReference<InvoiceTemplate>(context.store.invoiceTemplates, Object.prototype.hasOwnProperty.call(updates, 'templateId') ? updates.templateId : existing.templateId, 'Invoice template');
    assertOptionalReference(context.store.paymentMethods, Object.prototype.hasOwnProperty.call(updates, 'paymentMethodId') ? updates.paymentMethodId : existing.paymentMethodId, 'Payment method');

    if (Array.isArray(updates.projectIds)) {
        updates.projectIds.forEach((projectId) => {
            assertOptionalReference<Project>(context.store.projects, projectId, 'Project');
        });
    }

    let invoiceUpdates: Partial<Invoice> & Record<string, unknown>;

    try {
        const mapFields = { taskHourlyRates: 'hourlyRate', taskFlatRates: 'flatRate', taskQuantities: 'quantity', useFlatRate: 'useFlatRate' };
        const editsComposer = ['tasks', 'additionalTasks', ...Object.keys(mapFields)].some(key => Object.prototype.hasOwnProperty.call(updates, key));
        if (editsComposer) {
            const composer = getInvoiceDraftEditorRecord(structuredClone({ ...existing, ...updates }) as Invoice);
            const applyPricing = (tasks: any[]) => tasks.map(task => {
                const next = { ...task };
                for (const [map, field] of Object.entries(mapFields)) {
                    if (updates[map] && Object.prototype.hasOwnProperty.call(updates[map], task.id)) next[field] = (updates[map] as Record<string, unknown>)[task.id];
                }
                if (task.mergedSubtasks) next.mergedSubtasks = applyPricing(task.mergedSubtasks);
                return next;
            });
            composer.tasks = applyPricing(composer.tasks);
            updates.tasks = composer.tasks;
            updates.items = getInvoiceDraftItems(composer);
        }
        invoiceUpdates = buildDraftInvoiceUpdates(existing, updates, getNow(context));
    } catch (error) {
        if (error instanceof InvoiceDraftValidationError) {
            throw new AgentCommandError('INVALID_INPUT', error.message, error.details);
        }

        throw error;
    }

    let document: Invoice & Record<string, any> = { ...existing, ...invoiceUpdates };
    if (Object.prototype.hasOwnProperty.call(updates, 'items') && !Object.prototype.hasOwnProperty.call(updates, 'tasks')) {
        document = getInvoiceDraftEditorRecord({ ...document, tasks: undefined, additionalTasks: undefined, taskHourlyRates: {}, taskFlatRates: {}, taskQuantities: {}, useFlatRate: {}, mergedSubtasks: {} });
        document.projectBreakdowns = (document.projectBreakdowns || []).map(breakdown => ({
            ...breakdown, tasks: document.tasks.filter((task: any) => task.projectId === breakdown.projectId),
        }));
    }
    if (Object.prototype.hasOwnProperty.call(updates, 'tasks')) document.items = getInvoiceDraftItems(document);
    if (document.billingSelectionSnapshot) document.billingSelectionSnapshot = updateDraftSelectionPricing(document, document.billingSelectionSnapshot);
    if (Object.prototype.hasOwnProperty.call(updates, 'invoiceNumber') && !Object.prototype.hasOwnProperty.call(updates, 'draftNumberMode')) document.draftNumberMode = 'manual';
    if (Object.prototype.hasOwnProperty.call(updates, 'notes')) document.note = document.notes;
    if (Object.prototype.hasOwnProperty.call(updates, 'note')) document.notes = document.note;
    if (Object.prototype.hasOwnProperty.call(updates, 'taxRate') || Object.prototype.hasOwnProperty.call(updates, 'taxLabel')) {
        document.taxOverride = { enabled: true, rate: document.taxRate || 0, label: document.taxLabel || 'Tax' };
    }
    if (!Object.prototype.hasOwnProperty.call(updates, 'projectBreakdowns') && ['items', 'subtotal', 'discount', 'discountType', 'discountValue', 'shipping', 'tax', 'taxRate', 'projectId', 'projectIds'].some(key => Object.prototype.hasOwnProperty.call(updates, key))) {
        document = synchronizeInvoiceDraftLayout(document, collectEntities<Project>(context.store.projects as any));
    }
    let invoice: Invoice;
    try { invoice = await saveInvoiceDraft(context.store, document, existing, getNow(context)); }
    catch (error) { throw new AgentCommandError('CONFLICT', error instanceof Error ? error.message : 'Unable to save this draft safely.'); }

    return {
        invoice,
        sideEffects: {
            createsInvoice: false,
            marksEntriesBilled: false,
            marksExpensesBilled: false,
            updatesTaskBillingCutoffs: false,
            updatesProjectInvoiceReferences: false,
            advancesInvoiceSequence: false,
        },
    };
}

function runDraftMutation<T>(operation: () => T): T {
    try { return operation(); }
    catch (error) {
        throw new AgentCommandError('CONFLICT', error instanceof Error ? error.message : 'Unable to change this draft safely.');
    }
}

export function deleteInvoiceDraftCommand(context: AgentCommandContext, input: { invoiceId: string; confirmDelete: boolean }) {
    assertReady(context);
    assertPermission(context, 'read');
    assertPermission(context, 'write');
    if (input.confirmDelete !== true) throw new AgentCommandError('INVALID_INPUT', 'Draft deletion requires confirmDelete: true.');
    const invoice = readRequiredEntity<Invoice>(context.store.invoices as any, requireString(input.invoiceId, 'invoiceId'), 'Invoice');
    runDraftMutation(() => deleteInvoiceDraft(context.store, invoice));
    return { invoiceId: invoice.id, deleted: true };
}

export async function refreshInvoiceDraftCommand(context: AgentCommandContext, input: { invoiceId: string; confirmRefresh: boolean; exchangeRates?: Record<string, number> | null }) {
    assertReady(context);
    assertPermission(context, 'read');
    assertPermission(context, 'write');
    if (input.confirmRefresh !== true) throw new AgentCommandError('INVALID_INPUT', 'Refreshing draft work requires confirmRefresh: true.');
    const invoice = readRequiredEntity<Invoice>(context.store.invoices as any, requireString(input.invoiceId, 'invoiceId'), 'Invoice');
    try {
        return { invoice: await refreshInvoiceDraft(context.store, invoice, invoice, input.exchangeRates ?? null, getNow(context)) };
    } catch (error) {
        throw new AgentCommandError('CONFLICT', error instanceof Error ? error.message : 'Unable to refresh this draft safely.');
    }
}

export function finalizeInvoiceCommand(
    context: AgentCommandContext,
    input: FinalizeInvoiceInput
): Promise<FinalizedInvoiceResult> {
    assertReady(context);
    assertPermission(context, 'read');
    assertPermission(context, 'write');
    assertPermission(context, 'billing');

    return withIdempotency(context, input.idempotencyKey, async () => {
        if (input.confirmFinalize !== true) {
            throw new AgentCommandError('INVALID_INPUT', 'Invoice finalization requires confirmFinalize: true.');
        }

        const invoiceId = requireString(input.invoiceId, 'invoiceId');
        const persistedOperation = input.idempotencyKey
            ? readEntity<InvoiceBillingOperation>(context.store.invoiceBillingOperations.get(input.idempotencyKey))
            : null;
        const replayedOperation = isInvoiceBillingOperation(persistedOperation) ? persistedOperation : null;

        if (persistedOperation && !replayedOperation) {
            throw new AgentCommandError('CONFLICT', 'The persisted billing operation is invalid and cannot be replayed safely.', {
                idempotencyKey: input.idempotencyKey,
            });
        }

        if (replayedOperation) {
            if (replayedOperation.kind !== 'finalize' || replayedOperation.invoiceId !== invoiceId) {
                throw new AgentCommandError('CONFLICT', 'The idempotency key belongs to a different billing operation.', {
                    idempotencyKey: input.idempotencyKey,
                });
            }

            await context.store.reconcileInvoiceBillingOperations({ includeCompleted: true });
            const replayedInvoice = readRequiredEntity<Invoice>(context.store.invoices as any, invoiceId, 'Invoice');

            return {
                invoice: replayedInvoice,
                billedEntryCount: replayedOperation.application.billedEntryCount,
                billedExpenseCount: replayedOperation.application.billedExpenseCount,
                updatedTaskCount: replayedOperation.application.updatedTaskCount,
                updatedProjectInvoiceReferences: replayedOperation.application.updatedProjectInvoiceReferences,
                advancedInvoiceSequence: replayedOperation.application.advancedInvoiceSequence,
            };
        }

        await context.store.loadArchivedInvoices();
        const { invoice } = resolveInvoiceMapAndRecord(context, invoiceId);

        if (invoice.status !== 'draft') {
            throw new AgentCommandError('CONFLICT', 'Only draft invoices can be finalized by an agent.', {
                invoiceId,
                status: invoice.status,
            });
        }

        const finalizedAt = input.finalizedAt ?? getNow(context);
        let result;
        try {
            result = await finalizeSavedInvoice(context.store, invoice, invoice, input.idempotencyKey || getId(context), finalizedAt);
        } catch (error) {
            throw new AgentCommandError('CONFLICT', 'Unable to finalize this invoice safely.', {
                invoiceId, reason: error instanceof Error ? error.message : 'Finalization failed.',
            });
        }
        const finalizedInvoice = result.invoice;
        const finalizationApplication = result.application;

        return {
            invoice: finalizedInvoice,
            billedEntryCount: finalizationApplication.billedEntryCount,
            billedExpenseCount: finalizationApplication.billedExpenseCount,
            updatedTaskCount: finalizationApplication.updatedTaskCount,
            updatedProjectInvoiceReferences: finalizationApplication.updatedProjectInvoiceReferences,
            advancedInvoiceSequence: finalizationApplication.advancedInvoiceSequence,
        };
    });
}

function resolveInvoiceMapAndRecord(context: AgentCommandContext, invoiceId: string): { map: any; invoice: Invoice } {
    if (context.store.invoices.has(invoiceId)) {
        return {
            map: context.store.invoices as any,
            invoice: readRequiredEntity<Invoice>(context.store.invoices as any, invoiceId, 'Invoice'),
        };
    }

    if (context.store.archivedInvoicesSync?.has(invoiceId)) {
        return {
            map: context.store.archivedInvoicesSync as any,
            invoice: readRequiredEntity<Invoice>(context.store.archivedInvoicesSync as any, invoiceId, 'Invoice'),
        };
    }

    readRequiredEntity<Invoice>(context.store.invoices as any, invoiceId, 'Invoice');
    throw new AgentCommandError('NOT_FOUND', `Invoice ${invoiceId} not found.`, { id: invoiceId });
}

export function markInvoicePaidCommand(
    context: AgentCommandContext,
    input: MarkInvoicePaidInput
): MarkInvoicePaidResult {
    assertReady(context);
    assertPermission(context, 'read');
    assertPermission(context, 'write');
    assertPermission(context, 'billing');

    return withIdempotency(context, input.idempotencyKey, () => {
        if (input.confirmPaid !== true) {
            throw new AgentCommandError('INVALID_INPUT', 'Marking an invoice paid requires confirmPaid: true.');
        }

        const invoiceId = requireString(input.invoiceId, 'invoiceId');
        const { map, invoice } = resolveInvoiceMapAndRecord(context, invoiceId);
        if (isInvoiceCanceled(invoice)) {
            throw new AgentCommandError('CONFLICT', 'Canceled invoices cannot be marked paid.', {
                invoiceId,
            });
        }
        if (invoice.status === 'draft') {
            throw new AgentCommandError('CONFLICT', 'Draft invoices must be finalized before they can be marked paid.', {
                invoiceId,
            });
        }
        const paidAt = input.paidAt ?? getNow(context);
        const preferredCurrency = normalizeCurrencyCode(
            typeof context.store.preferences?.get('currency') === 'string'
                ? context.store.preferences.get('currency') as string
                : undefined
        );
        const invoiceCurrency = normalizeCurrencyCode(invoice.currency || preferredCurrency);

        if (invoiceCurrency !== preferredCurrency && !input.exchangeRates) {
            throw new AgentCommandError('INVALID_INPUT', 'exchangeRates are required to mark a cross-currency invoice paid.', {
                invoiceCurrency,
                preferredCurrency,
            });
        }

        const paymentCurrencySnapshot = createInvoicePaymentCurrencySnapshot({
            invoice,
            preferredCurrency,
            exchangeRates: input.exchangeRates ?? null,
            capturedAt: paidAt,
        }) ?? undefined;
        const updatedInvoice = updateValidatedEntity<Invoice>(map, 'invoices', invoice.id, buildMarkInvoicePaidUpdates({
            paidAt,
            paymentCurrencySnapshot,
            updatedAt: paidAt,
        }), `agent mark invoice paid ${invoice.id}`);

        return {
            invoice: updatedInvoice,
            paymentCurrencySnapshotStored: Boolean(paymentCurrencySnapshot),
        };
    });
}

export function markInvoiceUnpaidCommand(
    context: AgentCommandContext,
    input: MarkInvoiceUnpaidInput
): MarkInvoiceUnpaidResult {
    assertReady(context);
    assertPermission(context, 'read');
    assertPermission(context, 'write');
    assertPermission(context, 'billing');

    return withIdempotency(context, input.idempotencyKey, () => {
        if (input.confirmUnpaid !== true) {
            throw new AgentCommandError('INVALID_INPUT', 'Marking an invoice unpaid requires confirmUnpaid: true.');
        }

        const invoiceId = requireString(input.invoiceId, 'invoiceId');
        const { map, invoice } = resolveInvoiceMapAndRecord(context, invoiceId);
        if (isInvoiceCanceled(invoice)) {
            throw new AgentCommandError('CONFLICT', 'Canceled invoices cannot be marked unpaid.', {
                invoiceId,
            });
        }
        if (!isInvoicePaid(invoice)) {
            throw new AgentCommandError('CONFLICT', 'Only paid invoices can be marked as unpaid.', {
                invoiceId,
            });
        }
        const updatedAt = getNow(context);
        const referenceAt = typeof input.referenceAt === 'number' && Number.isFinite(input.referenceAt)
            ? input.referenceAt
            : updatedAt;
        const unpaidUpdates = buildMarkInvoiceUnpaidUpdates({
            invoice,
            referenceAt,
            updatedAt,
        });
        let updatedInvoice: Invoice;
        if (map !== (context.store.invoices as any)) {
            updatedInvoice = validateCollectionEntity<Invoice>(
                'invoices',
                {
                    ...invoice,
                    ...unpaidUpdates,
                    paymentCurrencySnapshot: undefined,
                    _archiveTransition: undefined,
                } as unknown as Record<string, unknown>,
                `agent unarchive unpaid invoice ${invoice.id}`
            );
            context.store.coreDoc.transact(() => {
                (context.store.invoices as any).set(invoice.id, objectToYMap(updatedInvoice as unknown as Record<string, unknown>));
            });
            const archivedDoc = (map as any).doc;
            if (archivedDoc && typeof archivedDoc.transact === 'function') {
                archivedDoc.transact(() => {
                    map.delete(invoice.id);
                });
            } else {
                map.delete(invoice.id);
            }
        } else {
            updatedInvoice = updateValidatedEntity<Invoice>(map, 'invoices', invoice.id, unpaidUpdates, `agent mark invoice unpaid ${invoice.id}`);
        }

        return {
            invoice: updatedInvoice,
            paymentCurrencySnapshotCleared: Boolean(invoice.paymentCurrencySnapshot),
        };
    });
}

export function cancelInvoiceCommand(
    context: AgentCommandContext,
    input: CancelInvoiceInput
): Promise<InvoiceCancellationResult> {
    assertReady(context);
    assertPermission(context, 'read');
    assertPermission(context, 'write');
    assertPermission(context, 'billing');

    return withIdempotency(context, input.idempotencyKey, async () => {
        if (input.confirmCancel !== true) {
            throw new AgentCommandError('INVALID_INPUT', 'Invoice cancellation requires confirmCancel: true.');
        }

        const invoiceId = requireString(input.invoiceId, 'invoiceId');
        let cancellationReason: string;

        try {
            cancellationReason = normalizeInvoiceCancellationReason(input.reason);
        } catch (error) {
            throw new AgentCommandError('INVALID_INPUT', error instanceof Error ? error.message : 'Invalid cancellation reason.');
        }

        if (input.canceledAt !== undefined && (!Number.isFinite(input.canceledAt) || input.canceledAt <= 0)) {
            throw new AgentCommandError('INVALID_INPUT', 'canceledAt must be a finite positive timestamp.');
        }

        const persistedOperation = input.idempotencyKey
            ? readEntity<InvoiceBillingOperation>(context.store.invoiceBillingOperations.get(input.idempotencyKey))
            : null;
        const replayedOperation = isInvoiceBillingOperation(persistedOperation) ? persistedOperation : null;

        if (persistedOperation && !replayedOperation) {
            throw new AgentCommandError('CONFLICT', 'The persisted billing operation is invalid and cannot be replayed safely.', {
                idempotencyKey: input.idempotencyKey,
            });
        }

        if (replayedOperation) {
            if (replayedOperation.kind !== 'cancel' || replayedOperation.invoiceId !== invoiceId) {
                throw new AgentCommandError('CONFLICT', 'The idempotency key belongs to a different billing operation.', {
                    idempotencyKey: input.idempotencyKey,
                });
            }

            const expectedConfirmation = replayedOperation.invoice.invoiceNumber || '';

            if (input.confirmationText !== expectedConfirmation) {
                throw new AgentCommandError(
                    'INVALID_INPUT',
                    `confirmationText must exactly match invoice number ${expectedConfirmation}.`,
                    { invoiceId }
                );
            }

            if (
                cancellationReason !== replayedOperation.desiredInvoice.cancellationReason
                || (input.canceledAt !== undefined && input.canceledAt !== replayedOperation.desiredInvoice.canceledAt)
            ) {
                throw new AgentCommandError('CONFLICT', 'The idempotency key belongs to a cancellation with different input.', {
                    idempotencyKey: input.idempotencyKey,
                });
            }

            const replay = await context.store.commitInvoiceCancellation({
                operationId: replayedOperation.operationId,
                invoice: replayedOperation.invoice,
                desiredInvoice: replayedOperation.desiredInvoice,
                application: replayedOperation.application,
                createdAt: replayedOperation.createdAt,
            });

            return buildInvoiceCancellationResult({
                desiredInvoice: replay.invoice,
                application: replay.operation.application,
                alreadyApplied: replay.alreadyApplied,
            });
        }

        await context.store.loadArchivedInvoices();
        const { invoice } = resolveInvoiceMapAndRecord(context, invoiceId);
        const expectedConfirmation = invoice.invoiceNumber || '';

        if (input.confirmationText !== expectedConfirmation) {
            throw new AgentCommandError(
                'INVALID_INPUT',
                `confirmationText must exactly match invoice number ${expectedConfirmation}.`,
                { invoiceId }
            );
        }

        const blockReason = getInvoiceCancellationBlockReason(invoice);

        if (blockReason) {
            throw new AgentCommandError('CONFLICT', blockReason, { invoiceId });
        }

        const canceledAt = input.canceledAt ?? getNow(context);
        let taskMaps: Array<any>;
        let expenseMaps: Array<any>;
        let entryMaps: Array<any>;

        try {
            [taskMaps, expenseMaps, entryMaps] = await Promise.all([
                collectTaskMapsForInvoiceFinalization(context),
                collectExpenseMapsForInvoiceFinalization(context),
                collectEntryMapsForInvoiceFinalization(context),
            ]);
        } catch {
            throw new AgentCommandError('UNAVAILABLE', 'Unable to load complete invoice source history for safe cancellation.', {
                invoiceId,
                retryable: true,
            });
        }

        const entries = entryMaps.flatMap((entryMap) => collectValidatedEntities<TimeEntry>(
            'timeEntries',
            entryMap as any,
            'agent invoice cancellation time entries'
        ));
        const tasks = taskMaps.flatMap((taskMap) => collectEntities<Task>(taskMap as any));
        const expenses = expenseMaps.flatMap((expenseMap) => collectEntities<Expense>(expenseMap as any));
        const cancellation = buildInvoiceCancellationApplication({
            invoice,
            entries,
            expenses,
            tasks,
            projects: collectEntities<Project>(context.store.projects as any),
            reason: cancellationReason,
            canceledAt,
        });

        try {
            const committed = await context.store.commitInvoiceCancellation({
                operationId: input.idempotencyKey || getId(context),
                invoice,
                desiredInvoice: cancellation.desiredInvoice,
                application: cancellation.application,
                createdAt: canceledAt,
            });

            return buildInvoiceCancellationResult({
                desiredInvoice: committed.invoice,
                application: committed.operation.application,
                alreadyApplied: committed.alreadyApplied,
            });
        } catch (error) {
            const reason = error instanceof Error ? error.message : 'cancellation commit failed';
            const currentInvoice = readEntity<Invoice>(context.store.invoices.get(invoiceId));

            if (!currentInvoice) {
                throw new AgentCommandError('NOT_FOUND', 'Invoice not found.', { invoiceId });
            }

            const currentBlockReason = getInvoiceCancellationBlockReason(currentInvoice);

            if (currentBlockReason) {
                throw new AgentCommandError('CONFLICT', currentBlockReason, { invoiceId });
            }

            if (/conflict/i.test(reason)) {
                throw new AgentCommandError('CONFLICT', 'Invoice cancellation conflicts with another billing operation.', {
                    invoiceId,
                });
            }

            throw new AgentCommandError('UNAVAILABLE', 'Invoice cancellation could not be completed safely.', {
                invoiceId,
                retryable: true,
            });
        }
    });
}

export function undoLatestInvoiceCommand(
    context: AgentCommandContext,
    input: UndoLatestInvoiceInput
): Promise<UndoLatestInvoiceResult> {
    assertReady(context);
    assertPermission(context, 'read');
    assertPermission(context, 'write');
    assertPermission(context, 'billing');

    return withIdempotency(context, input.idempotencyKey, async () => {
        if (input.confirmUndo !== true) {
            throw new AgentCommandError('INVALID_INPUT', 'Undoing an invoice requires confirmUndo: true.');
        }

        const invoiceId = requireString(input.invoiceId, 'invoiceId');
        const persistedOperation = input.idempotencyKey
            ? readEntity<InvoiceBillingOperation>(context.store.invoiceBillingOperations.get(input.idempotencyKey))
            : null;
        const replayedOperation = isInvoiceBillingOperation(persistedOperation) ? persistedOperation : null;

        if (persistedOperation && !replayedOperation) {
            throw new AgentCommandError('CONFLICT', 'The persisted billing operation is invalid and cannot be replayed safely.', {
                idempotencyKey: input.idempotencyKey,
            });
        }

        if (replayedOperation) {
            if (replayedOperation.kind !== 'undo' || replayedOperation.invoiceId !== invoiceId) {
                throw new AgentCommandError('CONFLICT', 'The idempotency key belongs to a different billing operation.', {
                    idempotencyKey: input.idempotencyKey,
                });
            }

            const expectedReplayConfirmation = replayedOperation.invoice.invoiceNumber || '';
            if (input.confirmationText?.trim() !== expectedReplayConfirmation) {
                throw new AgentCommandError(
                    'INVALID_INPUT',
                    `confirmationText must match invoice number ${expectedReplayConfirmation}.`,
                    { invoiceId }
                );
            }

            await context.store.reconcileInvoiceBillingOperations({ includeCompleted: true });

            return {
                invoiceNumber: replayedOperation.invoice.invoiceNumber || invoiceId,
                clearedTimeEntryCount: replayedOperation.application.clearedTimeEntryCount,
                deletedAdjustmentCount: replayedOperation.application.deletedAdjustmentCount,
                unbilledExpenseCount: replayedOperation.application.unbilledExpenseCount,
                rewoundSequence: replayedOperation.application.rewoundSequence,
            };
        }

        await context.store.loadArchivedInvoices();
        const { invoice } = resolveInvoiceMapAndRecord(context, invoiceId);
        const expectedConfirmation = invoice.invoiceNumber || '';

        if (input.confirmationText?.trim() !== expectedConfirmation) {
            throw new AgentCommandError('INVALID_INPUT', `confirmationText must match invoice number ${expectedConfirmation}.`, {
                invoiceId,
            });
        }

        const activeInvoices = collectValidatedEntities<Invoice>('invoices', context.store.invoices as any, 'agent invoice undo invoices');
        const blockReason = getInvoiceUndoBlockReason(invoice, activeInvoices);

        if (blockReason) {
            throw new AgentCommandError('CONFLICT', blockReason, { invoiceId });
        }

        const undoneAt = input.undoneAt ?? getNow(context);
        const taskMaps = await collectTaskMapsForInvoiceFinalization(context);
        const expenseMaps = await collectExpenseMapsForInvoiceFinalization(context);
        const entryMaps = await collectEntryMapsForInvoiceFinalization(context);
        const entries = entryMaps
            .flatMap((entryMap) => collectValidatedEntities<TimeEntry>('timeEntries', entryMap as any, 'agent invoice undo time entries'));
        const tasks = taskMaps.flatMap((taskMap) => collectEntities<Task>(taskMap as any));
        const expenses = expenseMaps.flatMap((expenseMap) => collectEntities<Expense>(expenseMap as any));
        const archivedInvoicesMap = await context.store.loadArchivedInvoices();
        const allInvoicesForSequence = [
            ...activeInvoices,
            ...collectValidatedEntities<Invoice>('invoices', archivedInvoicesMap as any, 'agent invoice undo archived invoices'),
        ];
        const template = resolveCurrentInvoiceTemplate(invoice, collectEntities(context.store.invoiceTemplates as any));
        const sequenceRollback = getInvoiceSequenceRollback(invoice, template, allInvoicesForSequence);
        const undoApplication = buildInvoiceUndoApplication({
            invoice,
            invoiceId,
            entries,
            expenses,
            tasks,
            projects: collectEntities(context.store.projects as any),
            sequenceRollback,
            templateId: template?.id,
            undoneAt,
        }).application;

        await context.store.commitInvoiceUndo({
            operationId: input.idempotencyKey || getId(context),
            invoice,
            application: undoApplication,
            createdAt: undoneAt,
        });

        return {
            invoiceNumber: invoice.invoiceNumber || invoiceId,
            clearedTimeEntryCount: undoApplication.clearedTimeEntryCount,
            deletedAdjustmentCount: undoApplication.deletedAdjustmentCount,
            unbilledExpenseCount: undoApplication.unbilledExpenseCount,
            rewoundSequence: undoApplication.rewoundSequence,
        };
    });
}

export async function exportInvoicePdfCommand(
    context: AgentCommandContext,
    input: ExportInvoicePdfInput
): Promise<ExportInvoicePdfResult> {
    assertReady(context);
    assertPermission(context, 'read');
    assertPermission(context, 'export');

    const invoiceId = requireString(input.invoiceId, 'invoiceId');
    await context.store.loadArchivedInvoices();
    const { invoice } = resolveInvoiceMapAndRecord(context, invoiceId);
    const clients = collectValidatedEntities<Client>('clients', context.store.clients as any, 'agent invoice pdf clients');
    const businessBrandAssets = context.store.businessBrandAssets
        ? collectValidatedEntities<BusinessBrandAsset>(
            'businessBrandAssets',
            context.store.businessBrandAssets as any,
            'agent invoice pdf business brand assets'
        )
        : [];
    const { generatePDF, getCurrentInvoiceHtmlContent } = await import('@/utils/pdfUtils');
    const htmlContent = getCurrentInvoiceHtmlContent(invoice as any, clients as any, businessBrandAssets as any);
    const filename = getInvoicePdfFilename(invoice, input.filename);

    await generatePDF(htmlContent, filename);

    return {
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        filename,
        downloadStarted: true,
    };
}

function getInvoicePdfFilename(invoice: Invoice, filename?: string): string {
    const trimmed = typeof filename === 'string' ? filename.trim() : '';

    if (trimmed) {
        return trimmed.toLowerCase().endsWith('.pdf') ? trimmed : `${trimmed}.pdf`;
    }

    return `${invoice.status === 'draft' ? 'draft' : 'invoice'}-${invoice.invoiceNumber}.pdf`;
}

function buildProjectQuoteDocument(
    context: AgentCommandContext,
    input: ProjectQuoteInput
): Invoice & Record<string, unknown> {
    const projectId = requireString(input.projectId, 'projectId');
    const project = readRequiredEntity<Project>(context.store.projects as any, projectId, 'Project');
    const clients = collectValidatedEntities<Client>('clients', context.store.clients as any, 'agent project quote clients');
    const tasks = collectValidatedEntities<Task>('tasks', context.store.tasks as any, 'agent project quote tasks');
    const businessInfos = collectValidatedEntities<BusinessInfo>('businessInfos', context.store.businessInfos as any, 'agent project quote business infos');
    const paymentMethods = collectValidatedEntities<PaymentMethod>('paymentMethods', context.store.paymentMethods as any, 'agent project quote payment methods');
    const invoiceTemplates = collectValidatedEntities<InvoiceTemplate>('invoiceTemplates', context.store.invoiceTemplates as any, 'agent project quote templates');
    const client = input.clientId
        ? readRequiredEntity<Client>(context.store.clients as any, input.clientId, 'Client')
        : null;
    const businessInfo = input.businessInfoId
        ? readRequiredEntity<BusinessInfo>(context.store.businessInfos as any, input.businessInfoId, 'Business info')
        : null;
    const paymentMethod = input.paymentMethodId
        ? readRequiredEntity<PaymentMethod>(context.store.paymentMethods as any, input.paymentMethodId, 'Payment method')
        : null;
    const template = input.invoiceTemplateId
        ? readRequiredEntity<InvoiceTemplate>(context.store.invoiceTemplates as any, input.invoiceTemplateId, 'Invoice template')
        : null;
    const now = getNow(context);
    const quoteDate = input.quoteDate || toStorageDate(new Date(now));
    const quoteTimestamp = input.quoteTimestamp || getQuoteNumberTimestamp(new Date(now));

    try {
        const quote = buildQuoteDocumentData({
            project,
            tasks,
            clients,
            businessInfos,
            paymentMethods,
            invoiceTemplates,
            client,
            businessInfo,
            paymentMethod,
            template,
            note: input.note,
            quoteTasks: input.quoteTasks ? normalizeProjectQuoteTasks(input.quoteTasks, 'quoteTasks') : undefined,
            additionalTasks: input.additionalTasks ? normalizeProjectQuoteTasks(input.additionalTasks, 'additionalTasks') : undefined,
            quoteDate,
            quoteTimestamp,
            preferredCurrency: context.store.preferences.get('currency') as string | undefined,
        }) as Record<string, unknown>;
        const clientId = requireString(quote.clientId, 'quote.clientId');
        const invoiceNumber = requireString(quote.invoiceNumber, 'quote.invoiceNumber');

        return {
            ...quote,
            id: `QUOTE-${project.id}-${invoiceNumber}`,
            projectId: project.id,
            projectIds: [project.id],
            clientId,
            invoiceNumber,
            date: requireString(quote.date, 'quote.date'),
            dueDate: null,
            status: 'sent',
            items: [],
            subtotal: typeof quote.subtotal === 'number' ? quote.subtotal : 0,
            total: typeof quote.total === 'number' ? quote.total : 0,
            notes: typeof quote.note === 'string' ? quote.note : undefined,
            createdAt: now,
            updatedAt: now,
        } as Invoice & Record<string, unknown>;
    } catch (error) {
        if (error instanceof AgentCommandError) {
            throw error;
        }

        throw new AgentCommandError('INVALID_INPUT', error instanceof Error ? error.message : 'Unable to prepare project quote.', {
            projectId,
        });
    }
}

function normalizeProjectQuoteTasks(tasks: ProjectQuoteTaskInput[], field: string): ProjectQuoteTaskInput[] {
    if (!Array.isArray(tasks)) {
        throw new AgentCommandError('INVALID_INPUT', `${field} must be an array.`, { field });
    }

    return tasks.map((task, index) => {
        if (!task || typeof task !== 'object') {
            throw new AgentCommandError('INVALID_INPUT', `${field}[${index}] must be an object.`, { field: `${field}[${index}]` });
        }

        return {
            id: typeof task.id === 'string' && task.id.trim() ? task.id : undefined,
            title: requireString(task.title, `${field}[${index}].title`),
            hours: finiteOptionalNumber(task.hours, `${field}[${index}].hours`),
            hourlyRate: finiteOptionalNumber(task.hourlyRate, `${field}[${index}].hourlyRate`),
            flatRate: finiteOptionalNumber(task.flatRate, `${field}[${index}].flatRate`),
            quantity: finiteOptionalNumber(task.quantity, `${field}[${index}].quantity`),
            useFlatRate: task.useFlatRate === true,
            parentTaskId: typeof task.parentTaskId === 'string' ? task.parentTaskId : null,
        };
    });
}

function finiteOptionalNumber(value: unknown, field: string): number | undefined {
    if (value === undefined || value === null || value === '') {
        return undefined;
    }

    const numberValue = Number(value);

    if (!Number.isFinite(numberValue)) {
        throw new AgentCommandError('INVALID_INPUT', `${field} must be a number.`, { field });
    }

    return numberValue;
}

function getProjectQuotePdfFilename(quote: Record<string, unknown>, filename?: string): string {
    const trimmed = typeof filename === 'string' ? filename.trim() : '';

    if (trimmed) {
        return trimmed.toLowerCase().endsWith('.pdf') ? trimmed : `${trimmed}.pdf`;
    }

    const project = quote.project && typeof quote.project === 'object' ? quote.project as { title?: unknown } : null;
    const title = typeof project?.title === 'string' ? project.title : 'quote';
    const date = typeof quote.date === 'string' ? quote.date : toStorageDate(new Date());

    return getQuoteDownloadFilename(title, date);
}

export function previewProjectQuoteCommand(
    context: AgentCommandContext,
    input: ProjectQuoteInput
): ProjectQuotePreviewResult {
    assertReady(context);
    assertPermission(context, 'read');

    const quote = buildProjectQuoteDocument(context, input);

    return {
        projectId: quote.projectId,
        quote,
        sideEffects: {
            createsInvoice: false,
            marksEntriesBilled: false,
            marksExpensesBilled: false,
            updatesTaskBillingCutoffs: false,
            updatesProjectInvoiceReferences: false,
            advancesInvoiceSequence: false,
        },
    };
}

export async function exportProjectQuotePdfCommand(
    context: AgentCommandContext,
    input: ExportProjectQuotePdfInput
): Promise<ExportProjectQuotePdfResult> {
    assertReady(context);
    assertPermission(context, 'read');
    assertPermission(context, 'export');

    const quote = buildProjectQuoteDocument(context, input);
    const clients = collectValidatedEntities<Client>('clients', context.store.clients as any, 'agent project quote pdf clients');
    const businessBrandAssets = context.store.businessBrandAssets
        ? collectValidatedEntities<BusinessBrandAsset>(
            'businessBrandAssets',
            context.store.businessBrandAssets as any,
            'agent project quote pdf business brand assets'
        )
        : [];
    const { generatePDF, getCurrentInvoiceHtmlContent } = await import('@/utils/pdfUtils');
    const htmlContent = getCurrentInvoiceHtmlContent(quote as any, clients as any, businessBrandAssets as any);
    const filename = getProjectQuotePdfFilename(quote, input.filename);

    await generatePDF(htmlContent, filename);

    return {
        projectId: quote.projectId,
        quoteId: quote.id,
        quoteNumber: quote.invoiceNumber,
        filename,
        downloadStarted: true,
    };
}

export function previewProjectQuoteEmailCommand(
    context: AgentCommandContext,
    input: PreviewProjectQuoteEmailInput
): InvoiceEmailDraft {
    assertReady(context);
    assertPermission(context, 'read');

    const quote = buildProjectQuoteDocument(context, input);

    return buildProjectQuoteEmailDraft(context, quote, input);
}

export function sendProjectQuoteEmailCommand(
    context: AgentCommandContext,
    input: SendProjectQuoteEmailInput
): Promise<SendProjectQuoteEmailResult> {
    assertReady(context);
    assertPermission(context, 'read');
    assertPermission(context, 'email');

    return withIdempotency<Promise<SendProjectQuoteEmailResult>>(context, input.idempotencyKey, async () => {
        if (input.confirmSend !== true) {
            throw new AgentCommandError('INVALID_INPUT', 'Sending a project quote email requires confirmSend: true.');
        }

        const sessionId = typeof context.hostedServiceSessionId === 'string'
            ? context.hostedServiceSessionId.trim()
            : (typeof context.driveSessionId === 'string' ? context.driveSessionId.trim() : '');

        if (!sessionId) {
            throw new AgentCommandError('UNAVAILABLE', 'A cloud provider must be connected before sending quote email.');
        }
        assertAgentHostedEmailEntitlement(context);

        const quote = buildProjectQuoteDocument(context, input);
        const draft = buildProjectQuoteEmailDraft(context, quote, input);

        if (!draft.to.trim()) {
            throw new AgentCommandError('INVALID_INPUT', 'Recipient email is required.');
        }

        if (!draft.subject.trim()) {
            throw new AgentCommandError('INVALID_INPUT', 'Subject is required.');
        }

        if (draft.forwardToSelf && !draft.forwardTo) {
            throw new AgentCommandError('INVALID_INPUT', 'Reply-To or business email is required when forwarding a copy.');
        }

        const clients = collectValidatedEntities<Client>('clients', context.store.clients as any, 'agent project quote email clients');
        const businessBrandAssets = context.store.businessBrandAssets
            ? collectValidatedEntities<BusinessBrandAsset>(
                'businessBrandAssets',
                context.store.businessBrandAssets as any,
                'agent project quote email business brand assets'
            )
            : [];
        const { getCurrentInvoiceHtmlContent, generatePDFBase64 } = await import('@/utils/pdfUtils');
        const { isEmailSendError, sendInvoiceEmail } = await import('@/utils/emailService');
        const billingLifecycle = billingLifecycleForAgent(context);
        const htmlContent = getCurrentInvoiceHtmlContent(quote as any, clients as any, businessBrandAssets as any);
        const pdfBase64 = await generatePDFBase64(htmlContent);
        let result;
        try {
            result = await sendInvoiceEmail({
                sessionId,
                invoiceId: quote.id,
                invoiceNumber: quote.invoiceNumber,
                to: draft.to,
                forwardTo: draft.forwardTo || undefined,
                fromName: draft.fromName || undefined,
                subject: draft.subject,
                bodyText: draft.body,
                replyTo: draft.replyTo || undefined,
                pdfBase64,
                sendType: 'quote',
                attachmentTitle: draft.attachmentTitle,
                documentSnapshot: quote,
                billingLifecycle,
                idempotencyKey: input.idempotencyKey,
            });
        } catch (error) {
            if (!isEmailSendError(error)) throw error;
            throw mapHostedEmailErrorForAgent(error);
        }

        if (result.attemptId && billingLifecycle) {
            const { markEmailAttemptMetadataApplied } = await import('@/utils/emailAttemptStorage');
            const applied = await markEmailAttemptMetadataApplied(result.attemptId, billingLifecycle);
            if (!applied) {
                throw new AgentCommandError(
                    'UNAVAILABLE',
                    'Delivery was accepted, but TaskTime could not finish saving its local confirmation.',
                    {
                        attemptId: result.attemptId,
                        recoveryCommand: 'get_email_send_status',
                        retrySafe: true,
                    },
                );
            }
        }

        return {
            projectId: quote.projectId,
            quoteId: quote.id,
            quoteNumber: quote.invoiceNumber,
            sendType: 'quote',
            to: draft.to,
            forwarded: typeof result.forwarded === 'boolean' ? result.forwarded : null,
            remaining: typeof result.remaining === 'number' ? result.remaining : null,
            updatedInvoice: false,
            sentAt: null,
        };
    });
}

export function previewInvoiceEmailCommand(
    context: AgentCommandContext,
    input: PreviewInvoiceEmailInput
): InvoiceEmailDraft {
    assertReady(context);
    assertPermission(context, 'read');

    const invoiceId = requireString(input.invoiceId, 'invoiceId');
    const { invoice } = resolveInvoiceMapAndRecord(context, invoiceId);

    return buildInvoiceEmailDraft(context, invoice, input);
}

export async function getEmailSendStatusCommand(
    context: AgentCommandContext,
    input: GetEmailSendStatusInput,
) {
    assertReady(context);
    assertPermission(context, 'read');
    assertPermission(context, 'email');
    const sessionId = typeof context.hostedServiceSessionId === 'string'
        ? context.hostedServiceSessionId.trim()
        : (typeof context.driveSessionId === 'string' ? context.driveSessionId.trim() : '');
    const lifecycle = billingLifecycleForAgent(context);
    if (!sessionId || !lifecycle) {
        throw new AgentCommandError(
            'UNAVAILABLE',
            'Confirm the active cloud account before checking hosted email delivery.',
        );
    }
    const attemptId = requireString(input.attemptId, 'attemptId');
    const { checkEmailAttemptStatus } = await import('@/utils/emailService');
    return checkEmailAttemptStatus({ sessionId, billingLifecycle: lifecycle, attemptId });
}

export function sendInvoiceEmailCommand(
    context: AgentCommandContext,
    input: SendInvoiceEmailInput
): Promise<SendInvoiceEmailResult> {
    assertReady(context);
    assertPermission(context, 'read');
    assertPermission(context, 'write');
    assertPermission(context, 'email');

    return withIdempotency(context, input.idempotencyKey, async () => {
        if (input.confirmSend !== true) {
            throw new AgentCommandError('INVALID_INPUT', 'Sending an invoice email requires confirmSend: true.');
        }

        const sessionId = typeof context.hostedServiceSessionId === 'string'
            ? context.hostedServiceSessionId.trim()
            : (typeof context.driveSessionId === 'string' ? context.driveSessionId.trim() : '');

        if (!sessionId) {
            throw new AgentCommandError('UNAVAILABLE', 'A cloud provider must be connected before sending invoice email.');
        }
        assertAgentHostedEmailEntitlement(context);

        const invoiceId = requireString(input.invoiceId, 'invoiceId');
        await context.store.loadArchivedInvoices();
        const { invoice } = resolveInvoiceMapAndRecord(context, invoiceId);
        if (isInvoiceCanceled(invoice)) {
            throw new AgentCommandError('CONFLICT', 'Canceled invoices cannot be sent by email.', {
                invoiceId,
            });
        }
        const draft = buildInvoiceEmailDraft(context, invoice, input);

        if (draft.sendType !== 'quote' && invoice.status === 'draft') {
            throw new AgentCommandError('CONFLICT', 'Draft invoices must be finalized before they can be emailed.', {
                invoiceId,
            });
        }

        if (!draft.to.trim()) {
            throw new AgentCommandError('INVALID_INPUT', 'Recipient email is required.');
        }

        if (!draft.subject.trim()) {
            throw new AgentCommandError('INVALID_INPUT', 'Subject is required.');
        }

        if (draft.forwardToSelf && !draft.forwardTo) {
            throw new AgentCommandError('INVALID_INPUT', 'Reply-To or business email is required when forwarding a copy.');
        }

        const clients = collectValidatedEntities<Client>('clients', context.store.clients as any, 'agent invoice email clients');
        const businessBrandAssets = context.store.businessBrandAssets
            ? collectValidatedEntities<BusinessBrandAsset>(
                'businessBrandAssets',
                context.store.businessBrandAssets as any,
                'agent invoice email business brand assets'
            )
            : [];
        const { getCurrentInvoiceHtmlContent, generatePDFBase64 } = await import('@/utils/pdfUtils');
        const { isEmailSendError, sendInvoiceEmail } = await import('@/utils/emailService');
        const billingLifecycle = billingLifecycleForAgent(context);
        const renderInvoice = (candidate: Invoice) => getCurrentInvoiceHtmlContent(candidate as any, clients as any, businessBrandAssets as any);
        const htmlContent = renderInvoice(invoice);
        const pdfBase64 = await generatePDFBase64(htmlContent);
        let result;
        try {
            result = await sendInvoiceEmail({
                sessionId,
                invoiceId: invoice.id || invoice.projectId || invoice.invoiceNumber,
                invoiceNumber: invoice.invoiceNumber,
                to: draft.to,
                forwardTo: draft.forwardTo || undefined,
                fromName: draft.fromName || undefined,
                subject: draft.subject,
                bodyText: draft.body,
                replyTo: draft.replyTo || undefined,
                pdfBase64,
                sendType: draft.sendType,
                attachmentTitle: draft.attachmentTitle,
                documentSnapshot: invoice,
                matchesAttachment: candidate => renderInvoice(candidate) === htmlContent,
                billingLifecycle,
                idempotencyKey: input.idempotencyKey,
            });
        } catch (error) {
            if (!isEmailSendError(error)) throw error;
            if (error.type === 'pending' && error.primaryAcceptedAt && draft.sendType !== 'quote') {
                const acceptedAt = Date.parse(error.primaryAcceptedAt);
                const currentInvoice = readEntity<Invoice>(context.store.invoices.get(invoice.id));
                if (Number.isFinite(acceptedAt) && currentInvoice && !isInvoiceCanceled(currentInvoice)) {
                    try {
                        const validation = billingLifecycle
                            ? await (await import('@/utils/emailAttemptStorage'))
                                .validateBoundEmailAttemptDocumentSnapshot(
                                    error.attemptId,
                                    billingLifecycle,
                                    currentInvoice,
                                )
                            : 'unverifiable';
                        if (validation === 'match') {
                            updateValidatedEntity<Invoice>(
                                context.store.invoices as any,
                                'invoices',
                                invoice.id,
                                { sentAt: acceptedAt, sentToEmail: draft.to },
                                'agent reconcile pending invoice email',
                            );
                        }
                    } catch {
                        // The lifecycle-bound attempt remains unreconciled for a later safe status pass.
                    }
                }
            }
            throw mapHostedEmailErrorForAgent(error);
        }
        const providerAcceptedAt = parseHostedEmailAcceptedAt(
            result.primaryAcceptedAt,
            BILLING_FEATURES.emailEntitlementEnforcement,
        );
        const sentAt = providerAcceptedAt ?? getNow(context);
        let updatedInvoice = false;
        let status = invoice.status;
        let invoiceApplication = 'not-required';

        if (draft.sendType !== 'quote') {
            const currentInvoice = readEntity<Invoice>(context.store.invoices.get(invoice.id));
            if (currentInvoice && !isInvoiceCanceled(currentInvoice)) {
                if (result.attemptId && billingLifecycle) {
                    const { validateBoundEmailAttemptDocumentSnapshot } = await import('@/utils/emailAttemptStorage');
                    invoiceApplication = await validateBoundEmailAttemptDocumentSnapshot(
                        result.attemptId,
                        billingLifecycle,
                        currentInvoice,
                    );
                } else {
                    invoiceApplication = BILLING_FEATURES.emailEntitlementEnforcement
                        ? 'unverifiable'
                        : 'match';
                }
                if (invoiceApplication === 'missing' || invoiceApplication === 'unverifiable') {
                    throw new AgentCommandError(
                        'UNAVAILABLE',
                        'Delivery was accepted, but TaskTime could not safely match it to the current invoice.',
                        {
                            ...(result.attemptId ? { attemptId: result.attemptId } : {}),
                            recoveryCommand: 'get_email_send_status',
                            retrySafe: true,
                        },
                    );
                }
                if (invoiceApplication !== 'match') {
                    status = currentInvoice.status;
                } else {
                    const updates: Partial<Invoice> = {
                        sentAt,
                        sentToEmail: draft.to,
                    };

                    updateValidatedEntity<Invoice>(
                        context.store.invoices as any,
                        'invoices',
                        invoice.id,
                        updates,
                        'agent send invoice email'
                    );
                    updatedInvoice = true;
                }
            } else if (currentInvoice) {
                status = currentInvoice.status;
                invoiceApplication = 'mismatch';
            } else {
                invoiceApplication = 'mismatch';
            }
        }

        if (result.attemptId && billingLifecycle) {
            const { markEmailAttemptMetadataApplied } = await import('@/utils/emailAttemptStorage');
            const applied = await markEmailAttemptMetadataApplied(result.attemptId, billingLifecycle);
            if (!applied) {
                throw new AgentCommandError(
                    'UNAVAILABLE',
                    'Delivery was accepted, but TaskTime could not finish saving its local confirmation.',
                    {
                        attemptId: result.attemptId,
                        recoveryCommand: 'get_email_send_status',
                        retrySafe: true,
                    },
                );
            }
        }

        const latestInvoice = readEntity<Invoice>(context.store.invoices.get(invoice.id));

        return {
            invoiceId: invoice.id,
            invoiceNumber: invoice.invoiceNumber,
            sendType: draft.sendType,
            to: draft.to,
            forwarded: typeof result.forwarded === 'boolean' ? result.forwarded : null,
            remaining: typeof result.remaining === 'number' ? result.remaining : null,
            updatedInvoice,
            status: latestInvoice?.status || status,
            sentAt: latestInvoice?.sentAt ?? (updatedInvoice ? sentAt : null),
        };
    });
}

function buildInvoiceEmailDraft(
    context: AgentCommandContext,
    invoice: Invoice,
    input: PreviewInvoiceEmailInput
): InvoiceEmailDraft {
    return resolveInvoiceEmailDraft({
        invoice,
        client: resolveInvoiceClient(context, invoice),
        businessInfo: resolveInvoiceBusinessInfo(context, invoice),
        emailTemplates: collectValidatedEntities<EmailTemplate>('emailTemplates', context.store.emailTemplates as any, 'agent invoice email templates'),
        sendType: normalizeEmailSendType(input.sendType),
        overrides: input,
        preferredCurrency: getAgentPreferredCurrency(context),
    });
}

function buildProjectQuoteEmailDraft(
    context: AgentCommandContext,
    quote: Invoice & Record<string, unknown>,
    input: PreviewProjectQuoteEmailInput
): InvoiceEmailDraft {
    return resolveInvoiceEmailDraft({
        invoice: quote,
        client: resolveInvoiceClient(context, quote),
        businessInfo: resolveInvoiceBusinessInfo(context, quote),
        emailTemplates: collectValidatedEntities<EmailTemplate>('emailTemplates', context.store.emailTemplates as any, 'agent project quote email templates'),
        sendType: 'quote',
        preferredCurrency: getAgentPreferredCurrency(context),
        overrides: {
            ...input,
            templateId: input.emailTemplateId ?? null,
        },
    });
}

function getAgentPreferredCurrency(context: AgentCommandContext): string {
    const value = context.store.preferences.get('currency');
    return normalizeCurrencyCode(typeof value === 'string' ? value : undefined);
}

function normalizeEmailSendType(sendType: EmailSendType | undefined): EmailSendType {
    if (!sendType) {
        return 'invoice';
    }

    if (sendType === 'invoice' || sendType === 'reminder' || sendType === 'quote') {
        return sendType;
    }

    throw new AgentCommandError('INVALID_INPUT', 'sendType must be invoice, reminder, or quote.');
}

function resolveInvoiceClient(context: AgentCommandContext, invoice: Invoice): Client | null {
    return readEntity<Client>(context.store.clients.get(invoice.clientId)) || null;
}

function resolveInvoiceBusinessInfo(context: AgentCommandContext, invoice: Invoice): BusinessInfo | null {
    const embeddedBusinessInfoId = (invoice as any).businessInfo?.id;
    const businessInfoId = invoice.businessInfoId || (typeof embeddedBusinessInfoId === 'string' ? embeddedBusinessInfoId : null);

    if (businessInfoId) {
        const businessInfo = readEntity<BusinessInfo>(context.store.businessInfos.get(businessInfoId));

        if (businessInfo) {
            return businessInfo;
        }
    }

    const businessInfos = collectValidatedEntities<BusinessInfo>('businessInfos', context.store.businessInfos as any, 'agent invoice email business infos');

    return businessInfos.find((businessInfo) => businessInfo.isDefault) || businessInfos[0] || null;
}

async function collectTaskMapsForInvoiceFinalization(context: AgentCommandContext): Promise<Array<any>> {
    const maps = [context.store.tasks].filter(Boolean) as Array<any>;

    if (typeof context.store.loadArchivedTasks === 'function') {
        const archivedMap = await context.store.loadArchivedTasks();
        if (archivedMap && !maps.includes(archivedMap)) {
            maps.push(archivedMap);
        }
    } else if (context.store.archivedTasks && !maps.includes(context.store.archivedTasks)) {
        maps.push(context.store.archivedTasks);
    }

    return maps;
}

async function collectExpenseMapsForInvoiceFinalization(context: AgentCommandContext): Promise<Array<any>> {
    const maps = [context.store.expenses].filter(Boolean) as Array<any>;

    if (typeof context.store.loadArchivedExpenses === 'function') {
        const archivedMap = await context.store.loadArchivedExpenses();
        if (archivedMap && !maps.includes(archivedMap)) {
            maps.push(archivedMap);
        }
    } else if (context.store.archivedExpenses && !maps.includes(context.store.archivedExpenses)) {
        maps.push(context.store.archivedExpenses);
    }

    return maps;
}

async function collectEntryMapsForInvoiceFinalization(context: AgentCommandContext): Promise<Array<any>> {
    const maps = [context.store.activeTimeEntries].filter(Boolean) as Array<any>;
    const getAvailableYears = context.store.getAvailableYears;
    const loadEntriesForYear = context.store.loadEntriesForYear;

    if (typeof getAvailableYears !== 'function' || typeof loadEntriesForYear !== 'function') {
        return maps;
    }

    const years = await getAvailableYears.call(context.store);

    await Promise.all(years.map(async (year: number) => {
        const yearMap = await loadEntriesForYear.call(context.store, year);

        if (yearMap && !maps.includes(yearMap)) {
            maps.push(yearMap);
        }
    }));

    return maps;
}
