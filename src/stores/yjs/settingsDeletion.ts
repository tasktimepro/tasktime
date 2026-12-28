import type { YjsStore } from './YjsStore';
import type {
    BusinessBrandAsset,
    Expense,
    ExpenseRecurrence,
    Invoice,
    TaxReturnPeriod,
} from './types';
import { readEntity, updateEntityFields } from './entityUtils';
import { collectValidatedEntities } from './validation';
import {
    findBusinessInfoDeleteReference,
    findExpenseCategoryDeleteReference,
    findInvoiceTemplateDeleteReference,
    findPaymentMethodDeleteReference,
    type SettingsDeleteReference,
} from '@/domain/settings/deleteReferencePlanning';

const uniqueById = <T extends { id: string }>(items: T[]): T[] => [
    ...new Map(items.map((item) => [item.id, item])).values(),
];

export function collectAllInvoicesForSettingsDeletion(store: YjsStore): Invoice[] {
    const active = collectValidatedEntities<Invoice>('invoices', store.invoices as any, 'settings deletion active invoices');
    const archived = store.archivedInvoicesSync
        ? collectValidatedEntities<Invoice>('invoices', store.archivedInvoicesSync as any, 'settings deletion archived invoices')
        : [];
    return uniqueById([...active, ...archived]);
}

export function collectAllExpensesForSettingsDeletion(store: YjsStore): Expense[] {
    const active = collectValidatedEntities<Expense>('expenses', store.expenses as any, 'settings deletion active expenses');
    const archived = store.archivedExpenses
        ? collectValidatedEntities<Expense>('expenses', store.archivedExpenses as any, 'settings deletion archived expenses')
        : [];
    return uniqueById([...active, ...archived]);
}

function formatSettingsReferenceError(
    targetKind: 'businessInfo' | 'paymentMethod' | 'invoiceTemplate' | 'expenseCategory',
    reference: SettingsDeleteReference
): string {
    if (targetKind === 'businessInfo') {
        if (reference.kind === 'invoice') {
            return 'Cannot delete this business profile because it is referenced by an invoice (including archived invoices).';
        }
        if (reference.kind === 'expense') {
            return 'Cannot delete this business profile because it is referenced by an expense (including archived expenses).';
        }
        if (reference.kind === 'expenseRecurrence') {
            return 'Cannot delete this business profile because it is referenced by a recurring expense template.';
        }
        if (reference.kind === 'taxReturnPeriod') {
            return 'Cannot delete this business profile because it is referenced by a tax return period.';
        }
    }

    if (targetKind === 'paymentMethod' && reference.kind === 'invoice') {
        return 'Cannot delete this payment method because it is referenced by an invoice (including archived invoices).';
    }

    if (targetKind === 'invoiceTemplate' && reference.kind === 'invoice') {
        return 'Cannot delete this invoice template because it is referenced by an invoice (including archived invoices).';
    }

    if (targetKind === 'expenseCategory') {
        if (reference.kind === 'expense') {
            return 'Cannot delete this category because it is referenced by an expense (including archived expenses). Archive it instead.';
        }
        if (reference.kind === 'expenseRecurrence') {
            return 'Cannot delete this category because it is referenced by a recurring expense template. Archive it instead.';
        }
    }

    return 'Cannot delete this settings record because existing records still reference it.';
}

function assertSettingsDeletionRemoteReady(store: YjsStore, requiredDocs: Array<'core' | 'invoices-archived' | 'expenses-archived'>): void {
    if (!store.isCloudConnected?.()) {
        return;
    }

    const unready = requiredDocs.find((docName) => store.isRemoteDocumentReady?.(docName) === false);
    if (unready) {
        throw new Error('Cloud history is not fully loaded. Use Sync Now before deleting settings records that may be referenced by archived items.');
    }
}

/**
 * Safely delete a BusinessInfo record after verifying no active or archived
 * invoices, expenses, recurrences, or tax return periods reference it (or its logos).
 * Unreferenced brand assets owned by the business are deleted atomically in the same transaction.
 */
export async function deleteBusinessInfoSafely(store: YjsStore, businessInfoId: string): Promise<boolean> {
    if (!store.businessInfos.has(businessInfoId)) {
        return false;
    }

    await store.loadArchivedInvoices({ allowPullFromDrive: true });
    await store.loadArchivedExpenses({ allowPullFromDrive: true });
    assertSettingsDeletionRemoteReady(store, ['core', 'invoices-archived', 'expenses-archived']);

    const invoices = collectAllInvoicesForSettingsDeletion(store);
    const expenses = collectAllExpensesForSettingsDeletion(store);
    const businessBrandAssets = collectValidatedEntities<BusinessBrandAsset>(
        'businessBrandAssets',
        store.businessBrandAssets as any,
        'settings deletion business brand assets'
    );
    const expenseRecurrences = collectValidatedEntities<ExpenseRecurrence>(
        'expenseRecurrences',
        store.expenseRecurrences as any,
        'settings deletion expense recurrences'
    );
    const taxReturnPeriods = collectValidatedEntities<TaxReturnPeriod>(
        'taxReturnPeriods',
        store.taxReturnPeriods as any,
        'settings deletion tax return periods'
    );

    const directReference = findBusinessInfoDeleteReference({
        businessInfoId,
        invoices,
        businessBrandAssets: [],
        expenses,
        expenseRecurrences,
        taxReturnPeriods,
    });

    if (directReference) {
        throw new Error(formatSettingsReferenceError('businessInfo', directReference));
    }

    const ownedAssets = businessBrandAssets.filter((asset) => asset.businessInfoId === businessInfoId);
    const ownedAssetIds = new Set(ownedAssets.map((asset) => asset.id));

    if (ownedAssetIds.size > 0) {
        const referencingInvoice = invoices.find((invoice) => (
            Boolean(invoice.brandingSnapshot?.logoAssetId)
            && ownedAssetIds.has(invoice.brandingSnapshot!.logoAssetId!)
        ));

        if (referencingInvoice) {
            throw new Error('Cannot delete this business profile because its logo is referenced by an invoice (including archived invoices).');
        }
    }

    store.coreDoc.transact(() => {
        for (const asset of ownedAssets) {
            store.businessBrandAssets.delete(asset.id);
        }
        store.businessInfos.delete(businessInfoId);
    });

    return true;
}

export async function deletePaymentMethodSafely(store: YjsStore, paymentMethodId: string): Promise<boolean> {
    if (!store.paymentMethods.has(paymentMethodId)) {
        return false;
    }

    await store.loadArchivedInvoices({ allowPullFromDrive: true });
    assertSettingsDeletionRemoteReady(store, ['core', 'invoices-archived']);

    const invoices = collectAllInvoicesForSettingsDeletion(store);
    const reference = findPaymentMethodDeleteReference({
        paymentMethodId,
        invoices,
    });

    if (reference) {
        throw new Error(formatSettingsReferenceError('paymentMethod', reference));
    }

    store.coreDoc.transact(() => {
        store.paymentMethods.delete(paymentMethodId);
    });

    return true;
}

export async function deleteInvoiceTemplateSafely(store: YjsStore, invoiceTemplateId: string): Promise<boolean> {
    if (!store.invoiceTemplates.has(invoiceTemplateId)) {
        return false;
    }

    await store.loadArchivedInvoices({ allowPullFromDrive: true });
    assertSettingsDeletionRemoteReady(store, ['core', 'invoices-archived']);

    const invoices = collectAllInvoicesForSettingsDeletion(store);
    const reference = findInvoiceTemplateDeleteReference({
        invoiceTemplateId,
        invoices,
    });

    if (reference) {
        throw new Error(formatSettingsReferenceError('invoiceTemplate', reference));
    }

    store.coreDoc.transact(() => {
        store.invoiceTemplates.delete(invoiceTemplateId);
    });

    return true;
}

export async function deleteExpenseCategorySafely(store: YjsStore, expenseCategoryId: string): Promise<boolean> {
    if (!store.expenseCategories.has(expenseCategoryId)) {
        return false;
    }

    await store.loadArchivedExpenses({ allowPullFromDrive: true });
    assertSettingsDeletionRemoteReady(store, ['core', 'expenses-archived']);

    const expenses = collectAllExpensesForSettingsDeletion(store);
    const expenseRecurrences = collectValidatedEntities<ExpenseRecurrence>(
        'expenseRecurrences',
        store.expenseRecurrences as any,
        'settings deletion expense category recurrences'
    );
    const reference = findExpenseCategoryDeleteReference({
        expenseCategoryId,
        expenses,
        expenseRecurrences,
    });

    if (reference) {
        throw new Error(formatSettingsReferenceError('expenseCategory', reference));
    }

    store.coreDoc.transact(() => {
        store.expenseCategories.delete(expenseCategoryId);
    });

    return true;
}

/**
 * Detach recurrenceId on generated active & archived expenses before deleting
 * the recurrence template so snapshot integrity never contains dangling FKs.
 */
export function detachExpenseRecurrenceReferences(
    store: Pick<YjsStore, 'coreDoc' | 'expenses' | 'archivedExpenses' | 'expenseRecurrences'>,
    recurrenceId: string,
    updatedAt: number = Date.now()
): void {
    const clearInMap = (expenseMap: any) => {
        if (!expenseMap) return;

        expenseMap.forEach((value: unknown, expenseId: string) => {
            const expense = readEntity<Expense>(value);
            if (expense?.recurrenceId === recurrenceId) {
                updateEntityFields(expenseMap, expenseId, {
                    recurrenceId: null,
                    updatedAt,
                });
            }
        });
    };

    if (store.archivedExpenses) {
        const archivedDoc = (store.archivedExpenses as unknown as { doc?: { transact: (fn: () => void) => void } | null }).doc;
        if (archivedDoc) {
            archivedDoc.transact(() => {
                clearInMap(store.archivedExpenses);
            });
        } else {
            clearInMap(store.archivedExpenses);
        }
    }

    store.coreDoc.transact(() => {
        clearInMap(store.expenses);
        store.expenseRecurrences.delete(recurrenceId);
    });
}

export async function deleteExpenseRecurrenceSafely(store: YjsStore, recurrenceId: string): Promise<boolean> {
    if (!store.expenseRecurrences.has(recurrenceId)) {
        return false;
    }

    await store.loadArchivedExpenses({ allowPullFromDrive: true });
    assertSettingsDeletionRemoteReady(store, ['core', 'expenses-archived']);
    detachExpenseRecurrenceReferences(store, recurrenceId);

    return true;
}
