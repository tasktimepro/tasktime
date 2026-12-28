import {
    ChartBarIcon,
    ClockIcon,
    DocumentTextIcon,
    HandCoinsIcon,
    ReceiptTextIcon,
    SheetIcon,
    UserGroupIcon,
} from '@/components/ui/icons';

export const ALLOWED_REPORT_SECTIONS = [
    'overview',
    'monthly',
    'invoices',
    'outstanding',
    'expenses',
    'hours',
    'to-invoice',
    'tax',
    'statement',
    'work-summary',
] as const;

export type ReportSectionId = typeof ALLOWED_REPORT_SECTIONS[number];

export type ReportPrimaryTabId =
    | 'overview'
    | 'monthly'
    | 'invoices'
    | 'expenses'
    | 'hours'
    | 'tax'
    | 'statement';

export type ReportSubTab = {
    value: ReportSectionId;
    label: string;
};

export type ReportPrimaryTab = {
    value: ReportPrimaryTabId;
    label: string;
    icon: typeof ChartBarIcon;
    defaultSection: ReportSectionId;
    sections: readonly ReportSectionId[];
    subTabs?: readonly ReportSubTab[];
};

/**
 * Seven clean top-level tabs that preserve all 10 legacy `?section=` URL deep links.
 */
export const REPORT_PRIMARY_TABS: readonly ReportPrimaryTab[] = [
    {
        value: 'overview',
        label: 'Overview',
        icon: ChartBarIcon,
        defaultSection: 'overview',
        sections: ['overview'],
    },
    {
        value: 'monthly',
        label: 'Monthly',
        icon: ReceiptTextIcon,
        defaultSection: 'monthly',
        sections: ['monthly'],
    },
    {
        value: 'invoices',
        label: 'Invoices',
        icon: DocumentTextIcon,
        defaultSection: 'invoices',
        sections: ['invoices', 'outstanding'],
        subTabs: [
            { value: 'invoices', label: 'Issued Register' },
            { value: 'outstanding', label: 'Outstanding & Aging' },
        ],
    },
    {
        value: 'expenses',
        label: 'Expenses',
        icon: HandCoinsIcon,
        defaultSection: 'expenses',
        sections: ['expenses'],
    },
    {
        value: 'hours',
        label: 'Time',
        icon: ClockIcon,
        defaultSection: 'hours',
        sections: ['hours', 'to-invoice'],
        subTabs: [
            { value: 'hours', label: 'Hours Worked' },
            { value: 'to-invoice', label: 'To Invoice' },
        ],
    },
    {
        value: 'tax',
        label: 'Tax',
        icon: SheetIcon,
        defaultSection: 'tax',
        sections: ['tax'],
    },
    {
        value: 'statement',
        label: 'Client Reports',
        icon: UserGroupIcon,
        defaultSection: 'statement',
        sections: ['statement', 'work-summary'],
        subTabs: [
            { value: 'statement', label: 'Client Statement' },
            { value: 'work-summary', label: 'Work Summary' },
        ],
    },
] as const;

const ALLOWED_SECTION_SET = new Set<string>(ALLOWED_REPORT_SECTIONS);

export const isAllowedReportSection = (section: string | null | undefined): section is ReportSectionId => {
    return typeof section === 'string' && ALLOWED_SECTION_SET.has(section);
};

export const normalizeReportSection = (section: string | null | undefined): ReportSectionId => {
    return isAllowedReportSection(section) ? section : 'overview';
};

export const resolvePrimaryReportTab = (section: string | null | undefined): ReportPrimaryTabId => {
    const normalized = normalizeReportSection(section);
    const matchingTab = REPORT_PRIMARY_TABS.find((tab) => tab.sections.includes(normalized));

    return matchingTab ? matchingTab.value : 'overview';
};

export const getReportSubTabs = (section: string | null | undefined): readonly ReportSubTab[] => {
    const primaryId = resolvePrimaryReportTab(section);
    const matchingTab = REPORT_PRIMARY_TABS.find((tab) => tab.value === primaryId);

    return matchingTab?.subTabs ?? [];
};

export const resolveDefaultSectionForPrimaryTab = (primaryTab: string): ReportSectionId => {
    const matchingTab = REPORT_PRIMARY_TABS.find((tab) => tab.value === primaryTab);

    return matchingTab ? matchingTab.defaultSection : 'overview';
};
