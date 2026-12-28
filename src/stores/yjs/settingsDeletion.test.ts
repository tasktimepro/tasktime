import * as Y from 'yjs';
import { describe, expect, it, vi } from 'vitest';
import type { YjsStore } from './YjsStore';
import { objectToYMap, readEntity } from './entityUtils';
import { validateBackupImportPayload } from '@/utils/backupData';
import {
    deleteBusinessInfoSafely,
    deleteExpenseCategorySafely,
    deleteExpenseRecurrenceSafely,
    deleteInvoiceTemplateSafely,
    deletePaymentMethodSafely,
} from './settingsDeletion';

function createFixture() {
    const coreDoc = new Y.Doc();
    const archivedInvoicesDoc = new Y.Doc();
    const archivedExpensesDoc = new Y.Doc();

    const loaded = new Set<string>(['core']);
    const maps = {
        projects: coreDoc.getMap<any>('projects'),
        clients: coreDoc.getMap<any>('clients'),
        tasks: coreDoc.getMap<any>('tasks'),
        timers: coreDoc.getMap<any>('timers'),
        invoices: coreDoc.getMap<any>('invoices'),
        expenses: coreDoc.getMap<any>('expenses'),
        expenseRecurrences: coreDoc.getMap<any>('expenseRecurrences'),
        expenseCategories: coreDoc.getMap<any>('expenseCategories'),
        businessInfos: coreDoc.getMap<any>('businessInfos'),
        businessBrandAssets: coreDoc.getMap<any>('businessBrandAssets'),
        paymentMethods: coreDoc.getMap<any>('paymentMethods'),
        invoiceTemplates: coreDoc.getMap<any>('invoiceTemplates'),
        emailTemplates: coreDoc.getMap<any>('emailTemplates'),
        plannerAttachments: coreDoc.getMap<any>('plannerAttachments'),
        dailyGoals: coreDoc.getMap<any>('dailyGoals'),
        taxReturnPeriods: coreDoc.getMap<any>('taxReturnPeriods'),
        archivedInvoices: archivedInvoicesDoc.getMap<any>('invoices'),
        archivedExpenses: archivedExpensesDoc.getMap<any>('expenses'),
    };

    const store = {
        coreDoc,
        ...maps,
        get archivedInvoicesSync() {
            return loaded.has('invoices-archived') ? maps.archivedInvoices : null;
        },
        get archivedExpenses() {
            return loaded.has('expenses-archived') ? maps.archivedExpenses : null;
        },
        loadArchivedInvoices: vi.fn(async () => {
            loaded.add('invoices-archived');
            return maps.archivedInvoices;
        }),
        loadArchivedExpenses: vi.fn(async () => {
            loaded.add('expenses-archived');
            return maps.archivedExpenses;
        }),
    } as unknown as YjsStore;

    return { store, maps, loaded };
}

describe('settingsDeletion FK guards', () => {
    it('deletes unreferenced business info and atomically removes its unreferenced brand assets', async () => {
        const { store, maps } = createFixture();
        maps.businessInfos.set('biz-1', objectToYMap({
            id: 'biz-1',
            title: 'Studio',
            businessName: 'Studio LLC',
            branding: { logoAssetId: 'logo-1' },
        }));
        maps.businessBrandAssets.set('logo-1', objectToYMap({
            id: 'logo-1',
            businessInfoId: 'biz-1',
            kind: 'logo',
            dataUrl: 'data:image/png;base64,AAAA',
            mimeType: 'image/png',
            width: 100,
            height: 50,
            byteSize: 4,
            contentHash: 'hash-1',
            createdAt: 1,
            updatedAt: 1,
            archivedAt: null,
        }));

        await expect(deleteBusinessInfoSafely(store, 'biz-1')).resolves.toBe(true);
        expect(maps.businessInfos.has('biz-1')).toBe(false);
        expect(maps.businessBrandAssets.has('logo-1')).toBe(false);
        expect(store.loadArchivedInvoices).toHaveBeenCalledTimes(1);
        expect(store.loadArchivedExpenses).toHaveBeenCalledTimes(1);
    });

    it('blocks deleting business info referenced by an archived invoice, archived expense, recurrence, tax period, or invoiced logo', async () => {
        const { store, maps } = createFixture();
        const addBiz = (id: string) => maps.businessInfos.set(id, objectToYMap({
            id,
            title: id,
            businessName: id,
        }));

        addBiz('biz-arch-inv');
        maps.archivedInvoices.set('inv-arch-1', objectToYMap({
            id: 'inv-arch-1',
            projectId: null,
            clientId: 'c1',
            invoiceNumber: 'INV-1',
            date: '2025-01-10',
            status: 'paid',
            items: [],
            subtotal: 100,
            total: 100,
            businessInfoId: 'biz-arch-inv',
        }));
        await expect(deleteBusinessInfoSafely(store, 'biz-arch-inv')).rejects.toThrow(/invoice/i);
        expect(maps.businessInfos.has('biz-arch-inv')).toBe(true);

        addBiz('biz-arch-exp');
        maps.archivedExpenses.set('exp-arch-1', objectToYMap({
            id: 'exp-arch-1',
            title: 'Old Expense',
            date: '2025-01-10',
            currency: 'USD',
            amount: 50,
            paymentStatus: 'paid',
            billingStatus: 'unbilled',
            isPersonal: false,
            billable: false,
            isRecurring: false,
            isTaxExempt: false,
            businessId: 'biz-arch-exp',
        }));
        await expect(deleteBusinessInfoSafely(store, 'biz-arch-exp')).rejects.toThrow(/expense/i);

        addBiz('biz-rec');
        maps.expenseRecurrences.set('rec-1', objectToYMap({
            id: 'rec-1',
            title: 'Monthly',
            currency: 'USD',
            amount: 20,
            amountType: 'fixed',
            repeat: 'monthly',
            startDate: '2026-01-01',
            isPersonal: true,
            billable: false,
            isTaxExempt: false,
            active: true,
            businessId: 'biz-rec',
        }));
        await expect(deleteBusinessInfoSafely(store, 'biz-rec')).rejects.toThrow(/recurring expense/i);

        addBiz('biz-tax');
        maps.taxReturnPeriods.set('tax-1', objectToYMap({
            id: 'tax-1',
            title: 'Q1 VAT',
            type: 'vat',
            startDate: '2026-01-01',
            endDate: '2026-03-31',
            status: 'draft',
            businessInfoId: 'biz-tax',
            createdAt: 1,
            updatedAt: 1,
        }));
        await expect(deleteBusinessInfoSafely(store, 'biz-tax')).rejects.toThrow(/tax return period/i);

        addBiz('biz-logo-inv');
        maps.businessBrandAssets.set('logo-used', objectToYMap({
            id: 'logo-used',
            businessInfoId: 'biz-logo-inv',
            kind: 'logo',
            dataUrl: 'data:image/png;base64,BBBB',
            mimeType: 'image/png',
            width: 100,
            height: 50,
            byteSize: 4,
            contentHash: 'hash-2',
            createdAt: 1,
            updatedAt: 1,
            archivedAt: null,
        }));
        maps.archivedInvoices.set('inv-logo-1', objectToYMap({
            id: 'inv-logo-1',
            projectId: null,
            clientId: 'c1',
            invoiceNumber: 'INV-2',
            date: '2025-02-10',
            status: 'paid',
            items: [],
            subtotal: 100,
            total: 100,
            brandingSnapshot: {
                logoAssetId: 'logo-used',
                logoPlacement: 'invoice-left-logo-right',
                showBusinessLogo: true,
                useBusinessPrimaryColor: false,
            },
        }));
        await expect(deleteBusinessInfoSafely(store, 'biz-logo-inv')).rejects.toThrow(/logo is referenced by an invoice/i);
        expect(maps.businessInfos.has('biz-logo-inv')).toBe(true);
        expect(maps.businessBrandAssets.has('logo-used')).toBe(true);
    });

    it('blocks deleting payment method or invoice template referenced by an archived invoice and deletes when unreferenced', async () => {
        const { store, maps } = createFixture();
        maps.paymentMethods.set('pm-used', objectToYMap({ id: 'pm-used', title: 'Bank A' }));
        maps.paymentMethods.set('pm-free', objectToYMap({ id: 'pm-free', title: 'Bank B' }));
        maps.invoiceTemplates.set('tpl-used', objectToYMap({ id: 'tpl-used', name: 'T1' }));
        maps.invoiceTemplates.set('tpl-free', objectToYMap({ id: 'tpl-free', name: 'T2' }));
        maps.archivedInvoices.set('inv-1', objectToYMap({
            id: 'inv-1',
            projectId: null,
            clientId: 'c1',
            invoiceNumber: 'INV-1',
            date: '2025-01-10',
            status: 'paid',
            items: [],
            subtotal: 100,
            total: 100,
            paymentMethodId: 'pm-used',
            templateId: 'tpl-used',
        }));

        await expect(deletePaymentMethodSafely(store, 'pm-used')).rejects.toThrow(/payment method/i);
        await expect(deleteInvoiceTemplateSafely(store, 'tpl-used')).rejects.toThrow(/invoice template/i);
        await expect(deletePaymentMethodSafely(store, 'pm-free')).resolves.toBe(true);
        await expect(deleteInvoiceTemplateSafely(store, 'tpl-free')).resolves.toBe(true);
        expect(maps.paymentMethods.has('pm-free')).toBe(false);
        expect(maps.invoiceTemplates.has('tpl-free')).toBe(false);
    });

    it('blocks deleting expense category referenced by an archived expense or recurrence and deletes when unreferenced', async () => {
        const { store, maps } = createFixture();
        maps.expenseCategories.set('cat-exp', objectToYMap({ id: 'cat-exp', name: 'Hosting', isDefault: false, archived: false }));
        maps.expenseCategories.set('cat-rec', objectToYMap({ id: 'cat-rec', name: 'SaaS', isDefault: false, archived: false }));
        maps.expenseCategories.set('cat-free', objectToYMap({ id: 'cat-free', name: 'Unused', isDefault: false, archived: false }));

        maps.archivedExpenses.set('exp-1', objectToYMap({
            id: 'exp-1',
            title: 'Old Hosting',
            date: '2025-01-10',
            currency: 'USD',
            amount: 10,
            paymentStatus: 'paid',
            billingStatus: 'unbilled',
            isPersonal: true,
            billable: false,
            isRecurring: false,
            isTaxExempt: false,
            categoryId: 'cat-exp',
        }));
        maps.expenseRecurrences.set('rec-1', objectToYMap({
            id: 'rec-1',
            title: 'Monthly SaaS',
            currency: 'USD',
            amount: 15,
            amountType: 'fixed',
            repeat: 'monthly',
            startDate: '2026-01-01',
            isPersonal: true,
            billable: false,
            isTaxExempt: false,
            active: true,
            categoryId: 'cat-rec',
        }));

        await expect(deleteExpenseCategorySafely(store, 'cat-exp')).rejects.toThrow(/expense/i);
        await expect(deleteExpenseCategorySafely(store, 'cat-rec')).rejects.toThrow(/recurring expense/i);
        await expect(deleteExpenseCategorySafely(store, 'cat-free')).resolves.toBe(true);
        expect(maps.expenseCategories.has('cat-free')).toBe(false);
    });

    it('clears recurrenceId across active and archived expenses when deleting a recurrence and preserves snapshot integrity', async () => {
        const { store, maps } = createFixture();
        maps.expenseRecurrences.set('rec-1', objectToYMap({
            id: 'rec-1',
            title: 'Hosting',
            currency: 'USD',
            amount: 20,
            amountType: 'fixed',
            repeat: 'monthly',
            startDate: '2025-01-01',
            isPersonal: true,
            billable: false,
            isTaxExempt: false,
            active: true,
        }));
        maps.expenses.set('exp-active', objectToYMap({
            id: 'exp-active',
            title: 'Hosting',
            date: '2026-06-01',
            currency: 'USD',
            amount: 20,
            paymentStatus: 'paid',
            billingStatus: 'unbilled',
            isPersonal: true,
            billable: false,
            isRecurring: true,
            isTaxExempt: false,
            recurrenceId: 'rec-1',
        }));
        maps.archivedExpenses.set('exp-archived', objectToYMap({
            id: 'exp-archived',
            title: 'Hosting',
            date: '2025-02-01',
            currency: 'USD',
            amount: 20,
            paymentStatus: 'paid',
            billingStatus: 'unbilled',
            isPersonal: true,
            billable: false,
            isRecurring: true,
            isTaxExempt: false,
            recurrenceId: 'rec-1',
        }));

        await expect(deleteExpenseRecurrenceSafely(store, 'rec-1')).resolves.toBe(true);
        expect(maps.expenseRecurrences.has('rec-1')).toBe(false);

        const activeExpense = readEntity<any>(maps.expenses.get('exp-active'));
        const archivedExpense = readEntity<any>(maps.archivedExpenses.get('exp-archived'));

        expect(activeExpense).toMatchObject({ id: 'exp-active', isRecurring: true, recurrenceId: null });
        expect(archivedExpense).toMatchObject({ id: 'exp-archived', isRecurring: true, recurrenceId: null });

        expect(() => validateBackupImportPayload({
            version: '3.0',
            exportDate: '2026-06-01T00:00:00.000Z',
            data: {
                projects: [],
                clients: [],
                tasks: [],
                timeEntries: [],
                timers: [],
                invoices: [],
                businessInfos: [],
                businessBrandAssets: [],
                paymentMethods: [],
                invoiceTemplates: [],
                emailTemplates: [],
                expenses: [activeExpense, archivedExpense],
                expenseRecurrences: [],
                expenseCategories: [],
                plannerAttachments: [],
                dailyGoals: [],
                taxReturnPeriods: [],
                preferences: {},
            },
        })).not.toThrow();
    });
});
