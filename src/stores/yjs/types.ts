/**
 * Type definitions for Yjs store entities
 * 
 * These types define the structure of all entities stored in Yjs documents.
 * Note: We don't need createdAt/updatedAt/_syncSeq anymore - Yjs handles
 * conflict resolution internally via vector clocks.
 */

// ============================================================================
// Core Entities
// ============================================================================

export interface Project {
    id: string;
    title: string;
    createdAt?: number;
    updatedAt?: number;
    description?: string;
    notes?: ProjectNotes | null;
    invoiceIds?: string[];
    hourlyRate?: number | null;
    flatRate?: boolean;
    preferredClientId?: string | null;
    isPersonal?: boolean;
    archived?: boolean;
    archivedOnDate?: string | null;
    lastBilledAt?: number | null;
    /** Color tag for visual identification (hex, e.g., "#3B82F6") */
    color?: string | null;
    /** Round timer-created billable time up in these minute increments */
    billableTimeIncrementMinutes?: number | null;
    /** Preferred task view for this project */
    taskView?: 'list' | 'kanban';
    /** Preferred task sort order for this project */
    taskSort?: 'createdAt' | 'lastActive' | 'name' | 'manual';
    /** Quote-stage projects change document/UI mode without creating billing records */
    statusMode?: 'active' | 'quote';
    /** Optional project deadline stored as YYYY-MM-DD */
    deadline?: string | null;
    /** Optional timestamp when the project deadline was marked complete */
    deadlineResolvedAt?: number | null;
    /** Optional project budget or earnings target in project currency */
    budgetAmount?: number | null;
}

export interface TipTapJsonNode {
    type: string;
    attrs?: Record<string, JsonValue> | null;
    content?: TipTapJsonNode[];
    marks?: Array<{
        type: string;
        attrs?: Record<string, JsonValue> | null;
    }>;
    text?: string;
}

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export interface ProjectNotes {
    version: 1;
    type: 'tiptap-json';
    content: TipTapJsonNode;
    plainTextPreview?: string;
    updatedAt: number;
}

/**
 * Durable identity for an entity move between Yjs documents. The metadata is
 * additive so older records remain valid and lets reconciliation finish or
 * undo an interrupted cross-document move after sync replay.
 */
export interface ArchiveTransition {
    operationId: string;
    targetDoc: DocName;
    changedAt: number;
}

export interface Task {
    id: string;
    projectId?: string | null;
    parentTaskId?: string | null;
    title: string;
    note?: string | null;
    completed?: boolean;
    archived?: boolean;
    archivedOnDate?: string | null;
    billable?: boolean;
    billableSetByUser?: boolean;
    sortOrder?: number | null;
    sortOrderUpdatedAt?: number | null;
    lastActive?: number;
    createdAt?: number;
    updatedAt?: number;
    lastBilledAt?: number | null;
    startDate?: string | null;
    recurring?: RecurringConfig | null;
    promptTimeEntry?: boolean;
    /** Temporary ignore flag for current recurring occurrence */
    skipUntilNextRecurring?: boolean;
    /** Occurrence date (YYYY-MM-DD) being skipped for recurring tasks */
    skippedOccurrenceDate?: string | null;
    /** Per-day completion tracking for recurring tasks by year/month/day */
    completedDatesByYear?: Record<string, Record<string, number[]>>;
    /** Completion date for non-recurring tasks (YYYY-MM-DD) */
    completedOnDate?: string | null;
    /** Optional estimate used for quote and project progress calculations */
    estimatedHours?: number | null;
    /** Optional flat estimate amount for flat-rate client projects */
    estimatedFlatAmount?: number | null;
    /** Snapshot of a one-time quoted flat amount that has been claimed by an invoice */
    quotedAmountBilling?: {
        invoiceId: string;
        billedAt: number;
        total: number;
    } | null;
    _archiveTransition?: ArchiveTransition;
}

export interface RecurringConfig {
    /** Pauses scheduling without changing timer or completion history. */
    paused?: boolean;
    /** Earliest local occurrence date after explicit resume; absent for legacy schedules. */
    resumeFrom?: string;
    type: 'weekly' | 'monthly' | 'yearly';
    weeklyDays?: number[];
    monthlyType?: 'first' | 'last' | 'specific';
    monthlyDay?: number;
    yearlyDate?: string;
}

export interface TimeEntry {
    id: string;
    taskId: string;
    start: number;
    end: number;
    createdAt?: number;
    updatedAt?: number;
    note?: string;
    source?: string;
    billedHourlyRate?: number | null;
    billedAt?: number | null;
    billedInvoiceId?: string | null;
    billedDurationMs?: number | null;
    billingIncrementMinutes?: number | null;
    /** Timer key (projectId) that produced this entry — used for cross-doc orphan reconciliation */
    _stoppedTimerKey?: string;
    /** Unique timer instance identity for cross-doc orphan reconciliation */
    _stoppedTimerInstanceId?: string;
    /** Agent operation identity used to replay a completed stop after session loss */
    _stoppedTimerOperationId?: string;
    _archiveTransition?: ArchiveTransition;
}

export interface Client {
    id: string;
    createdAt?: number;
    updatedAt?: number;
    /** Display name / Company name shown in lists */
    title: string;
    /** Supported legacy display-name alias */
    name?: string;
    /** Business legal name (for invoices) */
    clientName?: string;
    /** Contact person name */
    contactPerson?: string;
    email?: string;
    phone?: string;
    address?: string;
    city?: string;
    state?: string;
    zip?: string;
    country?: string;
    registrationNumber?: string;
    vat?: string;
    taxNumber?: string;
    notes?: string;
    /** Custom fields */
    custom?: Array<{ label: string; value: string }>;
    /** Whether tax is disabled for this client */
    disableTax?: boolean;
    defaultHourlyRate?: number | null;
    /** Alias for defaultHourlyRate (legacy) */
    hourlyRate?: number | null;
    flatRate?: boolean;
    defaultCurrency?: string;
    archived?: boolean;
    archivedOnDate?: string | null;
    /** Color tag for visual identification (hex, e.g., "#3B82F6") */
    color?: string | null;
}

export interface BusinessInfo {
    id: string;
    title?: string;
    name?: string;
    businessName?: string;
    email?: string;
    phone?: string;
    address?: string;
    city?: string;
    state?: string;
    zip?: string;
    country?: string;
    registrationNumber?: string;
    vat?: string;
    taxNumber?: string;
    custom?: Array<{ label: string; value: string }>;
    taxId?: string;
    logo?: string;
    isDefault?: boolean;
    taxEnabled?: boolean;
    taxLabel?: string;
    taxRate?: number;
    branding?: BusinessBranding;
}

export type BrandAssetMimeType = 'image/svg+xml' | 'image/png' | 'image/jpeg' | 'image/webp';

export interface BusinessBranding {
    primaryColor?: string | null;
    logoAssetId?: string | null;
}

export interface BusinessBrandAsset {
    id: string;
    businessInfoId: string;
    kind: 'logo';
    dataUrl: string;
    mimeType: BrandAssetMimeType;
    fileName?: string | null;
    width: number;
    height: number;
    byteSize: number;
    contentHash: string;
    createdAt: number;
    updatedAt?: number | null;
    archivedAt?: number | null;
}

export interface InvoiceItem {
    description: string;
    quantity: number;
    rate: number;
    amount: number;
    projectId?: string;
    taskId?: string;
    expenseId?: string;
    supplierName?: string | null;
    originalAmount?: number;
    originalCurrency?: string;
    exchangeRate?: number;
    lineType?: 'project' | 'project-subtotal' | 'task' | 'expense' | 'custom';
    rateLabel?: string;
    quantityLabel?: string;
    pricingMode?: 'hourly' | 'flat' | 'mixed';
}

export interface InvoicePaymentCurrencySnapshot {
    capturedAt: number;
    sourceCurrency: string;
    sourceAmount: number;
    preferredCurrencyAtPayment: string;
    preferredCurrencyAmount: number;
}

export type ExpensePaymentCurrencySnapshot = InvoicePaymentCurrencySnapshot;

export interface InvoiceProjectBreakdown {
    projectId: string;
    projectTitle: string;
    clientId: string;
    pricingMode: 'hourly' | 'flat' | 'mixed';
    tasks?: Array<Record<string, unknown>>;
    expenseItems?: Array<Record<string, unknown>>;
    totalHours: number;
    subtotal: number;
    allocatedDiscount?: number;
    allocatedShipping?: number;
    allocatedTax?: number;
    allocatedTotal?: number;
}

export interface InvoiceExpenseBreakdownItem {
    id: string;
    title: string;
    amount: number;
    date?: string;
    supplierName?: string | null;
    projectId?: string | null;
    projectTitle?: string;
    currency?: string;
    originalAmount?: number;
    originalCurrency?: string;
    exchangeRate?: number;
}

export interface InvoiceBillingStateSnapshot {
    version: 1;
    capturedAt: number;
    taskLastBilledAt: Record<string, number | null>;
}

export interface InvoiceBillingSelectionSnapshot {
    version: 1;
    capturedAt: number;
    invoiceCurrency: string;
    entries: Array<{
        entryId: string;
        taskId: string;
        start: number;
        end: number;
        actualDurationMs: number;
        billableDurationMs: number;
        billedHourlyRate: number | null;
    }>;
    tasks: Array<{
        taskId: string;
        title: string;
        pricingMode: 'hourly' | 'flat';
        quantity: number;
        rate: number;
        amount: number;
        quotedAmount: number | null;
    }>;
    expenses: Array<{
        expenseId: string;
        title: string;
        sourceAmount: number;
        sourceCurrency: string;
        invoiceAmount: number;
        invoiceCurrency: string;
        exchangeRate: number;
    }>;
}

export interface Invoice {
    id: string;
    projectId: string | null;
    /** Supported legacy embedded project snapshot */
    project?: Project;
    projectIds?: string[];
    projectBreakdowns?: InvoiceProjectBreakdown[];
    clientExpenseItems?: InvoiceExpenseBreakdownItem[];
    invoiceOnlyExpenseItems?: InvoiceExpenseBreakdownItem[];
    clientId: string;
    createdAt?: number;
    updatedAt?: number;
    businessInfoId?: string | null;
    invoiceNumber: string;
    date: string;
    dueDate?: string | null;
    status: 'draft' | 'sent' | 'paid' | 'overdue' | 'canceled';
    items: InvoiceItem[];
    subtotal: number;
    tax?: number;
    taxRate?: number;
    total: number;
    notes?: string;
    paymentMethodId?: string | null;
    billingPeriodPreset?: 'last-month' | 'month' | 'all-time' | 'custom';
    billingPeriodStart?: string | null;
    billingPeriodEnd?: string | null;
    currency?: string;
    paidAt?: number | null;
    paymentCurrencySnapshot?: InvoicePaymentCurrencySnapshot | null;
    sentAt?: number | null;
    sentToEmail?: string | null;
    canceledAt?: number | null;
    cancellationReason?: string | null;
    brandingSnapshot?: InvoiceBrandingSnapshot | null;
    billingStateSnapshot?: InvoiceBillingStateSnapshot | null;
    billingSelectionSnapshot?: InvoiceBillingSelectionSnapshot | null;
    /** Automatic draft numbers are provisional until finalization. Missing means legacy/manual. */
    draftNumberMode?: 'automatic' | 'manual';
    _archiveTransition?: ArchiveTransition;
}

export type InvoiceTemplateLogoPlacement =
    | 'invoice-left-logo-right'
    | 'invoice-center-logo-center'
    | 'invoice-right-logo-left';

export type InvoiceTemplateLayoutStyle = 'classic' | 'neutral';

export interface InvoiceTemplateBrandingOptions {
    showBusinessLogo?: boolean;
    useBusinessPrimaryColor?: boolean;
}

export interface InvoiceBrandingSnapshot {
    businessInfoId?: string | null;
    templateId?: string | null;
    layoutStyle?: InvoiceTemplateLayoutStyle;
    logoPlacement: InvoiceTemplateLogoPlacement;
    showBusinessLogo: boolean;
    useBusinessPrimaryColor: boolean;
    primaryColor?: string | null;
    logoAssetId?: string | null;
    logoAssetMeta?: {
        mimeType: BrandAssetMimeType;
        width: number;
        height: number;
        byteSize: number;
        contentHash: string;
    } | null;
}

export interface InvoiceTemplate {
    id: string;
    name: string;
    createdAt?: number;
    updatedAt?: number;
    prefix?: string;
    invoiceNumberFormat?: string;
    invoiceNumberPrefix?: string;
    invoiceNumberSuffix?: string;
    useSequentialNumbers?: boolean;
    sequentialNumberStart?: number;
    sequentialNumberDigits?: number;
    currentSequentialNumber?: number;
    sequentialResetYearly?: boolean;
    lastSequentialYear?: number | null;
    dueDateType?: 'none' | 'fixed-days' | 'fixed-weeks' | 'precise-date';
    dueDateDays?: number;
    dueDateWeeks?: number;
    dueDatePrecise?: string;
    defaultNotes?: string;
    defaultTaxRate?: number;
    defaultDueDays?: number;
    isDefault?: boolean;
    brandingOptions?: InvoiceTemplateBrandingOptions;
    layoutStyle?: InvoiceTemplateLayoutStyle;
    logoPlacement?: InvoiceTemplateLogoPlacement;
    showBillingPeriod?: boolean;
    showProjectTitle?: boolean;
}

export interface EmailTemplate {
    id: string;
    name: string;
    type: 'invoice' | 'quote';
    fromName?: string;
    replyTo?: string;
    subject: string;
    sendBody: string;
    reminderBody: string;
    attachmentTitle: string;
    isDefault?: boolean;
    createdAt?: number;
    updatedAt?: number;
}

export interface PaymentMethod {
    id: string;
    title: string;
    fullName?: string;
    bank?: string;
    iban?: string;
    swift?: string;
    bankAddress?: string;
    paypal?: string;
    custom: Array<{ label: string; value: string }>;
    isDefault?: boolean;
    createdAt?: number;
    updatedAt?: number;
    name?: string;
    instructions?: string;
}

export interface Expense {
    id: string;
    title: string;
    note?: string | null;
    date: string;
    supplierName?: string | null;
    receiptNumber?: string | null;
    currency: string;
    amount: number;
    paidOn?: string | null;
    paidBy?: string | null;
    paymentStatus: 'unpaid' | 'paid';
    paymentMode?: 'manual' | 'auto';
    clientId?: string | null;
    projectId?: string | null;
    businessId?: string | null;
    categoryId?: string | null;
    isPersonal: boolean;
    billable: boolean;
    billingStatus: 'unbilled' | 'billed';
    invoiceId?: string | null;
    billedAt?: number | null;
    isRecurring: boolean;
    recurrenceId?: string | null;
    amountType?: 'fixed' | 'variable' | null;
    taxNumber?: string | null;
    isTaxExempt: boolean;
    amountExcludingTax?: number | null;
    taxLabel?: string | null;
    taxRate?: number | null;
    taxClaimStatus?: 'unclaimed' | 'claimed' | 'excluded' | null;
    taxClaimPeriodId?: string | null;
    taxClaimedAt?: number | null;
    paymentCurrencySnapshot?: ExpensePaymentCurrencySnapshot | null;
    isPreview?: boolean;
    createdAt?: number;
    updatedAt?: number;
    _archiveTransition?: ArchiveTransition;
}

export interface ExpenseRecurrence {
    id: string;
    title: string;
    note?: string | null;
    supplierName?: string | null;
    paidBy?: string | null;
    currency: string;
    amount: number;
    amountType: 'fixed' | 'variable';
    paymentMode?: 'manual' | 'auto';
    repeat: 'monthly' | 'yearly';
    monthlyType?: 'first' | 'last' | 'specific';
    monthlyDay?: number;
    startDate: string;
    endDate?: string | null;
    clientId?: string | null;
    projectId?: string | null;
    businessId?: string | null;
    categoryId?: string | null;
    isPersonal: boolean;
    billable: boolean;
    taxNumber?: string | null;
    isTaxExempt: boolean;
    amountExcludingTax?: number | null;
    taxLabel?: string | null;
    taxRate?: number | null;
    lastGeneratedDate?: string | null;
    active: boolean;
    createdAt?: number;
    updatedAt?: number;
}

export interface ExpenseCategory {
    /** Optional identity color; absent or null uses the neutral UI fallback. */
    color?: string | null;
    id: string;
    name: string;
    group?: string | null;
    isDefault: boolean;
    archived: boolean;
    createdAt?: number;
    updatedAt?: number;
}

export interface TaxReturnPeriod {
    id: string;
    title: string;
    type: 'vat' | 'income-tax' | 'sales-tax' | 'other';
    startDate: string;
    endDate: string;
    businessInfoId?: string | null;
    status: 'draft' | 'filed' | 'paid';
    filedAt?: number | null;
    paidAt?: number | null;
    notes?: string | null;
    createdAt?: number;
    updatedAt?: number;
}

// ============================================================================
// Planner
// ============================================================================

export interface PlannerAttachment {
    id: string;
    /** What type of entity is attached */
    type: 'client' | 'project' | 'task';
    /** ID of the client, project, or task */
    referenceId: string;
    /** How the attachment appears: 'static' = every day, 'date' = specific date, 'weekday' = every specific weekday */
    mode: 'static' | 'date' | 'weekday';
    /** Specific date for mode='date' (YYYY-MM-DD) */
    date?: string | null;
    /** Day of week for mode='weekday' (0=Sun, 1=Mon, ..., 6=Sat) */
    weekday?: number | null;
    /** Display order within a day column (for future drag-drop) */
    sortOrder: number;
    /** When the attachment was created (timestamp) */
    createdAt: number;
    /** Estimated hours for this attachment (for workload planning) */
    estimatedHours?: number | null;
}

export interface PlannerItemBase {
    key: string;
    title: string;
    isCompleted: boolean;
    color?: string | null;
    estimatedHours?: number | null;
    actualTimeMs?: number;
    isTimerActive?: boolean;
    rawHours?: number;
    effectiveHours?: number;
    heightPercent?: number;
    isActualBased?: boolean;
}

export interface PlannerClientItem extends PlannerItemBase {
    type: 'client';
    entity: Client;
    attachment: PlannerAttachment;
}

export interface PlannerProjectItem extends PlannerItemBase {
    type: 'project';
    entity: Project;
    attachment: PlannerAttachment;
}

export interface PlannerTaskItem extends PlannerItemBase {
    type: 'task';
    subtype: 'recurring' | 'due' | 'attached' | 'timer' | 'worked';
    entity: Task;
    attachment?: PlannerAttachment;
}

export interface PlannerExpenseItem extends PlannerItemBase {
    type: 'expense';
    expense: Expense;
    amount: number;
    amountType: 'fixed' | 'variable';
    currency: string;
    supplierName?: string | null;
    isPreview?: boolean;
}

export type PlannerItem = PlannerClientItem | PlannerProjectItem | PlannerTaskItem | PlannerExpenseItem;

export interface DailyGoal {
    id: string;
    /** Day of week (0=Sun, 1=Mon, ..., 6=Sat) */
    weekday: number;
    /** Target working hours for this day (e.g., 8) */
    targetHours?: number | null;
    /** Target earnings for this day in default currency (e.g., 500) */
    targetEarnings?: number | null;
    /** Timestamp when the goal was created */
    createdAt: number;
    /** Timestamp when the goal was last updated */
    updatedAt?: number | null;
}

export interface Preferences {
    currency?: string;
    dateFormat?: string;
    timeFormat?: string;
    theme?: 'light' | 'dark' | 'system';
    themeColor?: 'neutral' | 'blue' | 'indigo' | 'violet' | 'teal' | 'orange' | string;
    defaultView?: string;
    weekStartsOn?: 0 | 1 | 2 | 3 | 4 | 5 | 6;
    autoHideTotalsOnRevisit?: boolean;
    showCompletedTasks?: boolean;
    defaultBillable?: boolean;
    projectSort?: 'createdAt' | 'lastActive' | 'name';
    clientSort?: 'createdAt' | 'lastActive' | 'name';
    autoSyncEnabled?: boolean;
    autoSyncMode?: 'backup' | 'sync';
    weeklyGoalTargetHours?: number | null;
    weeklyGoalTargetEarnings?: number | null;
    systemNotificationsEnabled?: boolean;
    systemNotificationTime?: string;
    backupEnabled?: boolean;
    backupFrequencyHours?: number;
}

export interface MultiTimerState {
    projectId: string;
    taskId: string;
    timerInstanceId?: string;
    startTime: number;
    paused?: boolean;
    pausedElapsedTime?: number;
    note?: string;
    lastActive?: number;
}

// ============================================================================
// Store Types
// ============================================================================

export type SyncState = 'idle' | 'syncing' | 'error' | 'offline';
export type AutoSyncMode = 'backup' | 'sync';
export type CloudSyncMode = 'manual' | AutoSyncMode;
/** Google compatibility alias retained for existing consumers. */
export type DriveSyncMode = CloudSyncMode;
export type SyncPhase = 'idle' | 'checking' | 'downloading' | 'uploading' | 'error';

/**
 * Document names for multi-document architecture
 * - core: Always loaded (projects, active tasks, clients, etc.)
 * - tasks-archived: Archived tasks (on-demand)
 * - entries-active: Recent time entries (always loaded)
 * - entries-{year}: Historical entries by year (on-demand)
 * - invoices-archived: Paid invoices from previous years (on-demand)
 */
export type DocName =
    | 'core'
    | 'tasks-archived'
    | 'entries-active'
    | 'expenses-archived'
    | `entries-${number}`
    | 'invoices-archived';
