import { describe, expect, it } from 'vitest';
import {
    ALLOWED_REPORT_SECTIONS,
    getReportSubTabs,
    isAllowedReportSection,
    normalizeReportSection,
    REPORT_PRIMARY_TABS,
    resolveDefaultSectionForPrimaryTab,
    resolvePrimaryReportTab,
} from './reportNavigation';

describe('reportNavigation', () => {
    it('exposes 7 clean primary tabs while keeping all 10 legacy sections allowed', () => {
        expect(REPORT_PRIMARY_TABS).toHaveLength(7);
        expect(ALLOWED_REPORT_SECTIONS).toHaveLength(10);

        for (const section of ALLOWED_REPORT_SECTIONS) {
            expect(isAllowedReportSection(section)).toBe(true);
            expect(normalizeReportSection(section)).toBe(section);
        }

        expect(isAllowedReportSection('invalid')).toBe(false);
        expect(normalizeReportSection('invalid')).toBe('overview');
        expect(normalizeReportSection(null)).toBe('overview');
    });

    it('maps child sections to their parent primary tab and exposes matching sub-tabs', () => {
        expect(resolvePrimaryReportTab('invoices')).toBe('invoices');
        expect(resolvePrimaryReportTab('outstanding')).toBe('invoices');
        expect(getReportSubTabs('outstanding').map((tab) => tab.value)).toEqual(['invoices', 'outstanding']);

        expect(resolvePrimaryReportTab('hours')).toBe('hours');
        expect(resolvePrimaryReportTab('to-invoice')).toBe('hours');
        expect(getReportSubTabs('to-invoice').map((tab) => tab.value)).toEqual(['hours', 'to-invoice']);

        expect(resolvePrimaryReportTab('statement')).toBe('statement');
        expect(resolvePrimaryReportTab('work-summary')).toBe('statement');
        expect(getReportSubTabs('work-summary').map((tab) => tab.value)).toEqual(['statement', 'work-summary']);

        expect(getReportSubTabs('overview')).toEqual([]);
        expect(resolveDefaultSectionForPrimaryTab('hours')).toBe('hours');
        expect(resolveDefaultSectionForPrimaryTab('unknown')).toBe('overview');
    });
});
