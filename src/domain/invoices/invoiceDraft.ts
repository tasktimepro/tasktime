import { roundMinorUnits } from '@/utils/currencyUtils';
import type { Invoice, InvoiceItem, Project } from '@/stores/yjs/types';
import type { ProjectInvoicePreview, ProjectInvoiceExpenseSelection } from '@/utils/invoicePreviewUtils';

export class InvoiceDraftValidationError extends Error {

    details?: Record<string, unknown>;

    constructor(message: string, details?: Record<string, unknown>) {
        super(message);
        this.name = 'InvoiceDraftValidationError';
        this.details = details;
    }
}

export function buildDraftExpenseItems(selections: ProjectInvoiceExpenseSelection[], projectId?: string): InvoiceItem[] {
    return selections.map((selection) => ({
        description: selection.title,
        quantity: 1,
        rate: selection.invoiceAmount,
        amount: selection.invoiceAmount,
        ...(projectId ? { projectId } : {}),
        expenseId: selection.expenseId,
        originalAmount: selection.sourceAmount,
        originalCurrency: selection.sourceCurrency,
        exchangeRate: selection.exchangeRate,
        lineType: 'expense' as const,
    }));
}

export function buildDraftInvoiceItems(project: Project, preview: ProjectInvoicePreview): InvoiceItem[] {
    const taskItems = preview.taskSelections.map((selection) => ({
        description: selection.title,
        quantity: selection.quantity,
        rate: selection.rate,
        amount: selection.amount,
        projectId: project.id,
        taskId: selection.taskId,
        lineType: 'task' as const,
        pricingMode: selection.pricingMode,
    }));
    const expenseItems = buildDraftExpenseItems(preview.expenseSelections, project.id);

    if (taskItems.length > 0 || expenseItems.length > 0) {
        return [...taskItems, ...expenseItems];
    }

    const items: InvoiceItem[] = [];

    if (preview.taskAmount > 0) {
        const quantity = preview.unbilledHours > 0 ? preview.unbilledHours : 1;
        const rate = Math.round((preview.taskAmount / quantity) * 100) / 100;

        items.push({
            description: `${project.title} work`,
            quantity,
            rate,
            amount: preview.taskAmount,
            projectId: project.id,
            lineType: 'project-subtotal',
            pricingMode: project.flatRate ? 'flat' : 'hourly',
        });
    }

    if (preview.expenseAmount > 0) {
        items.push({
            description: `${project.title} billable expenses`,
            quantity: 1,
            rate: preview.expenseAmount,
            amount: preview.expenseAmount,
            projectId: project.id,
            lineType: 'expense',
        });
    }

    return items;
}

export function buildDraftInvoiceUpdates(
    existing: Invoice & Record<string, unknown>,
    rawUpdates: Record<string, unknown>,
    now: number
): Partial<Invoice> & Record<string, unknown> {
    const updates = { ...rawUpdates };

    if (Object.prototype.hasOwnProperty.call(updates, 'items')) {
        updates.items = normalizeDraftInvoiceItems(updates.items);
    }

    if (Object.prototype.hasOwnProperty.call(updates, 'projectIds')) {
        if (!Array.isArray(updates.projectIds)) {
            throw new InvoiceDraftValidationError('projectIds must be an array.', { field: 'projectIds' });
        }

        updates.projectIds = Array.from(new Set(updates.projectIds.map((id) => requireNonEmptyString(id, 'projectIds[]'))));
    }

    const items = (updates.items as InvoiceItem[] | undefined) || existing.items || [];
    const itemSubtotal = roundMinorUnits(items.reduce((sum, item) => sum + item.amount, 0));
    const shouldRecalculateSubtotal = Object.prototype.hasOwnProperty.call(updates, 'items') && !Object.prototype.hasOwnProperty.call(updates, 'subtotal');
    const subtotal = shouldRecalculateSubtotal
        ? itemSubtotal
        : numberFromUpdate(updates, existing, 'subtotal', 0);

    if (
        Object.prototype.hasOwnProperty.call(updates, 'items')
        && Object.prototype.hasOwnProperty.call(updates, 'subtotal')
        && !sameMinorUnit(subtotal, itemSubtotal)
    ) {
        throw new InvoiceDraftValidationError('Invoice subtotal must equal the sum of item amounts.', {
            field: 'subtotal',
            expected: itemSubtotal,
            received: subtotal,
        });
    }

    if (shouldRecalculateSubtotal) {
        updates.subtotal = subtotal;
    }

    const taxRate = numberFromUpdate(updates, existing, 'taxRate', 0);
    if (Object.prototype.hasOwnProperty.call(updates, 'discount') && !Object.prototype.hasOwnProperty.call(updates, 'discountValue')) {
        updates.discountType = 'fixed';
        updates.discountValue = updates.discount;
    }
    const discountType = updates.discountType ?? existing.discountType;
    const shouldReprice = shouldRecalculateSubtotal || ['subtotal', 'taxRate', 'discount', 'discountType', 'discountValue', 'shipping'].some(key => Object.prototype.hasOwnProperty.call(updates, key));
    const rawDiscount = discountType === 'percentage' && !Object.prototype.hasOwnProperty.call(updates, 'discount')
        ? roundMinorUnits(subtotal * numberFromUpdate(updates, existing, 'discountValue', 0) / 100)
        : roundMinorUnits(numberFromUpdate(updates, existing, 'discountValue', numberFromUpdate(updates, existing, 'discount', 0)));
    const discount = Math.min(Math.max(0, rawDiscount), Math.max(0, subtotal));
    if (shouldReprice) updates.discount = discount;

    const shipping = Math.max(0, roundMinorUnits(numberFromUpdate(updates, existing, 'shipping', 0)));
    const taxableBase = roundMinorUnits(subtotal - discount + shipping);
    const tax = Object.prototype.hasOwnProperty.call(updates, 'tax')
        ? roundMinorUnits(numberFromUpdate(updates, existing, 'tax', 0))
        : (shouldReprice
            ? roundMinorUnits(taxableBase * (taxRate / 100))
            : roundMinorUnits(numberFromUpdate(updates, existing, 'tax', 0)));

    if (!Object.prototype.hasOwnProperty.call(updates, 'tax') && shouldReprice) {
        updates.tax = tax;
    }

    if (
        !Object.prototype.hasOwnProperty.call(updates, 'total')
        && (
            shouldRecalculateSubtotal
            || Object.prototype.hasOwnProperty.call(updates, 'subtotal')
            || Object.prototype.hasOwnProperty.call(updates, 'tax')
            || Object.prototype.hasOwnProperty.call(updates, 'taxRate')
            || Object.prototype.hasOwnProperty.call(updates, 'discount')
            || Object.prototype.hasOwnProperty.call(updates, 'discountType')
            || Object.prototype.hasOwnProperty.call(updates, 'discountValue')
            || Object.prototype.hasOwnProperty.call(updates, 'shipping')
        )
    ) {
        updates.total = roundMinorUnits(taxableBase + tax);
    }

    updates.updatedAt = now;
    return updates as Partial<Invoice> & Record<string, unknown>;
}

export function normalizeDraftInvoiceItems(items: unknown): InvoiceItem[] {
    if (!Array.isArray(items)) {
        throw new InvoiceDraftValidationError('items must be an array.', { field: 'items' });
    }

    return items.map((item, index) => {
        if (!item || typeof item !== 'object') {
            throw new InvoiceDraftValidationError('Each invoice item must be an object.', { field: `items[${index}]` });
        }

        const candidate = item as Partial<InvoiceItem>;
        const description = requireNonEmptyString(candidate.description, `items[${index}].description`);
        const quantity = Number(candidate.quantity);
        const rate = Number(candidate.rate);
        const amount = Number(candidate.amount);

        if (!Number.isFinite(quantity) || quantity < 0) {
            throw new InvoiceDraftValidationError('Invoice item quantity must be a non-negative number.', { field: `items[${index}].quantity` });
        }

        if (!Number.isFinite(rate)) {
            throw new InvoiceDraftValidationError('Invoice item rate must be a number.', { field: `items[${index}].rate` });
        }

        if (!Number.isFinite(amount)) {
            throw new InvoiceDraftValidationError('Invoice item amount must be a number.', { field: `items[${index}].amount` });
        }

        const expectedAmount = roundMinorUnits(quantity * rate);
        if (!sameMinorUnit(amount, expectedAmount)) {
            throw new InvoiceDraftValidationError('Invoice item amount must equal quantity multiplied by rate.', {
                field: `items[${index}].amount`,
                expected: expectedAmount,
                received: amount,
            });
        }

        return {
            ...candidate,
            description,
            quantity,
            rate,
            amount: expectedAmount,
        } as InvoiceItem;
    });
}

function sameMinorUnit(left: number, right: number): boolean {
    return Math.abs(roundMinorUnits(left) - roundMinorUnits(right)) < 0.005;
}

function numberFromUpdate(updates: Record<string, unknown>, existing: Record<string, unknown>, key: string, fallback = 0) {
    const value = Object.prototype.hasOwnProperty.call(updates, key) ? updates[key] : existing[key];

    return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function requireNonEmptyString(value: unknown, field: string): string {
    if (typeof value !== 'string' || !value.trim()) {
        throw new InvoiceDraftValidationError(`${field} is required.`, { field });
    }

    return value;
}
