import { describe, expect, it } from 'vitest';
import { buildDemoWorkspaceBackup } from '../../scripts/generate-demo-data.mjs';
import { parseBackupImportJson } from './backupData';

describe('generate-demo-data script', () => {
    it('generates a rich 12-month backup payload that passes strict v1.5 backup import validation', () => {
        const referenceDate = new Date(2026, 11, 27, 12, 0, 0);
        const payload = buildDemoWorkspaceBackup(referenceDate);
        const validated = parseBackupImportJson(JSON.stringify(payload));

        expect(validated.businessInfos.length).toBeGreaterThanOrEqual(2);
        expect(validated.clients.length).toBeGreaterThanOrEqual(5);
        expect(validated.projects.length).toBeGreaterThanOrEqual(6);
        expect(validated.invoices.length).toBeGreaterThanOrEqual(30);
        expect(validated.expenses.length).toBeGreaterThanOrEqual(50);
        expect(validated.timeEntries.length).toBeGreaterThanOrEqual(80);
        expect(validated.taxReturnPeriods.length).toBeGreaterThanOrEqual(3);

        // Verify mix of invoice states, multi-currency snapshot, and uninvoiced billable work
        expect(validated.invoices.some((inv) => inv.status === 'paid')).toBe(true);
        expect(validated.invoices.some((inv) => inv.status === 'sent')).toBe(true);
        expect(validated.invoices.some((inv) => inv.status === 'canceled')).toBe(true);
        expect(validated.invoices.some((inv) => inv.currency === 'USD' && inv.paymentCurrencySnapshot)).toBe(true);
        expect(validated.timeEntries.some((entry) => !entry.billedInvoiceId)).toBe(true);
        expect(validated.expenses.some((exp) => exp.billable && exp.billingStatus === 'unbilled')).toBe(true);
        expect(validated.invoiceTemplates[0]?.invoiceNumberFormat).toBe('INV-{year}-{sequential}');
        expect(validated.invoiceTemplates[0]?.dueDateType).toBe('fixed-days');
        expect(validated.invoiceTemplates[0]?.createdAt).toBeTypeOf('number');
    });
});
