import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

const pad2 = (value) => String(value).padStart(2, '0');
const round2 = (value) => Math.round(value * 100) / 100;

const toStorageDate = (date) => {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
};

const makeLocalDate = (year, monthIndex, day) => {
    const lastDay = new Date(year, monthIndex + 1, 0).getDate();
    return new Date(year, monthIndex, Math.min(Math.max(1, day), lastDay), 10, 0, 0, 0);
};

const shiftMonths = (referenceDate, deltaMonths) => {
    return new Date(referenceDate.getFullYear(), referenceDate.getMonth() + deltaMonths, 1, 10, 0, 0, 0);
};

const parseReferenceDate = (dateArg) => {
    if (!dateArg) {
        return new Date();
    }

    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateArg);

    if (!match) {
        throw new Error(`Invalid --date value "${dateArg}". Expected YYYY-MM-DD.`);
    }

    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0, 0);
};

/**
 * Generate a rich, deterministic 12-month TaskTime Pro v1.5 backup JSON payload
 * suitable for local UI previews of Dashboard, Expenses, Invoices, and Reports.
 */
export function buildDemoWorkspaceBackup(referenceDate = new Date()) {
    const baseCreatedAt = shiftMonths(referenceDate, -12).getTime();
    const todayStr = toStorageDate(referenceDate);

    const businessInfos = [
        {
            id: 'demo-biz-studio',
            title: 'Northstar Product Studio',
            name: 'Northstar Product Studio',
            businessName: 'Northstar Product Studio d.o.o.',
            email: 'billing@northstar-studio.example',
            phone: '+386 1 555 0142',
            address: 'Slovenska cesta 54',
            city: 'Ljubljana',
            zip: '1000',
            country: 'SI',
            vat: 'SI84729104',
            isDefault: true,
            taxEnabled: true,
            taxLabel: 'VAT',
            taxRate: 22,
            createdAt: baseCreatedAt,
        },
        {
            id: 'demo-biz-advisory',
            title: 'Northstar Advisory Lab',
            name: 'Northstar Advisory Lab',
            businessName: 'Northstar Advisory Lab Ltd.',
            email: 'advisory@northstar-studio.example',
            address: 'Republic Street 88',
            city: 'Valletta',
            zip: 'VLT 1117',
            country: 'MT',
            vat: 'MT29481032',
            isDefault: false,
            taxEnabled: true,
            taxLabel: 'VAT',
            taxRate: 18,
            createdAt: baseCreatedAt,
        },
    ];

    const paymentMethods = [
        {
            id: 'demo-pm-sepa',
            title: 'SEPA Business Account',
            name: 'SEPA Business Account',
            fullName: 'Northstar Product Studio d.o.o.',
            bank: 'Nordic Commerce Bank',
            iban: 'SI56020100012345678',
            swift: 'LJBASI2X',
            instructions: 'Please reference the invoice number on transfer.',
            custom: [],
            isDefault: true,
            createdAt: baseCreatedAt,
        },
    ];

    const invoiceTemplates = [
        {
            id: 'demo-tpl-default',
            name: 'Standard Consulting Invoice',
            prefix: 'INV-',
            invoiceNumberFormat: 'INV-{year}-{sequential}',
            invoiceNumberPrefix: 'INV',
            invoiceNumberSuffix: '',
            useSequentialNumbers: true,
            sequentialNumberStart: 1,
            sequentialNumberDigits: 3,
            currentSequentialNumber: 260,
            dueDateType: 'fixed-days',
            dueDateDays: 14,
            defaultNotes: 'Thank you for your business. Payment due within 14 days.',
            defaultTaxRate: 22,
            defaultDueDays: 14,
            isDefault: true,
            layoutStyle: 'neutral',
            logoPlacement: 'invoice-left-logo-right',
            brandingOptions: {
                showBusinessLogo: true,
                useBusinessPrimaryColor: true,
            },
            showBillingPeriod: true,
            showProjectTitle: true,
            createdAt: baseCreatedAt,
        },
    ];

    const clients = [
        {
            id: 'demo-client-lumina',
            title: 'Lumina Analytics',
            clientName: 'Lumina Analytics d.o.o.',
            contactPerson: 'Maya Kovac',
            email: 'finance@lumina-analytics.example',
            city: 'Ljubljana',
            country: 'SI',
            vat: 'SI19283746',
            defaultHourlyRate: 115,
            hourlyRate: 115,
            defaultCurrency: 'EUR',
            disableTax: false,
            createdAt: baseCreatedAt,
        },
        {
            id: 'demo-client-nordic',
            title: 'Nordic Grid Systems',
            clientName: 'Nordic Grid Systems GmbH',
            contactPerson: 'Lukas Weber',
            email: 'ap@nordicgrid.example',
            city: 'Munich',
            country: 'DE',
            vat: 'DE298374651',
            defaultHourlyRate: 125,
            hourlyRate: 125,
            defaultCurrency: 'EUR',
            disableTax: true,
            createdAt: baseCreatedAt,
        },
        {
            id: 'demo-client-harbor',
            title: 'Harborline Logistics',
            clientName: 'Harborline Logistics B.V.',
            contactPerson: 'Sanne de Vries',
            email: 'invoices@harborline.example',
            city: 'Rotterdam',
            country: 'NL',
            vat: 'NL823491023B01',
            defaultHourlyRate: 105,
            hourlyRate: 105,
            defaultCurrency: 'EUR',
            disableTax: true,
            createdAt: baseCreatedAt,
        },
        {
            id: 'demo-client-canyon',
            title: 'Canyon Cloud Inc.',
            clientName: 'Canyon Cloud Inc.',
            contactPerson: 'Jordan Brooks',
            email: 'accounts@canyoncloud.example',
            city: 'Austin',
            state: 'TX',
            country: 'US',
            defaultHourlyRate: 140,
            hourlyRate: 140,
            defaultCurrency: 'USD',
            disableTax: true,
            createdAt: baseCreatedAt,
        },
        {
            id: 'demo-client-veloce',
            title: 'Veloce Studio',
            clientName: 'Veloce Studio d.o.o.',
            contactPerson: 'Nika Horvat',
            email: 'studio@veloce.example',
            city: 'Maribor',
            country: 'SI',
            vat: 'SI55443322',
            defaultHourlyRate: 95,
            hourlyRate: 95,
            defaultCurrency: 'EUR',
            disableTax: false,
            createdAt: baseCreatedAt,
        },
    ];

    const projects = [
        {
            id: 'demo-proj-lumina-web',
            title: 'Lumina Analytics Dashboard',
            description: 'Real-time BI workspace and reporting frontend.',
            preferredClientId: 'demo-client-lumina',
            hourlyRate: 115,
            flatRate: false,
            isPersonal: false,
            color: '#3b82f6',
            budgetAmount: 18000,
            invoiceIds: [],
            createdAt: baseCreatedAt,
        },
        {
            id: 'demo-proj-nordic-portal',
            title: 'Nordic Telemetry Portal',
            description: 'Grid monitoring alerts and live operator console.',
            preferredClientId: 'demo-client-nordic',
            hourlyRate: 125,
            flatRate: false,
            isPersonal: false,
            color: '#10b981',
            budgetAmount: 24000,
            invoiceIds: [],
            createdAt: baseCreatedAt,
        },
        {
            id: 'demo-proj-harbor-fleet',
            title: 'Harborline Fleet Tracker',
            description: 'Dispatch scheduling and route ETA optimization.',
            preferredClientId: 'demo-client-harbor',
            hourlyRate: 105,
            flatRate: false,
            isPersonal: false,
            color: '#f59e0b',
            budgetAmount: 14000,
            invoiceIds: [],
            createdAt: baseCreatedAt,
        },
        {
            id: 'demo-proj-canyon-api',
            title: 'Canyon Billing API',
            description: 'Usage metering pipeline and webhook reliability.',
            preferredClientId: 'demo-client-canyon',
            hourlyRate: 140,
            flatRate: false,
            isPersonal: false,
            color: '#8b5cf6',
            budgetAmount: 20000,
            invoiceIds: [],
            createdAt: baseCreatedAt,
        },
        {
            id: 'demo-proj-veloce-ds',
            title: 'Veloce Design System',
            description: 'Accessible React component library & tokens.',
            preferredClientId: 'demo-client-veloce',
            hourlyRate: 95,
            flatRate: false,
            isPersonal: false,
            color: '#ec4899',
            budgetAmount: 9500,
            invoiceIds: [],
            createdAt: baseCreatedAt,
        },
        {
            id: 'demo-proj-internal',
            title: 'Internal Ops & R&D',
            description: 'Studio tooling, proposals, and engineering prototypes.',
            preferredClientId: null,
            hourlyRate: null,
            flatRate: false,
            isPersonal: true,
            color: '#64748b',
            invoiceIds: [],
            createdAt: baseCreatedAt,
        },
    ];

    const tasks = [
        { id: 'demo-task-lumina-charts', projectId: 'demo-proj-lumina-web', title: 'Executive overview charts', billable: true, completed: false, createdAt: baseCreatedAt },
        { id: 'demo-task-lumina-api', projectId: 'demo-proj-lumina-web', title: 'Aggregation query caching', billable: true, completed: true, createdAt: baseCreatedAt },
        { id: 'demo-task-lumina-sync', projectId: 'demo-proj-lumina-web', title: 'Weekly planning & scope review', billable: false, completed: false, createdAt: baseCreatedAt },
        { id: 'demo-task-nordic-ui', projectId: 'demo-proj-nordic-portal', title: 'Operator alert console', billable: true, completed: false, createdAt: baseCreatedAt },
        { id: 'demo-task-nordic-perf', projectId: 'demo-proj-nordic-portal', title: 'Stream ingestion optimization', billable: true, completed: true, createdAt: baseCreatedAt },
        { id: 'demo-task-harbor-map', projectId: 'demo-proj-harbor-fleet', title: 'Live vessel map filters', billable: true, completed: false, createdAt: baseCreatedAt },
        { id: 'demo-task-canyon-hooks', projectId: 'demo-proj-canyon-api', title: 'Idempotent webhook workers', billable: true, completed: false, createdAt: baseCreatedAt },
        { id: 'demo-task-veloce-tokens', projectId: 'demo-proj-veloce-ds', title: 'Dark theme contrast audit', billable: true, completed: false, createdAt: baseCreatedAt },
        { id: 'demo-task-internal-admin', projectId: 'demo-proj-internal', title: 'Bookkeeping & client proposals', billable: false, completed: false, createdAt: baseCreatedAt },
        { id: 'demo-task-internal-rnd', projectId: 'demo-proj-internal', title: 'Local-first sync experiments', billable: false, completed: false, createdAt: baseCreatedAt },
    ];

    const expenseCategories = [
        { id: 'demo-cat-cloud', name: 'Cloud & Hosting', color: '#3b82f6', group: 'Infrastructure', isDefault: false, archived: false, createdAt: baseCreatedAt },
        { id: 'demo-cat-saas', name: 'Software & SaaS', color: '#8b5cf6', group: 'Operations', isDefault: false, archived: false, createdAt: baseCreatedAt },
        { id: 'demo-cat-office', name: 'Coworking & Office', color: '#10b981', group: 'Workspace', isDefault: false, archived: false, createdAt: baseCreatedAt },
        { id: 'demo-cat-travel', name: 'Travel & Client Meetings', color: '#f59e0b', group: 'Travel', isDefault: false, archived: false, createdAt: baseCreatedAt },
        { id: 'demo-cat-hardware', name: 'Hardware & Gear', color: '#0ea5e9', group: 'Equipment', isDefault: false, archived: false, createdAt: baseCreatedAt },
        { id: 'demo-cat-legal', name: 'Accounting & Legal', color: '#ec4899', group: 'Services', isDefault: false, archived: false, createdAt: baseCreatedAt },
    ];

    const q1Start = shiftMonths(referenceDate, -9);
    const q1End = makeLocalDate(shiftMonths(referenceDate, -7).getFullYear(), shiftMonths(referenceDate, -7).getMonth(), 31);
    const q2Start = shiftMonths(referenceDate, -6);
    const q2End = makeLocalDate(shiftMonths(referenceDate, -4).getFullYear(), shiftMonths(referenceDate, -4).getMonth(), 31);
    const q3Start = shiftMonths(referenceDate, -3);
    const q3End = makeLocalDate(shiftMonths(referenceDate, -1).getFullYear(), shiftMonths(referenceDate, -1).getMonth(), 31);

    const taxReturnPeriods = [
        {
            id: 'demo-tax-period-1',
            title: 'VAT Return Period 1',
            type: 'vat',
            startDate: toStorageDate(q1Start),
            endDate: toStorageDate(q1End),
            businessInfoId: 'demo-biz-studio',
            status: 'paid',
            filedAt: q1End.getTime() + 10 * DAY_MS,
            paidAt: q1End.getTime() + 15 * DAY_MS,
            createdAt: q1End.getTime(),
        },
        {
            id: 'demo-tax-period-2',
            title: 'VAT Return Period 2',
            type: 'vat',
            startDate: toStorageDate(q2Start),
            endDate: toStorageDate(q2End),
            businessInfoId: 'demo-biz-studio',
            status: 'filed',
            filedAt: q2End.getTime() + 10 * DAY_MS,
            createdAt: q2End.getTime(),
        },
        {
            id: 'demo-tax-period-3',
            title: 'VAT Return Period 3',
            type: 'vat',
            startDate: toStorageDate(q3Start),
            endDate: toStorageDate(q3End),
            businessInfoId: 'demo-biz-studio',
            status: 'draft',
            createdAt: q3End.getTime(),
        },
    ];

    const invoices = [];
    const timeEntries = [];
    const expenses = [];
    const projectInvoiceMap = new Map(projects.map((project) => [project.id, []]));

    // Seasonal revenue multiplier across 12 months (index 0 = oldest, 11 = current month)
    const monthlyVolume = [0.76, 0.84, 0.92, 0.88, 1.02, 0.96, 1.08, 1.15, 1.05, 1.22, 1.28, 0.94];
    let invoiceSeq = 201;
    let entrySeq = 1;
    let expenseSeq = 1;

    const addInvoice = (invoice) => {
        invoices.push(invoice);
        if (invoice.projectId && projectInvoiceMap.has(invoice.projectId)) {
            projectInvoiceMap.get(invoice.projectId).push(invoice.id);
        }
    };

    for (let monthIndex = 0; monthIndex < 12; monthIndex += 1) {
        const offset = monthIndex - 11; // -11 .. 0
        const monthStart = shiftMonths(referenceDate, offset);
        const year = monthStart.getFullYear();
        const month = monthStart.getMonth();
        const factor = monthlyVolume[monthIndex];
        const isCurrentMonth = offset === 0;
        const isLastMonth = offset === -1;

        const periodStartStr = toStorageDate(makeLocalDate(year, month, 1));
        const periodEndStr = toStorageDate(makeLocalDate(year, month, 31));

        // 1) Domestic EU-VAT client: Lumina Analytics (EUR, 22% VAT)
        {
            const hours = Math.round(22 * factor);
            const rate = 115;
            const subtotal = round2(hours * rate);
            const tax = round2(subtotal * 0.22);
            const total = round2(subtotal + tax);
            const issueDate = makeLocalDate(year, month, isCurrentMonth ? Math.min(referenceDate.getDate(), 12) : 24);
            const dueDate = new Date(issueDate.getTime() + 14 * DAY_MS);
            const invId = `demo-inv-${invoiceSeq}`;
            const invNumber = `INV-${year}-${pad2(invoiceSeq)}`;
            invoiceSeq += 1;

            const isPaid = !isCurrentMonth;
            const paidAt = isPaid ? new Date(issueDate.getTime() + 5 * DAY_MS).getTime() : null;

            addInvoice({
                id: invId,
                projectId: 'demo-proj-lumina-web',
                projectIds: ['demo-proj-lumina-web'],
                clientId: 'demo-client-lumina',
                businessInfoId: 'demo-biz-studio',
                invoiceNumber: invNumber,
                date: toStorageDate(issueDate),
                dueDate: toStorageDate(dueDate),
                status: isPaid ? 'paid' : 'sent',
                items: [{
                    description: 'Lumina Analytics Dashboard — Engineering & Charts',
                    quantity: hours,
                    rate,
                    amount: subtotal,
                    projectId: 'demo-proj-lumina-web',
                    taskId: 'demo-task-lumina-charts',
                    lineType: 'task',
                }],
                subtotal,
                tax,
                taxRate: 22,
                total,
                currency: 'EUR',
                paymentMethodId: 'demo-pm-sepa',
                billingPeriodStart: periodStartStr,
                billingPeriodEnd: periodEndStr,
                paidAt,
                sentAt: issueDate.getTime(),
                createdAt: issueDate.getTime(),
            });

            // Split hours across 4 realistic work sessions in that month
            const sessionHours = [Math.floor(hours * 0.3), Math.floor(hours * 0.25), Math.floor(hours * 0.25), hours - Math.floor(hours * 0.3) - Math.floor(hours * 0.25) * 2];
            sessionHours.forEach((sessionHour, idx) => {
                if (sessionHour <= 0) return;
                const dayNum = Math.min(3 + idx * 5, isCurrentMonth ? Math.max(1, referenceDate.getDate() - 1) : 22);
                const start = makeLocalDate(year, month, dayNum).getTime();
                timeEntries.push({
                    id: `demo-entry-${entrySeq++}`,
                    taskId: idx % 2 === 0 ? 'demo-task-lumina-charts' : 'demo-task-lumina-api',
                    start,
                    end: start + sessionHour * HOUR_MS,
                    note: 'Dashboard widgets and report aggregation',
                    billedInvoiceId: isPaid ? invId : null,
                    billedHourlyRate: isPaid ? rate : null,
                    billedAt: isPaid ? issueDate.getTime() : null,
                    createdAt: start,
                });
            });
        }

        // 2) EU Cross-Border B2B client: Nordic Grid Systems (EUR, 0% reverse charge)
        {
            const hours = Math.round(18 * factor);
            const rate = 125;
            const subtotal = round2(hours * rate);
            const issueDate = makeLocalDate(year, month, isCurrentMonth ? Math.min(referenceDate.getDate(), 10) : 21);
            const dueDate = new Date(issueDate.getTime() + 14 * DAY_MS);
            const invId = `demo-inv-${invoiceSeq}`;
            const invNumber = `INV-${year}-${pad2(invoiceSeq)}`;
            invoiceSeq += 1;

            // Keep offset === -2 unpaid & overdue (31–60d bucket) and current month unpaid (Not due)
            const isOverdueSample = offset === -2;
            const isPaid = !isCurrentMonth && !isOverdueSample;
            const paidAt = isPaid ? new Date(issueDate.getTime() + 6 * DAY_MS).getTime() : null;

            addInvoice({
                id: invId,
                projectId: 'demo-proj-nordic-portal',
                projectIds: ['demo-proj-nordic-portal'],
                clientId: 'demo-client-nordic',
                businessInfoId: 'demo-biz-studio',
                invoiceNumber: invNumber,
                date: toStorageDate(issueDate),
                dueDate: toStorageDate(dueDate),
                status: isPaid ? 'paid' : 'sent',
                items: [{
                    description: 'Nordic Telemetry Portal — Console & Streaming',
                    quantity: hours,
                    rate,
                    amount: subtotal,
                    projectId: 'demo-proj-nordic-portal',
                    taskId: 'demo-task-nordic-ui',
                    lineType: 'task',
                }],
                subtotal,
                tax: 0,
                taxRate: 0,
                total: subtotal,
                currency: 'EUR',
                paymentMethodId: 'demo-pm-sepa',
                billingPeriodStart: periodStartStr,
                billingPeriodEnd: periodEndStr,
                paidAt,
                sentAt: issueDate.getTime(),
                createdAt: issueDate.getTime(),
            });

            const sessionA = Math.floor(hours / 2);
            const sessionB = hours - sessionA;
            [sessionA, sessionB].forEach((sessionHour, idx) => {
                if (sessionHour <= 0) return;
                const dayNum = Math.min(6 + idx * 8, isCurrentMonth ? Math.max(1, referenceDate.getDate() - 1) : 20);
                const start = makeLocalDate(year, month, dayNum).getTime() + 2 * HOUR_MS;
                timeEntries.push({
                    id: `demo-entry-${entrySeq++}`,
                    taskId: idx === 0 ? 'demo-task-nordic-ui' : 'demo-task-nordic-perf',
                    start,
                    end: start + sessionHour * HOUR_MS,
                    note: 'Telemetry alerts & pipeline throughput',
                    billedInvoiceId: isPaid || isOverdueSample ? invId : null,
                    billedHourlyRate: isPaid || isOverdueSample ? rate : null,
                    billedAt: isPaid || isOverdueSample ? issueDate.getTime() : null,
                    createdAt: start,
                });
            });
        }

        // 3) Non-EU USD client: Canyon Cloud Inc. (USD with EUR payment snapshot!)
        if (monthIndex % 2 === 0 || isLastMonth || isCurrentMonth) {
            const hours = Math.round(14 * factor);
            const rate = 140;
            const subtotal = round2(hours * rate);
            const eurEquivalent = round2(subtotal * 0.92);
            const issueDate = makeLocalDate(year, month, isCurrentMonth ? Math.min(referenceDate.getDate(), 8) : 18);
            const dueDate = new Date(issueDate.getTime() + 14 * DAY_MS);
            const invId = `demo-inv-${invoiceSeq}`;
            const invNumber = `INV-${year}-${pad2(invoiceSeq)}`;
            invoiceSeq += 1;

            // Leave offset === -1 unpaid & slightly overdue (1-30d) on Harborline instead; pay Canyon for clean FX snapshot
            const isPaid = !isCurrentMonth;
            const paidAt = isPaid ? new Date(issueDate.getTime() + 4 * DAY_MS).getTime() : null;

            addInvoice({
                id: invId,
                projectId: 'demo-proj-canyon-api',
                projectIds: ['demo-proj-canyon-api'],
                clientId: 'demo-client-canyon',
                businessInfoId: 'demo-biz-advisory',
                invoiceNumber: invNumber,
                date: toStorageDate(issueDate),
                dueDate: toStorageDate(dueDate),
                status: isPaid ? 'paid' : 'sent',
                items: [{
                    description: 'Canyon Billing API — Webhook Reliability',
                    quantity: hours,
                    rate,
                    amount: subtotal,
                    projectId: 'demo-proj-canyon-api',
                    taskId: 'demo-task-canyon-hooks',
                    lineType: 'task',
                }],
                subtotal,
                tax: 0,
                taxRate: 0,
                total: subtotal,
                currency: 'USD',
                paymentMethodId: 'demo-pm-sepa',
                billingPeriodStart: periodStartStr,
                billingPeriodEnd: periodEndStr,
                paidAt,
                paymentCurrencySnapshot: isPaid ? {
                    capturedAt: paidAt,
                    sourceCurrency: 'USD',
                    sourceAmount: subtotal,
                    preferredCurrencyAtPayment: 'EUR',
                    preferredCurrencyAmount: eurEquivalent,
                } : null,
                sentAt: issueDate.getTime(),
                createdAt: issueDate.getTime(),
            });

            const dayNum = Math.min(11, isCurrentMonth ? Math.max(1, referenceDate.getDate() - 1) : 15);
            const start = makeLocalDate(year, month, dayNum).getTime();
            timeEntries.push({
                id: `demo-entry-${entrySeq++}`,
                taskId: 'demo-task-canyon-hooks',
                start,
                end: start + Math.min(hours, 8) * HOUR_MS,
                note: 'Idempotency key storage & retry backoff',
                billedInvoiceId: isPaid ? invId : null,
                billedHourlyRate: isPaid ? rate : null,
                billedAt: isPaid ? issueDate.getTime() : null,
                createdAt: start,
            });
        }

        // 4) Harborline Logistics (EU NL, 0% VAT) + Veloce Studio (SI, 22% VAT) alternating + aging examples
        if (monthIndex % 2 === 1 || isLastMonth) {
            const hours = Math.round(12 * factor);
            const rate = 105;
            const subtotal = round2(hours * rate);
            const issueDate = makeLocalDate(year, month, isLastMonth ? 12 : 19);
            const dueDate = new Date(issueDate.getTime() + 14 * DAY_MS);
            const invId = `demo-inv-${invoiceSeq}`;
            const invNumber = `INV-${year}-${pad2(invoiceSeq)}`;
            invoiceSeq += 1;

            // Keep Last Month's Harborline invoice open & overdue (1–30d aging bucket!)
            const isOverdueLastMonth = isLastMonth;
            const isPaid = !isOverdueLastMonth && !isCurrentMonth;
            const paidAt = isPaid ? new Date(issueDate.getTime() + 7 * DAY_MS).getTime() : null;

            addInvoice({
                id: invId,
                projectId: 'demo-proj-harbor-fleet',
                projectIds: ['demo-proj-harbor-fleet'],
                clientId: 'demo-client-harbor',
                businessInfoId: 'demo-biz-studio',
                invoiceNumber: invNumber,
                date: toStorageDate(issueDate),
                dueDate: toStorageDate(dueDate),
                status: isPaid ? 'paid' : 'sent',
                items: [{
                    description: 'Harborline Fleet Tracker — Route Filters',
                    quantity: hours,
                    rate,
                    amount: subtotal,
                    projectId: 'demo-proj-harbor-fleet',
                    taskId: 'demo-task-harbor-map',
                    lineType: 'task',
                }],
                subtotal,
                tax: 0,
                taxRate: 0,
                total: subtotal,
                currency: 'EUR',
                paymentMethodId: 'demo-pm-sepa',
                billingPeriodStart: periodStartStr,
                billingPeriodEnd: periodEndStr,
                paidAt,
                sentAt: issueDate.getTime(),
                createdAt: issueDate.getTime(),
            });

            const dayNum = Math.min(14, isCurrentMonth ? Math.max(1, referenceDate.getDate() - 1) : 14);
            const start = makeLocalDate(year, month, dayNum).getTime();
            timeEntries.push({
                id: `demo-entry-${entrySeq++}`,
                taskId: 'demo-task-harbor-map',
                start,
                end: start + Math.min(hours, 7) * HOUR_MS,
                note: 'Vessel filter clustering and map legend',
                billedInvoiceId: invId,
                billedHourlyRate: rate,
                billedAt: issueDate.getTime(),
                createdAt: start,
            });
        }

        // 5) Domestic small client Veloce Studio (SI, 22% VAT) — plus 61-90d overdue sample & 1 canceled audit sample
        if (offset === -3 || isLastMonth) {
            const hours = 9;
            const rate = 95;
            const subtotal = round2(hours * rate);
            const tax = round2(subtotal * 0.22);
            const total = round2(subtotal + tax);
            const issueDate = makeLocalDate(year, month, 16);
            const dueDate = new Date(issueDate.getTime() + 14 * DAY_MS);
            const invId = `demo-inv-${invoiceSeq}`;
            const invNumber = `INV-${year}-${pad2(invoiceSeq)}`;
            invoiceSeq += 1;

            const isOldOverdue = offset === -3;
            const paidAt = isOldOverdue ? null : new Date(issueDate.getTime() + 8 * DAY_MS).getTime();

            addInvoice({
                id: invId,
                projectId: 'demo-proj-veloce-ds',
                projectIds: ['demo-proj-veloce-ds'],
                clientId: 'demo-client-veloce',
                // Deliberately omit businessInfoId on one older overdue invoice so Needs Review lights up!
                businessInfoId: isOldOverdue ? null : 'demo-biz-studio',
                invoiceNumber: invNumber,
                date: toStorageDate(issueDate),
                dueDate: toStorageDate(dueDate),
                status: isOldOverdue ? 'sent' : 'paid',
                items: [{
                    description: 'Veloce Design System — Accessibility & Contrast',
                    quantity: hours,
                    rate,
                    amount: subtotal,
                    projectId: 'demo-proj-veloce-ds',
                    taskId: 'demo-task-veloce-tokens',
                    lineType: 'task',
                }],
                subtotal,
                tax,
                taxRate: 22,
                total,
                currency: 'EUR',
                paymentMethodId: 'demo-pm-sepa',
                billingPeriodStart: periodStartStr,
                billingPeriodEnd: periodEndStr,
                paidAt,
                sentAt: issueDate.getTime(),
                createdAt: issueDate.getTime(),
            });
        }

        // 6) Add 1 Canceled audit invoice in Last Month (verifies audit retention + zero financial impact)
        if (isLastMonth) {
            const issueDate = makeLocalDate(year, month, 20);
            const invId = `demo-inv-${invoiceSeq}`;
            const invNumber = `INV-${year}-${pad2(invoiceSeq)}`;
            invoiceSeq += 1;

            addInvoice({
                id: invId,
                projectId: 'demo-proj-lumina-web',
                projectIds: ['demo-proj-lumina-web'],
                clientId: 'demo-client-lumina',
                businessInfoId: 'demo-biz-studio',
                invoiceNumber: invNumber,
                date: toStorageDate(issueDate),
                dueDate: toStorageDate(new Date(issueDate.getTime() + 14 * DAY_MS)),
                status: 'canceled',
                canceledAt: issueDate.getTime() + DAY_MS,
                cancellationReason: 'Replaced with consolidated monthly invoice',
                items: [{
                    description: 'Duplicate milestone billing draft',
                    quantity: 5,
                    rate: 115,
                    amount: 575,
                    projectId: 'demo-proj-lumina-web',
                    lineType: 'custom',
                }],
                subtotal: 575,
                tax: 126.5,
                taxRate: 22,
                total: 701.5,
                currency: 'EUR',
                createdAt: issueDate.getTime(),
            });
        }

        // 7) Non-billable internal + client review sessions every month (gives ~82-88% utilization!)
        {
            const internalStart = makeLocalDate(year, month, Math.min(8, isCurrentMonth ? Math.max(1, referenceDate.getDate() - 1) : 8)).getTime();
            timeEntries.push({
                id: `demo-entry-${entrySeq++}`,
                taskId: 'demo-task-internal-admin',
                start: internalStart,
                end: internalStart + 4 * HOUR_MS,
                note: 'Monthly admin, proposals, and planning',
                createdAt: internalStart,
            });

            const rndStart = makeLocalDate(year, month, Math.min(17, isCurrentMonth ? Math.max(1, referenceDate.getDate()) : 17)).getTime();
            timeEntries.push({
                id: `demo-entry-${entrySeq++}`,
                taskId: monthIndex % 2 === 0 ? 'demo-task-internal-rnd' : 'demo-task-lumina-sync',
                start: rndStart,
                end: rndStart + 3 * HOUR_MS,
                note: 'Architecture prototype & sync review',
                createdAt: rndStart,
            });
        }

        // 8) Extra uninvoiced billable sessions in Last Month and Current Month (lights up "To Invoice"!)
        if (isLastMonth || isCurrentMonth) {
            const unbilledDay = isCurrentMonth ? Math.max(1, referenceDate.getDate() - 2) : 27;
            const baseStart = makeLocalDate(year, month, unbilledDay).getTime();

            timeEntries.push({
                id: `demo-entry-${entrySeq++}`,
                taskId: 'demo-task-lumina-charts',
                start: baseStart,
                end: baseStart + 4.5 * HOUR_MS,
                note: 'Additional executive KPI sparklines & export dropdown',
                billedInvoiceId: null,
                createdAt: baseStart,
            });
            timeEntries.push({
                id: `demo-entry-${entrySeq++}`,
                taskId: 'demo-task-veloce-tokens',
                start: baseStart + DAY_MS,
                end: baseStart + DAY_MS + 3.5 * HOUR_MS,
                note: 'Table density refinement and mobile overflow polish',
                billedInvoiceId: null,
                createdAt: baseStart + DAY_MS,
            });
        }

        // 9) Monthly Expenses across categories & tax claim states
        const claimPeriodId = offset <= -7
            ? 'demo-tax-period-1'
            : offset <= -4
                ? 'demo-tax-period-2'
                : null;
        const claimStatus = claimPeriodId ? 'claimed' : 'unclaimed';

        const monthlyExpenseTemplates = [
            {
                title: 'Cloud Infrastructure & Managed DB',
                supplierName: 'CloudScale Europe',
                categoryId: 'demo-cat-cloud',
                gross: round2(290 + (monthIndex % 4) * 35),
                taxRate: 22,
                day: 4,
                businessId: 'demo-biz-studio',
                isRecurring: true,
                recurrenceId: 'demo-rec-cloud',
            },
            {
                title: 'Coworking Studio Desk',
                supplierName: 'Hub Central Ljubljana',
                categoryId: 'demo-cat-office',
                gross: 420,
                taxRate: 22,
                day: 2,
                businessId: 'demo-biz-studio',
                isRecurring: true,
                recurrenceId: 'demo-rec-office',
            },
            {
                title: 'Design, AI & Developer Tools',
                supplierName: 'Linear / Figma / GitHub',
                categoryId: 'demo-cat-saas',
                gross: round2(165 + (monthIndex % 3) * 20),
                taxRate: 22,
                day: 9,
                businessId: 'demo-biz-studio',
            },
            {
                title: 'Monthly Bookkeeping Retainer',
                supplierName: 'Kovac Accounting',
                categoryId: 'demo-cat-legal',
                gross: 244,
                taxRate: 22,
                day: 15,
                businessId: 'demo-biz-studio',
            },
        ];

        if (monthIndex % 3 === 1 || isLastMonth) {
            monthlyExpenseTemplates.push({
                title: 'Client Workshop Train & Hotel',
                supplierName: 'EuroRail & Boutique Stay',
                categoryId: 'demo-cat-travel',
                gross: round2(340 + (monthIndex % 2) * 85),
                taxRate: 9.5,
                day: 19,
                businessId: 'demo-biz-studio',
                clientId: 'demo-client-nordic',
                projectId: 'demo-proj-nordic-portal',
                billable: isLastMonth,
            });
        }

        if (monthIndex === 5 || monthIndex === 10) {
            monthlyExpenseTemplates.push({
                title: 'External Monitor & Dock Upgrade',
                supplierName: 'ProTech Gear',
                categoryId: 'demo-cat-hardware',
                gross: 680,
                taxRate: 22,
                day: 13,
                businessId: 'demo-biz-studio',
            });
        }

        monthlyExpenseTemplates.forEach((tpl) => {
            const expDate = makeLocalDate(year, month, Math.min(tpl.day, isCurrentMonth ? referenceDate.getDate() : tpl.day));
            const dateStr = toStorageDate(expDate);
            if (dateStr > todayStr) {
                return;
            }

            const net = round2(tpl.gross / (1 + tpl.taxRate / 100));
            const isMissingTaxSample = isLastMonth && tpl.categoryId === 'demo-cat-saas';

            expenses.push({
                id: `demo-exp-${expenseSeq++}`,
                title: tpl.title,
                supplierName: tpl.supplierName,
                date: dateStr,
                paidOn: dateStr,
                paymentStatus: 'paid',
                paymentMode: 'manual',
                currency: 'EUR',
                amount: tpl.gross,
                amountExcludingTax: isMissingTaxSample ? null : net,
                taxRate: isMissingTaxSample ? null : tpl.taxRate,
                taxLabel: isMissingTaxSample ? null : `VAT ${tpl.taxRate}%`,
                isTaxExempt: false,
                taxClaimStatus: claimStatus,
                taxClaimPeriodId: claimPeriodId,
                taxClaimedAt: claimPeriodId ? expDate.getTime() + 14 * DAY_MS : null,
                businessId: tpl.businessId,
                clientId: tpl.clientId || null,
                projectId: tpl.projectId || null,
                categoryId: tpl.categoryId,
                isPersonal: false,
                billable: Boolean(tpl.billable),
                billingStatus: 'unbilled',
                isRecurring: Boolean(tpl.isRecurring),
                recurrenceId: tpl.recurrenceId || null,
                amountType: 'fixed',
                createdAt: expDate.getTime(),
            });
        });
    }

    // Attach invoiceIds back onto projects so referential integrity is 100% consistent
    projects.forEach((project) => {
        project.invoiceIds = projectInvoiceMap.get(project.id) || [];
    });

    const expenseRecurrences = [
        {
            id: 'demo-rec-office',
            title: 'Coworking Studio Desk',
            supplierName: 'Hub Central Ljubljana',
            currency: 'EUR',
            amount: 420,
            amountType: 'fixed',
            paymentMode: 'manual',
            repeat: 'monthly',
            monthlyType: 'specific',
            monthlyDay: 2,
            startDate: toStorageDate(shiftMonths(referenceDate, -11)),
            businessId: 'demo-biz-studio',
            categoryId: 'demo-cat-office',
            isPersonal: false,
            billable: false,
            isTaxExempt: false,
            amountExcludingTax: 344.26,
            taxLabel: 'VAT 22%',
            taxRate: 22,
            lastGeneratedDate: toStorageDate(makeLocalDate(referenceDate.getFullYear(), referenceDate.getMonth(), 2)),
            active: true,
            createdAt: baseCreatedAt,
        },
        {
            id: 'demo-rec-cloud',
            title: 'Cloud Infrastructure & Managed DB',
            supplierName: 'CloudScale Europe',
            currency: 'EUR',
            amount: 325,
            amountType: 'fixed',
            paymentMode: 'auto',
            repeat: 'monthly',
            monthlyType: 'specific',
            monthlyDay: 4,
            startDate: toStorageDate(shiftMonths(referenceDate, -11)),
            businessId: 'demo-biz-studio',
            categoryId: 'demo-cat-cloud',
            isPersonal: false,
            billable: false,
            isTaxExempt: false,
            amountExcludingTax: 266.39,
            taxLabel: 'VAT 22%',
            taxRate: 22,
            lastGeneratedDate: toStorageDate(makeLocalDate(referenceDate.getFullYear(), referenceDate.getMonth(), 4)),
            active: true,
            createdAt: baseCreatedAt,
        },
    ];

    return {
        version: '1.5',
        exportDate: referenceDate.toISOString(),
        backupType: 'manual',
        projects,
        tasks,
        timeEntries,
        invoices,
        paymentMethods,
        expenseCategories,
        taxReturnPeriods,
        businessInfos,
        businessBrandAssets: [],
        clients,
        invoiceTemplates,
        emailTemplates: [],
        expenses,
        expenseRecurrences,
        dailyGoals: [],
        plannerAttachments: [],
        preferences: {
            currency: 'EUR',
            theme: 'dark',
            onboardingCompleted: true,
        },
    };
}

function runCli() {
    const args = process.argv.slice(2);
    let outputPath = 'artifacts/demo-workspace.json';
    let dateArg = null;

    for (let i = 0; i < args.length; i += 1) {
        if (args[i] === '--output' && args[i + 1]) {
            outputPath = args[i + 1];
            i += 1;
        } else if (args[i].startsWith('--output=')) {
            outputPath = args[i].slice('--output='.length);
        } else if (args[i] === '--date' && args[i + 1]) {
            dateArg = args[i + 1];
            i += 1;
        } else if (args[i].startsWith('--date=')) {
            dateArg = args[i].slice('--date='.length);
        }
    }

    const referenceDate = parseReferenceDate(dateArg);
    const payload = buildDemoWorkspaceBackup(referenceDate);
    const resolvedOutput = path.resolve(process.cwd(), outputPath);

    fs.mkdirSync(path.dirname(resolvedOutput), { recursive: true });
    fs.writeFileSync(resolvedOutput, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');

    process.stdout.write([
        `Demo workspace backup generated: ${outputPath}`,
        `  Businesses: ${payload.businessInfos.length} | Clients: ${payload.clients.length} | Projects: ${payload.projects.length} | Tasks: ${payload.tasks.length}`,
        `  Invoices: ${payload.invoices.length} | Expenses: ${payload.expenses.length} | Time entries: ${payload.timeEntries.length} | Tax periods: ${payload.taxReturnPeriods.length}`,
        '',
        'Quick local Pro preview:',
        '  1. Start local app without billing gate: make stop && make dev-core',
        '  2. Open http://localhost:3101/account?section=data (use an incognito/fresh profile to keep real data untouched)',
        `  3. Import ${outputPath}, then open http://localhost:3101/reports`,
        '',
    ].join('\n'));
}

const isDirectExecution = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
    runCli();
}
