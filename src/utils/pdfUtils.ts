import html2pdf from 'html2pdf.js';
import DOMPurify from 'dompurify';
import { DEFAULT_CURRENCY, getCurrencySymbol, roundMinorUnits } from './currencyUtils';
import { formatBillingPeriodLabel } from './billingPeriodUtils';
import { toDisplayDate } from './dateUtils';
import { isInvoiceCanceled } from './invoiceUtils';
import { captureDebugBundleIncident } from '@/utils/debugbundle';
import type {
    InvoiceBrandingSnapshot,
    InvoiceTemplateBrandingOptions,
    InvoiceTemplateLayoutStyle,
    InvoiceTemplateLogoPlacement,
} from '@/stores/yjs/types';
import {
    DEFAULT_INVOICE_LAYOUT_STYLE,
    DEFAULT_INVOICE_LOGO_PLACEMENT,
    normalizeInvoiceLayoutStyle,
    normalizeInvoiceLogoPlacement,
} from '@/utils/invoiceBranding';

type InvoiceTask = {
    id: string;
    title: string;
    projectId?: string | null;
    projectTitle?: string;
    projectHourlyRate?: number | string;
    projectFlatRate?: boolean;
    hours?: number | string;
    hourlyRate?: number | string;
    flatRate?: number | string;
    quantity?: number | string;
    useFlatRate?: boolean;
    isMerged?: boolean;
    mergedSubtasks?: InvoiceTask[];
};

type InvoiceExpenseItem = {
    id: string;
    title: string;
    amount: number;
    date?: string;
    supplierName?: string | null;
    projectId?: string | null;
    projectTitle?: string;
    originalAmount?: number;
    originalCurrency?: string;
    exchangeRate?: number;
};

type InvoiceProjectBreakdown = {
    projectId: string;
    projectTitle: string;
    clientId: string;
    pricingMode: 'hourly' | 'flat' | 'mixed';
    tasks?: InvoiceTask[];
    expenseItems?: InvoiceExpenseItem[];
    totalHours: number;
    subtotal: number;
    allocatedDiscount?: number;
    allocatedShipping?: number;
    allocatedTax?: number;
    allocatedTotal?: number;
};

type ProjectInfo = {
    title?: string;
    hourlyRate?: number | string;
};

type ClientInfo = {
    name?: string;
    contactPerson?: string;
    email?: string;
    address?: string;
    city?: string;
    state?: string;
    zip?: string;
    country?: string;
};

type BusinessInfo = {
    businessName?: string;
    address?: string;
    city?: string;
    state?: string;
    zip?: string;
    country?: string;
    email?: string;
    phone?: string;
    registrationNumber?: string;
    vat?: string;
    taxNumber?: string;
    custom?: Array<{ label: string; value: string }>;
    branding?: {
        primaryColor?: string | null;
        logoAssetId?: string | null;
    };
};

type InvoiceTemplateInfo = {
    id?: string | null;
    brandingOptions?: InvoiceTemplateBrandingOptions;
    layoutStyle?: InvoiceTemplateLayoutStyle;
    logoPlacement?: InvoiceTemplateLogoPlacement;
    showBillingPeriod?: boolean;
    showProjectTitle?: boolean;
};

type PaymentMethodInfo = {
    fullName?: string;
    bank?: string;
    iban?: string;
    swift?: string;
    bankAddress?: string;
    paypal?: string;
    custom?: Array<{ label: string; value: string }>;
};

type InvoiceData = {
    documentMode?: 'invoice' | 'quote';
    status?: 'draft' | 'sent' | 'paid' | 'overdue' | 'canceled';
    project?: ProjectInfo;
    projectId?: string | null;
    projectIds?: string[];
    projectBreakdowns?: InvoiceProjectBreakdown[];
    clientExpenseItems?: InvoiceExpenseItem[];
    invoiceOnlyExpenseItems?: InvoiceExpenseItem[];
    client: ClientInfo;
    tasks: InvoiceTask[];
    additionalTasks?: InvoiceTask[];
    expenseItems?: InvoiceExpenseItem[];
    items?: Array<{
        description: string;
        quantity: number;
        rate: number;
        amount: number;
        projectId?: string;
        taskId?: string;
        expenseId?: string;
        supplierName?: string | null;
        lineType?: 'project' | 'project-subtotal' | 'task' | 'expense' | 'custom';
        pricingMode?: 'hourly' | 'flat' | 'mixed';
    }>;
    note?: string;
    notes?: string;
    totalHours?: number | string;
    total?: number;
    totalAmount?: number;
    invoiceNumber?: string;
    date?: string;
    dueDate?: string;
    paymentMethod?: PaymentMethodInfo;
    businessInfo?: BusinessInfo;
    subtotal?: number;
    discount?: number;
    shipping?: number;
    tax?: number;
    taxRate?: number;
    taxLabel?: string;
    taskFlatRates?: Record<string, number | string>;
    taskHourlyRates?: Record<string, number | string>;
    billingPeriodPreset?: string | null;
    billingPeriodStart?: string | null;
    billingPeriodEnd?: string | null;
    currency?: string;
    template?: InvoiceTemplateInfo | null;
    templateId?: string | null;
    brandingSnapshot?: InvoiceBrandingSnapshot | null;
    brandingLogoDataUrl?: string | null;
};

type StoredInvoice = InvoiceData & {
    clientId?: string | null;
    invoiceNumber?: string;
    htmlContent?: string | null;
    canceledAt?: number | null;
    cancellationReason?: string | null;
};

type StoredBusinessBrandAsset = {
    id: string;
    dataUrl: string;
    archivedAt?: number | null;
};

type StoredClient = {
    id: string;
    clientName?: string;
    contactPerson?: string;
    email?: string;
    address?: string;
    city?: string;
    state?: string;
    zip?: string;
    country?: string;
};

type PdfMargin = number | [number, number] | [number, number, number, number];

type PdfOptions = {
    margin?: PdfMargin;
    filename?: string;
    image?: {
        type: 'jpeg' | 'png' | 'webp';
        quality: number;
    };
    html2canvas?: {
        scale: number;
        onclone?: (doc: Document) => void;
    };
    pagebreak?: {
        mode?: Array<'avoid-all' | 'css' | 'legacy'>;
        avoid?: string[];
    };
    jsPDF?: {
        unit: string;
        format: [number, number];
        orientation: 'portrait' | 'landscape';
    };
};

const PDF_INCIDENT_THROTTLE_MS = 15 * 60 * 1000;
const PDF_SIGNATURE_BYTES = [0x25, 0x50, 0x44, 0x46, 0x2D]; // %PDF-
const PDF_EOF_MARKER_BYTES = [0x25, 0x25, 0x45, 0x4F, 0x46]; // %%EOF
const PDF_EOF_SEARCH_WINDOW_BYTES = 1024;

const captureInvoicePdfIncident = ({
    incidentKey,
    message,
    error,
    context,
}: {
    incidentKey: string;
    message: string;
    error: unknown;
    context: Record<string, boolean | number | string | null>;
}) => {
    captureDebugBundleIncident({
        incidentKey,
        name: 'TaskTimeInvoicePdfFailure',
        message,
        error,
        context,
        throttleMs: PDF_INCIDENT_THROTTLE_MS,
    });
};

const startsWithBytes = (bytes: Uint8Array, expected: number[]): boolean => (
    expected.every((value, index) => bytes[index] === value)
);

const includesBytes = (bytes: Uint8Array, expected: number[]): boolean => {
    const lastStartIndex = bytes.length - expected.length;

    for (let startIndex = 0; startIndex <= lastStartIndex; startIndex += 1) {
        if (expected.every((value, offset) => bytes[startIndex + offset] === value)) {
            return true;
        }
    }

    return false;
};

/**
 * Reject non-PDF or obviously truncated output before it leaves the browser.
 */
const validateGeneratedPdfBlob = async (blob: Blob): Promise<void> => {
    let bytes: Uint8Array;

    try {
        bytes = await new Promise<Uint8Array>((resolve, reject) => {
            const reader = new FileReader();

            reader.onload = () => {
                if (reader.result instanceof ArrayBuffer) {
                    resolve(new Uint8Array(reader.result));
                    return;
                }

                reject(new Error('Failed to read generated PDF bytes'));
            };
            reader.onerror = () => reject(new Error('Failed to read generated PDF bytes'));
            reader.readAsArrayBuffer(blob);
        });
    } catch (error) {
        captureInvoicePdfIncident({
            incidentKey: 'invoice.pdf_integrity_validation_failed',
            message: 'TaskTime Pro could not validate a generated invoice PDF',
            error,
            context: {
                operation: 'integrity',
                check: 'read',
            },
        });
        throw error;
    }

    if (!startsWithBytes(bytes, PDF_SIGNATURE_BYTES)) {
        const error = new Error('Generated PDF has an invalid file signature');

        captureInvoicePdfIncident({
            incidentKey: 'invoice.pdf_integrity_validation_failed',
            message: 'TaskTime Pro generated an invalid invoice PDF',
            error,
            context: {
                operation: 'integrity',
                check: 'signature',
            },
        });
        throw error;
    }

    const tailStart = Math.max(0, bytes.length - PDF_EOF_SEARCH_WINDOW_BYTES);
    const tailBytes = bytes.subarray(tailStart);

    if (!includesBytes(tailBytes, PDF_EOF_MARKER_BYTES)) {
        const error = new Error('Generated PDF is missing end-of-file marker');

        captureInvoicePdfIncident({
            incidentKey: 'invoice.pdf_integrity_validation_failed',
            message: 'TaskTime Pro generated an incomplete invoice PDF',
            error,
            context: {
                operation: 'integrity',
                check: 'end-of-file',
            },
        });
        throw error;
    }
};

/** Force the cloned html2canvas document into light mode so PDFs are never
 *  rendered with the app's dark-mode colours. */
const forceLightModeOnClone = (doc: Document): void => {
    doc.documentElement.style.colorScheme = 'light';
    doc.documentElement.style.backgroundColor = '#ffffff';
    doc.documentElement.style.color = '#111827';
    doc.body.style.backgroundColor = '#ffffff';
    doc.body.style.color = '#111827';
};

/**
 * Build sanitized PDF generator options once so all PDF flows stay aligned.
 */
const buildPdfContext = (
    htmlContent: string,
    filename?: string,
    options: PdfOptions = {}
) => {
    if (!htmlContent) {
        throw new Error('No HTML content provided');
    }

    const defaultOptions: PdfOptions = {
        margin: [10, 20, 10, 20],  // top, right, bottom, left margins in mm
        filename: filename,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, onclone: forceLightModeOnClone },
        pagebreak: { mode: ['css', 'legacy'], avoid: ['.invoice-project-section', '.invoice-totals', '.invoice-note', '.invoice-payment-section', '.invoice-task-table tr'] },
        jsPDF: { unit: 'mm', format: [229, 297], orientation: 'portrait' }
    };

    const finalOptions = {
        ...defaultOptions,
        ...options,
        html2canvas: { ...defaultOptions.html2canvas, ...(options.html2canvas || {}) },
        pagebreak: { ...defaultOptions.pagebreak, ...(options.pagebreak || {}) },
    };

    const sanitizedHtml = DOMPurify.sanitize(htmlContent, {
        USE_PROFILES: { html: true },
        ADD_TAGS: ['style'],
        FORCE_BODY: true,
    });

    return {
        finalOptions,
        sanitizedHtml,
    };
};

/**
 * Generate and download a PDF from HTML content
 * @param {string} htmlContent - The HTML content to convert to PDF
 * @param {string} filename - The filename for the PDF download
 * @param {Object} options - PDF generation options
 */
export const generatePDF = (
    htmlContent: string,
    filename = 'invoice.pdf',
    options: PdfOptions = {}
): Promise<void> => {
    return new Promise((resolve, reject) => {
        try {
            const { finalOptions, sanitizedHtml } = buildPdfContext(htmlContent, filename, options);

            html2pdf()
                .set(finalOptions)
                .from(sanitizedHtml)
                .save()
                .then(() => {
                    resolve();
                })
                .catch((error: unknown) => {
                    console.error('PDF generation failed:', error);
                    captureInvoicePdfIncident({
                        incidentKey: 'invoice.pdf_generation_failed',
                        message: 'TaskTime Pro invoice PDF generation failed',
                        error,
                        context: {
                            operation: 'download',
                            hasCustomOptions: Object.keys(options).length > 0,
                            hasFilename: Boolean(filename),
                        },
                    });
                    reject(error);
                });
        } catch (error) {
            console.error('PDF generation error:', error);
            captureInvoicePdfIncident({
                incidentKey: 'invoice.pdf_generation_failed',
                message: 'TaskTime Pro invoice PDF generation failed',
                error,
                context: {
                    operation: 'download',
                    hasCustomOptions: Object.keys(options).length > 0,
                    hasFilename: Boolean(filename),
                },
            });
            reject(error);
        }
    });
};

/**
 * Generate a PDF blob from HTML content without downloading it.
 */
export const generatePDFBlob = (
    htmlContent: string,
    options: PdfOptions = {}
): Promise<Blob> => {
    return new Promise((resolve, reject) => {
        try {
            const { finalOptions, sanitizedHtml } = buildPdfContext(htmlContent, undefined, options);

            html2pdf()
                .set(finalOptions)
                .from(sanitizedHtml)
                .outputPdf('blob')
                .then((blob: Blob) => {
                    resolve(blob);
                })
                .catch((error: unknown) => {
                    captureInvoicePdfIncident({
                        incidentKey: 'invoice.pdf_blob_generation_failed',
                        message: 'TaskTime Pro invoice PDF blob generation failed',
                        error,
                        context: {
                            operation: 'blob',
                            hasCustomOptions: Object.keys(options).length > 0,
                        },
                    });
                    reject(error);
                });
        } catch (error) {
            captureInvoicePdfIncident({
                incidentKey: 'invoice.pdf_blob_generation_failed',
                message: 'TaskTime Pro invoice PDF blob generation failed',
                error,
                context: {
                    operation: 'blob',
                    hasCustomOptions: Object.keys(options).length > 0,
                },
            });
            reject(error);
        }
    });
};

/**
 * Generate a PDF as a base64 string (for email attachment)
 */
export const generatePDFBase64 = async (htmlContent: string): Promise<string> => {
    const blob = await generatePDFBlob(htmlContent);

    await validateGeneratedPdfBlob(blob);

    return new Promise((resolve, reject) => {
        const reader = new FileReader();

        reader.onload = () => {
            const dataUrl = reader.result as string;
            // Strip data:application/pdf;base64, prefix
            const base64 = dataUrl.split(',')[1];
            resolve(base64);
        };

        reader.onerror = () => {
            const error = new Error('Failed to convert PDF to base64');
            captureInvoicePdfIncident({
                incidentKey: 'invoice.pdf_base64_generation_failed',
                message: 'TaskTime Pro invoice PDF base64 conversion failed',
                error,
                context: {
                    operation: 'base64',
                },
            });
            reject(error);
        };
        reader.readAsDataURL(blob);
    });
};

const DEFAULT_INVOICE_ACCENT_COLOR = '#111827';

const resolveInvoiceBranding = (invoiceData: InvoiceData) => {
    const templateBranding = invoiceData.template?.brandingOptions;
    const existingSnapshot = invoiceData.brandingSnapshot;
    const primaryColor = existingSnapshot?.primaryColor
        ?? invoiceData.businessInfo?.branding?.primaryColor
        ?? null;
    const logoAssetId = existingSnapshot?.logoAssetId
        ?? invoiceData.businessInfo?.branding?.logoAssetId
        ?? null;

    return {
        layoutStyle: normalizeInvoiceLayoutStyle(existingSnapshot?.layoutStyle || invoiceData.template?.layoutStyle || DEFAULT_INVOICE_LAYOUT_STYLE),
        logoPlacement: normalizeInvoiceLogoPlacement(existingSnapshot?.logoPlacement || invoiceData.template?.logoPlacement || DEFAULT_INVOICE_LOGO_PLACEMENT),
        showBusinessLogo: existingSnapshot?.showBusinessLogo ?? templateBranding?.showBusinessLogo ?? true,
        useBusinessPrimaryColor: existingSnapshot?.useBusinessPrimaryColor ?? templateBranding?.useBusinessPrimaryColor ?? true,
        primaryColor,
        logoAssetId,
    };
};

const getLayoutTokens = (layoutStyle: InvoiceTemplateLayoutStyle) => {
    if (layoutStyle === 'neutral') {
        return {
            tableHeaderBackground: 'transparent',
            tableHeaderTextColor: '#9ca3af',
            tableHeaderBorderBottom: '1px solid #ddd',
            tableHeaderTypographyStyle: 'font-size: 13px; font-weight: 400; text-transform: uppercase; letter-spacing: 0.12em;',
            rowBorderColor: null,
            totalsContainerStyle: 'border-top: 1px solid #ddd; padding-top: 8px;',
            totalDividerStyle: 'padding-top: 10px;',
            paymentSectionStyle: 'margin-top: 10px; padding-top: 30px;',
            paymentCardStyle: 'padding: 0; display: flex; flex-direction: column; gap: 6px;',
        };
    }

    return {
        tableHeaderBackground: '#f8f9fa',
        tableHeaderTextColor: '#111827',
        tableHeaderBorderBottom: '1px solid #ddd',
        tableHeaderTypographyStyle: '',
        rowBorderColor: null,
        totalsContainerStyle: 'border-top: 1px solid #ddd; padding-top: 8px;',
        totalDividerStyle: 'padding-top: 10px;',
        paymentSectionStyle: 'margin-top: 10px; padding-top: 30px;',
        paymentCardStyle: 'background-color: #f8f9fa; padding: 15px; border-radius: 5px; display: flex; flex-direction: column; gap: 0;',
    };
};

const getHeaderPlacement = (logoPlacement: InvoiceTemplateLogoPlacement) => {
    const normalizedPlacement = normalizeInvoiceLogoPlacement(logoPlacement);

    if (normalizedPlacement === 'invoice-left-logo-right') {
        return {
            invoiceAlign: 'left',
            justifyContent: 'space-between',
            logoFirst: false,
        };
    }

    if (normalizedPlacement === 'invoice-center-logo-center') {
        return {
            invoiceAlign: 'center',
            justifyContent: 'center',
            logoFirst: true,
        };
    }

    return {
        invoiceAlign: 'right',
        justifyContent: 'space-between',
        logoFirst: true,
    };
};

/**
 * Create invoice HTML template
 * @param {Object} invoiceData - Invoice data object
 * @returns {string} HTML string for the invoice
 */
export const createInvoiceHTML = (invoiceData: InvoiceData): string => {
    const {
        documentMode = 'invoice',
        status,
        project,
        projectBreakdowns = [],
        clientExpenseItems = [],
        invoiceOnlyExpenseItems = [],
        client,
        tasks: originalTasks = [],
        additionalTasks: originalAdditionalTasks = [],
        expenseItems = [],
        note = '',
        totalHours,
        total,
        totalAmount,
        invoiceNumber,
        date,
        dueDate,
        paymentMethod,
        businessInfo,
        subtotal,
        discount,
        shipping,
        tax,
        taxRate,
        taxLabel,
        taskFlatRates = {},
        taskHourlyRates = {},
        billingPeriodPreset,
        billingPeriodStart,
        billingPeriodEnd,
        currency = DEFAULT_CURRENCY,
        brandingLogoDataUrl = null,
    } = invoiceData;
    const resolvedTotal = typeof total === 'number' ? total : (typeof totalAmount === 'number' ? totalAmount : 0);
    const isQuoteDocument = documentMode === 'quote';
    const isDraftDocument = !isQuoteDocument && status === 'draft';
    const documentLabel = isQuoteDocument ? 'Quote' : isDraftDocument ? 'Draft' : 'Invoice';
    const documentTitle = documentLabel.toUpperCase();
    const partyToLabel = isQuoteDocument ? 'Quote To:' : 'Invoice To:';
    const partyFromLabel = isQuoteDocument ? 'Quote From:' : 'Invoice From:';
    const formatTaxRateDisplay = (rate: unknown) => {
        const numeric = Number(rate);
        if (!Number.isFinite(numeric)) return '0.0';
        const exact = Number(numeric.toFixed(4));
        const oneDecimal = Number(numeric.toFixed(1));
        return exact === oneDecimal ? numeric.toFixed(1) : String(exact);
    };
    const formatQuantityDisplay = (qty: number) => {
        if (!Number.isFinite(qty)) return '1';
        return Number.isInteger(qty) ? qty.toFixed(0) : String(Number(qty.toFixed(2)));
    };
    const resolveExplicitNumber = (...candidates: unknown[]): number => {
        for (const candidate of candidates) {
            if (candidate === undefined || candidate === null || candidate === '') continue;
            const parsed = typeof candidate === 'number' ? candidate : parseFloat(String(candidate));
            if (Number.isFinite(parsed)) return parsed;
        }
        return 0;
    };

    // Filter out subtasks that are already merged into parent tasks
    const mergedTaskIds = new Set<string>();
    originalTasks.forEach(task => {
        if (task.isMerged && task.mergedSubtasks && task.mergedSubtasks.length > 0) {
            task.mergedSubtasks.forEach(subtask => mergedTaskIds.add(subtask.id));
        }
    });

    const tasks = originalTasks.filter(task => !mergedTaskIds.has(task.id));
    const expenseAdditionalTasks: InvoiceTask[] = expenseItems.map((expense) => ({
        id: `expense-${expense.id}`,
        title: `${expense.title}${expense.supplierName ? ` • ${expense.supplierName}` : ''}`,
        flatRate: expense.amount,
        quantity: 1,
        useFlatRate: true
    }));

    const additionalTasks: InvoiceTask[] = [...originalAdditionalTasks, ...expenseAdditionalTasks].filter(task => !mergedTaskIds.has(task.id));
    const allTasks = [...tasks, ...additionalTasks];
    const usesFlatRateForTask = (task: InvoiceTask) => {
        const hasExplicitFlatRate = task.flatRate !== undefined;
        return task.useFlatRate === true || (task.useFlatRate !== false && hasExplicitFlatRate);
    };
    const hasFlatTasks = allTasks.some((task) => usesFlatRateForTask(task));
    const hasHourlyTasks = allTasks.some((task) => !usesFlatRateForTask(task));
    const hasTotalHoursValue = totalHours !== undefined && totalHours !== null;
    const parsedTotalHours = parseFloat(String(totalHours ?? 0)) || 0;
    const branding = resolveInvoiceBranding(invoiceData);
    const layoutTokens = getLayoutTokens(branding.layoutStyle);
    const headerPlacement = getHeaderPlacement(branding.logoPlacement);
    const isCenteredHeader = headerPlacement.justifyContent === 'center';
    const isMinimalLayout = branding.layoutStyle === 'neutral';
    const showBillingPeriod = isQuoteDocument ? false : (invoiceData.template?.showBillingPeriod ?? true);
    const showProjectTitle = invoiceData.template?.showProjectTitle ?? true;
    const billingPeriodLabel = showBillingPeriod
        ? formatBillingPeriodLabel({
            preset: billingPeriodPreset || undefined,
            startDate: billingPeriodStart || '',
            endDate: billingPeriodEnd || '',
        })
        : '';
    const minimalLabelStyle = 'color: #9ca3af; font-size: 13px; font-weight: 400; text-transform: uppercase; letter-spacing: 0.12em;';
    const invoiceTitleStyle = isMinimalLayout
        ? 'color: #111827; margin-bottom: 10px; font-size: 25px; font-weight: 400; letter-spacing: 0.12em;'
        : 'color: #333; margin-bottom: 10px; font-size: 28px; font-weight: bold;';
    const escapeInvoiceHtml = (value: unknown): string => String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');

    const SAFE_HEX_COLOR_PATTERN = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
    const SAFE_LOGO_DATA_URL_PATTERN = /^data:image\/(?:svg\+xml|png|jpeg|webp)(?:;charset=[^;,\s"'<>]+)?(?:;base64)?,[^\s"'<>]+$/i;

    const sanitizeCssHexColor = (value: unknown): string | null => {
        if (typeof value !== 'string') return null;
        const trimmed = value.trim();
        return SAFE_HEX_COLOR_PATTERN.test(trimmed) ? trimmed : null;
    };

    const sanitizeLogoDataUrl = (value: unknown): string | null => {
        if (typeof value !== 'string') return null;
        const trimmed = value.trim();
        return SAFE_LOGO_DATA_URL_PATTERN.test(trimmed) ? trimmed : null;
    };

    const safePrimaryColor = sanitizeCssHexColor(branding.primaryColor);
    const safeLogoDataUrl = sanitizeLogoDataUrl(brandingLogoDataUrl);
    const topAccentBarMarkup = branding.useBusinessPrimaryColor && safePrimaryColor
        ? `<div style="width: 100%; height: 3px; background-color: ${safePrimaryColor}; margin-bottom: 28px;"></div>`
        : '';
    const logoMarkup = branding.showBusinessLogo && safeLogoDataUrl
        ? `<img src="${escapeInvoiceHtml(safeLogoDataUrl)}" alt="Business logo" style="max-width: 220px; max-height: 72px; object-fit: contain; display: inline-block;" />`
        : '';
    const escapedDate = date ? escapeInvoiceHtml(date) : '';
    const escapedDueDate = dueDate ? escapeInvoiceHtml(dueDate) : '';
    const dateMetaParts = [
        escapedDate ? `Date: ${escapedDate}` : '',
        !isQuoteDocument && escapedDueDate ? `Due Date: ${escapedDueDate}` : '',
    ].filter(Boolean);
    const dateMetaMarkup = isCenteredHeader && dateMetaParts.length > 0
        ? `<p style="color: #666; margin: 0;">${dateMetaParts.join(' &bull; ')}</p>`
        : `
            ${escapedDate ? `<p style="color: #666; margin: 0;">Date: ${escapedDate}</p>` : ''}
            ${!isQuoteDocument && escapedDueDate ? `<p style="color: #666; margin: 0;">Due Date: ${escapedDueDate}</p>` : ''}
        `;
    const billingPeriodMarkup = billingPeriodLabel
        ? `<p style="color: #666; margin: 0;">Billing Period: ${escapeInvoiceHtml(billingPeriodLabel)}</p>`
        : '';
    const projectMarkup = showProjectTitle && project?.title
        ? `<p style="color: #666; margin: 0;">Project: ${escapeInvoiceHtml(project.title)}</p>`
        : '';
    const invoiceMetaMarkup = `
        <div style="text-align: ${headerPlacement.invoiceAlign};">
            <h1 style="${invoiceTitleStyle}">${documentTitle}</h1>
            ${invoiceNumber ? `<p style="color: #666; margin: 0;">${documentLabel}: #${escapeInvoiceHtml(invoiceNumber)}</p>` : ''}
            ${dateMetaMarkup}
            ${billingPeriodMarkup}
            ${projectMarkup}
        </div>
    `;

    const renderHeaderRow = () => {
        const logoBlock = logoMarkup
            ? `<div style="flex: 0 1 auto; text-align: center;">${logoMarkup}</div>`
            : '';
        const invoiceBlock = `<div style="flex: 0 1 auto;${isCenteredHeader ? '' : ' min-width: 240px;'}">${invoiceMetaMarkup}</div>`;
        const rowContent = headerPlacement.logoFirst
            ? `${logoBlock}${invoiceBlock}`
            : `${invoiceBlock}${logoBlock}`;

        if (isCenteredHeader) {
            return `
                <div style="display: flex; justify-content: center; align-items: center;">
                    <div style="display: inline-flex; flex-direction: column; justify-content: center; align-items: center; gap: 12px; max-width: 100%;">
                        ${rowContent}
                    </div>
                </div>
            `;
        }

        return `
            <div style="display: flex; justify-content: ${headerPlacement.justifyContent}; align-items: flex-end; gap: 24px;">
                ${rowContent}
            </div>
        `;
    };

    const renderHeader = () => {
        return `
            <div style="margin-bottom: 40px;">
                ${renderHeaderRow()}
            </div>
        `;
    };

    const partySectionStyle = '';
    const sectionHeadingStyle = isMinimalLayout
        ? `${minimalLabelStyle} margin-bottom: 10px;`
        : 'color: #333; margin-bottom: 10px;';
    const groupedSectionHeadingStyle = 'color: #111827; margin-bottom: 10px; font-size: 16px; font-weight: 400;';
    const tableHeaderBackground = layoutTokens.tableHeaderBackground;
    const tableHeaderTextColor = layoutTokens.tableHeaderTextColor;
    const tableHeaderBorderBottom = layoutTokens.tableHeaderBorderBottom;
    const tableHeaderTypographyStyle = layoutTokens.tableHeaderTypographyStyle;
    const tableStyle = 'width: 100%; border-collapse: collapse; margin-bottom: 20px;';
    const tableHeaderCellPadding = '12px 8px';
    const tableBodyCellPadding = '8px';
    const tableHeaderCellLineHeight = '1.25';
    const tableBodyCellLineHeight = '1.25';
    const noteLineHeight = '1.3';
    const paymentDetailLineHeight = '1.4';
    const rowBorderColor = layoutTokens.rowBorderColor;
    const totalsContainerStyle = layoutTokens.totalsContainerStyle;
    const totalDividerStyle = layoutTokens.totalDividerStyle;
    const noteContainerStyle = 'width: 60%; margin-top: 10px; text-align: left;';
    const paymentSectionStyle = branding.layoutStyle === 'classic' && note.trim().length > 0
        ? 'margin-top: 10px; padding-top: 30px;'
        : layoutTokens.paymentSectionStyle;
    const paymentCardStyle = layoutTokens.paymentCardStyle;
    const paymentHeadingStyle = isMinimalLayout
        ? `${minimalLabelStyle} margin-bottom: 15px;`
        : 'color: #333; margin-bottom: 15px;';
    const minimalPaymentLabelStyle = 'color: inherit; font-weight: 400;';
    const totalTextColor = DEFAULT_INVOICE_ACCENT_COLOR;
    const totalMarginTop = '6px';
    const invoiceDocumentFontFamily = 'Arial, sans-serif';
    const invoiceDocumentPadding = '0 0 12px 0';
    const renderPaymentDetailLine = (label: string, value?: string) => {
        if (!value) {
            return '';
        }

        const safeLabel = escapeInvoiceHtml(label);
        const safeValue = escapeInvoiceHtml(value);
        return `<p style="margin: 0; line-height: ${paymentDetailLineHeight};">${isMinimalLayout ? `<span style="${minimalPaymentLabelStyle}">${safeLabel}:</span> ${safeValue}` : `<strong>${safeLabel}:</strong> ${safeValue}`}</p>`;
    };

    const renderDocumentShell = (
        lineItemsMarkup: string,
        options: {
            showDocumentTotalHours?: boolean;
        } = {}
    ) => `
        <style>
            .invoice-document,
            .invoice-document * {
                box-sizing: border-box;
            }

            .invoice-document {
                width: 100%;
                max-width: none;
                margin: 0;
                padding: ${invoiceDocumentPadding};
                font-size: 16px;
                line-height: 1.35;
                background-color: #ffffff;
                color: #111827;
                color-scheme: light;
                -webkit-text-fill-color: #111827;
                -webkit-print-color-adjust: exact;
                print-color-adjust: exact;
                forced-color-adjust: none;
            }

            .invoice-document p,
            .invoice-document td,
            .invoice-document th,
            .invoice-document table,
            .invoice-document span,
            .invoice-document div,
            .invoice-document strong,
            .invoice-document h1,
            .invoice-document h2,
            .invoice-document h3,
            .invoice-document h4 {
                color: inherit;
                -webkit-text-fill-color: inherit;
            }

            .invoice-task-table tr,
            .invoice-project-section,
            .invoice-totals,
            .invoice-note,
            .invoice-payment-section {
                break-inside: avoid;
                page-break-inside: avoid;
            }
        </style>
        <div class="invoice-document"${isDraftDocument ? ' data-invoice-draft="true"' : ''} style="font-family: ${invoiceDocumentFontFamily}; width: 100%; max-width: none; margin: 0; padding: ${invoiceDocumentPadding}; box-sizing: border-box; background-color: #ffffff; color: #111827; color-scheme: light; -webkit-text-fill-color: #111827; -webkit-print-color-adjust: exact; print-color-adjust: exact; forced-color-adjust: none;">
            ${topAccentBarMarkup}
            ${renderHeader()}

            <div style="display: flex; justify-content: space-between; margin-bottom: 30px;">
                <div style="${partySectionStyle}">
                    <h3 style="${sectionHeadingStyle}">${isMinimalLayout ? partyToLabel : `<strong>${partyToLabel}</strong>`}</h3>
                    <p style="margin: 0; line-height: 1.5;">
                        ${escapeInvoiceHtml(client.name)}<br>
                        ${client.address ? escapeInvoiceHtml(client.address) + '<br>' : ''}
                        ${client.city ? escapeInvoiceHtml(client.city) + ', ' : ''}${client.state ? escapeInvoiceHtml(client.state) + ' ' : ''}${escapeInvoiceHtml(client.zip || '')}${(client.city || client.state || client.zip) && client.country ? '<br>' : ''}
                        ${client.country ? escapeInvoiceHtml(client.country) : ''}
                    </p>
                </div>
                <div style="text-align: right; ${partySectionStyle}">
                    ${businessInfo ? `
                        <h3 style="${sectionHeadingStyle}">${isMinimalLayout ? partyFromLabel : `<strong>${partyFromLabel}</strong>`}</h3>
                        <p style="margin: 0; line-height: 1.5;">
                            ${businessInfo.businessName ? escapeInvoiceHtml(businessInfo.businessName) + '<br>' : ''}
                            ${businessInfo.address ? escapeInvoiceHtml(businessInfo.address) + '<br>' : ''}
                            ${(businessInfo.city || businessInfo.state || businessInfo.zip) ?
                                `${businessInfo.city ? escapeInvoiceHtml(businessInfo.city) + ', ' : ''}${businessInfo.state ? escapeInvoiceHtml(businessInfo.state) + ' ' : ''}${escapeInvoiceHtml(businessInfo.zip || '')}<br>` : ''
                            }
                            ${businessInfo.country ? escapeInvoiceHtml(businessInfo.country) + '<br>' : ''}
                            ${businessInfo.email ? escapeInvoiceHtml(businessInfo.email) + '<br>' : ''}
                            ${businessInfo.phone ? escapeInvoiceHtml(businessInfo.phone) + '<br>' : ''}
                            ${businessInfo.registrationNumber ? 'Reg: ' + escapeInvoiceHtml(businessInfo.registrationNumber) + '<br>' : ''}
                            ${businessInfo.vat ? 'VAT: ' + escapeInvoiceHtml(businessInfo.vat) + '<br>' : ''}
                            ${businessInfo.taxNumber ? 'Tax: ' + escapeInvoiceHtml(businessInfo.taxNumber) + '<br>' : ''}
                            ${businessInfo.custom && businessInfo.custom.length > 0 ?
                                businessInfo.custom.map(field => escapeInvoiceHtml(field.label) + ': ' + escapeInvoiceHtml(field.value)).join('<br>') + '<br>' : ''
                            }
                        </p>
                    ` : ''}
                </div>
            </div>
            ${lineItemsMarkup}
            <div class="invoice-totals" style="text-align: right; margin-bottom: 10px;">
                <div style="${totalsContainerStyle}">
                    ${subtotal ? `
                        ${(options.showDocumentTotalHours ?? (hasHourlyTasks && hasTotalHoursValue)) ? `
                            <div style="display: flex; justify-content: flex-end; align-items: baseline; gap: 24px; margin: 5px 0; font-size: 16px;">
                                <span>Total hours: <strong>${parsedTotalHours.toFixed(2)}</strong></span>
                                <span>Subtotal: <strong>${getCurrencySymbol(currency)}${subtotal.toFixed(2)}</strong></span>
                            </div>
                        ` : `
                            <p style="margin: 5px 0; font-size: 16px;">Subtotal: <strong>${getCurrencySymbol(currency)}${subtotal.toFixed(2)}</strong></p>
                        `}

                        ${discount && discount > 0 ? `
                            <p style="margin: 5px 0; font-size: 16px; color: #dc2626;">Discount: <strong>-${getCurrencySymbol(currency)}${discount.toFixed(2)}</strong></p>
                        ` : ''}

                        ${shipping && shipping > 0 ? `
                            <p style="margin: 5px 0; font-size: 16px;">Shipping: <strong>${getCurrencySymbol(currency)}${shipping.toFixed(2)}</strong></p>
                        ` : ''}

                        ${tax && tax > 0 ? `
                            <p style="margin: 5px 0; font-size: 16px;">${escapeInvoiceHtml(taxLabel || 'Tax')} (${formatTaxRateDisplay(taxRate)}%): <strong>${getCurrencySymbol(currency)}${tax.toFixed(2)}</strong></p>
                        ` : ''}

                        <p style="margin: ${totalMarginTop} 0 0 0; font-size: 24px; color: ${totalTextColor}; ${totalDividerStyle}"><strong>Total: ${getCurrencySymbol(currency)}${resolvedTotal.toFixed(2)}</strong></p>
                    ` : `
                        <p style="margin: ${totalMarginTop} 0 0 0; font-size: 24px; color: ${totalTextColor};"><strong>Total${totalHours && parseFloat(String(totalHours)) > 0 ? ` (${parseFloat(String(totalHours)).toFixed(2)} hours)` : ''}: ${getCurrencySymbol(currency)}${resolvedTotal.toFixed(2)}</strong></p>
                    `}
                </div>
            </div>

            ${note ? `
            <div class="invoice-note" style="${noteContainerStyle}">
                <p style="font-style: italic; color: #666; font-size: 14px; line-height: ${noteLineHeight}; margin: 5px 0;">${escapeInvoiceHtml(note)}</p>
            </div>
            ` : ''}

            ${paymentMethod ? `
            <div class="invoice-payment-section" style="${paymentSectionStyle}">
                <h3 style="${paymentHeadingStyle}">${isMinimalLayout ? 'Payment Details:' : '<strong>Payment Details:</strong>'}</h3>
                <div style="${paymentCardStyle}">

                    ${renderPaymentDetailLine('Account Holder', paymentMethod.fullName)}
                    ${renderPaymentDetailLine('Bank', paymentMethod.bank)}
                    ${renderPaymentDetailLine('IBAN', paymentMethod.iban)}
                    ${renderPaymentDetailLine('SWIFT/BIC', paymentMethod.swift)}
                    ${renderPaymentDetailLine('Bank Address', paymentMethod.bankAddress)}
                    ${renderPaymentDetailLine('PayPal', paymentMethod.paypal)}

                    ${paymentMethod.custom && paymentMethod.custom.length > 0 ?
                        paymentMethod.custom.map(field =>
                            renderPaymentDetailLine(field.label, field.value)
                        ).join('') : ''
                    }
                </div>
            </div>
            ` : ''}
        </div>
    `;

    const calculateTaskRow = (task: InvoiceTask, fallbackProject?: ProjectInfo | null) => {
        const hasExplicitFlatRate = task.flatRate !== undefined;
        const usesFlatRate = task.useFlatRate === true || (task.useFlatRate !== false && hasExplicitFlatRate);
        let displayHours = parseFloat(String(task.hours)) || 0;

        if (task.isMerged && task.mergedSubtasks && task.mergedSubtasks.length > 0) {
            const subtaskHours = task.mergedSubtasks.reduce((sum, subtask) => sum + (parseFloat(String(subtask.hours)) || 0), 0);
            displayHours += subtaskHours;
        }

        if (usesFlatRate) {
            const quantity = parseFloat(String(task.quantity)) || 1;
            const flatRateValue = parseFloat(String(task.flatRate)) || 0;

            return {
                usesFlatRate,
                displayHours,
                quantity,
                rateDisplay: `${getCurrencySymbol(currency)}${flatRateValue.toFixed(2)}`,
                amount: roundMinorUnits(flatRateValue * quantity),
            };
        }

        const parentHourlyRate = resolveExplicitNumber(
            task.hourlyRate,
            task.projectHourlyRate,
            fallbackProject?.hourlyRate,
            project?.hourlyRate,
        );
        let amount = (parseFloat(String(task.hours)) || 0) * parentHourlyRate;

        if (task.isMerged && task.mergedSubtasks && task.mergedSubtasks.length > 0) {
            task.mergedSubtasks.forEach((subtask) => {
                const subtaskHours = parseFloat(String(subtask.hours)) || 0;
                const subtaskHourlyRate = resolveExplicitNumber(
                    subtask.hourlyRate,
                    subtask.projectHourlyRate,
                    fallbackProject?.hourlyRate,
                    project?.hourlyRate,
                );
                amount += subtaskHours * subtaskHourlyRate;
            });
        }

        const mergedRates = task.isMerged && task.mergedSubtasks && task.mergedSubtasks.length > 0
            ? task.mergedSubtasks.map((subtask) => resolveExplicitNumber(subtask.hourlyRate, subtask.projectHourlyRate, parentHourlyRate))
            : [];
        const hasMixedRates = mergedRates.some((rate) => rate !== parentHourlyRate);

        return {
            usesFlatRate,
            displayHours,
            quantity: 1,
            rateDisplay: hasMixedRates ? 'Mixed' : `${getCurrencySymbol(currency)}${parentHourlyRate.toFixed(2)}`,
            amount: roundMinorUnits(amount),
        };
    };

    const renderLineItemsTable = (
        sectionTasks: InvoiceTask[] = [],
        sectionExpenses: InvoiceExpenseItem[] = [],
        subtotalLabel = 'Subtotal',
        sectionSubtotal?: number,
        options: {
            showSubtotalRow?: boolean;
        } = {}
    ) => {
        const normalizedExpenseTasks: InvoiceTask[] = sectionExpenses.map((expense) => ({
            id: `expense-${expense.id}`,
            title: `${expense.title}${expense.supplierName ? ` • ${expense.supplierName}` : ''}`,
            flatRate: expense.amount,
            quantity: 1,
            useFlatRate: true,
        }));
        const sectionItems = [...sectionTasks, ...normalizedExpenseTasks];
        const sectionHasFlatTasks = sectionItems.some((task) => calculateTaskRow(task).usesFlatRate);
        const sectionHasHourlyTasks = sectionItems.some((task) => !calculateTaskRow(task).usesFlatRate);
        const showHours = sectionHasHourlyTasks;
        const showQuantity = sectionHasFlatTasks;
        const resolvedSectionSubtotal = typeof sectionSubtotal === 'number'
            ? sectionSubtotal
            : roundMinorUnits(sectionItems.reduce((sum, task) => sum + calculateTaskRow(task).amount, 0));
        const subtotalRowMarkup = options.showSubtotalRow === false
            ? ''
            : `
                    <tr>
                        <td colspan="${2 + (showHours ? 1 : 0) + (showQuantity ? 1 : 0)}" style="padding: ${tableHeaderCellPadding}; text-align: right; vertical-align: middle; border-top: ${tableHeaderBorderBottom}; font-weight: 600;">${escapeInvoiceHtml(subtotalLabel)}</td>
                        <td style="padding: ${tableHeaderCellPadding}; text-align: right; vertical-align: middle; border-top: ${tableHeaderBorderBottom}; font-weight: 600;">${getCurrencySymbol(currency)}${resolvedSectionSubtotal.toFixed(2)}</td>
                    </tr>
                `;

        return `
            <table class="invoice-task-table" style="${tableStyle}">
                <thead>
                    <tr style="color: ${tableHeaderTextColor};">
                        <th style="padding: ${tableHeaderCellPadding}; text-align: left; vertical-align: middle; line-height: ${tableHeaderCellLineHeight}; border-bottom: ${tableHeaderBorderBottom}; background-color: ${tableHeaderBackground}; color: ${tableHeaderTextColor}; ${tableHeaderTypographyStyle}">Description</th>
                        ${showHours ? `<th style="padding: ${tableHeaderCellPadding}; text-align: right; vertical-align: middle; line-height: ${tableHeaderCellLineHeight}; border-bottom: ${tableHeaderBorderBottom}; background-color: ${tableHeaderBackground}; color: ${tableHeaderTextColor}; ${tableHeaderTypographyStyle}">Hours</th>` : ''}
                        <th style="padding: ${tableHeaderCellPadding}; text-align: right; vertical-align: middle; line-height: ${tableHeaderCellLineHeight}; border-bottom: ${tableHeaderBorderBottom}; background-color: ${tableHeaderBackground}; color: ${tableHeaderTextColor}; ${tableHeaderTypographyStyle}">Rate</th>
                        ${showQuantity ? `<th style="padding: ${tableHeaderCellPadding}; text-align: right; vertical-align: middle; line-height: ${tableHeaderCellLineHeight}; border-bottom: ${tableHeaderBorderBottom}; background-color: ${tableHeaderBackground}; color: ${tableHeaderTextColor}; ${tableHeaderTypographyStyle}">Qty</th>` : ''}
                        <th style="padding: ${tableHeaderCellPadding}; text-align: right; vertical-align: middle; line-height: ${tableHeaderCellLineHeight}; border-bottom: ${tableHeaderBorderBottom}; background-color: ${tableHeaderBackground}; color: ${tableHeaderTextColor}; ${tableHeaderTypographyStyle}">Total</th>
                    </tr>
                </thead>
                <tbody>
                    ${sectionItems.map((task, index) => {
                        const row = calculateTaskRow(task);
                        const isLastRow = index === sectionItems.length - 1;
                        const borderStyle = isLastRow || !rowBorderColor ? '' : `border-bottom: 1px solid ${rowBorderColor};`;

                        return `
                            <tr>
                                <td style="padding: ${tableBodyCellPadding}; vertical-align: middle; line-height: ${tableBodyCellLineHeight}; ${borderStyle}">${escapeInvoiceHtml(task.title)}</td>
                                ${showHours ? `<td style="padding: ${tableBodyCellPadding}; text-align: right; vertical-align: middle; line-height: ${tableBodyCellLineHeight}; ${borderStyle}">${row.usesFlatRate ? '—' : row.displayHours.toFixed(2)}</td>` : ''}
                                <td style="padding: ${tableBodyCellPadding}; text-align: right; vertical-align: middle; line-height: ${tableBodyCellLineHeight}; ${borderStyle}">${row.rateDisplay}</td>
                                ${showQuantity ? `<td style="padding: ${tableBodyCellPadding}; text-align: right; vertical-align: middle; line-height: ${tableBodyCellLineHeight}; ${borderStyle}">${row.usesFlatRate ? formatQuantityDisplay(row.quantity) : '—'}</td>` : ''}
                                <td style="padding: ${tableBodyCellPadding}; text-align: right; vertical-align: middle; line-height: ${tableBodyCellLineHeight}; ${borderStyle}">${getCurrencySymbol(currency)}${row.amount.toFixed(2)}</td>
                            </tr>
                        `;
                    }).join('')}
                    ${subtotalRowMarkup}
                </tbody>
            </table>
        `;
    };

    const renderGroupedSectionSummary = ({
        label,
        amount,
        hoursLabel,
        hoursValue,
    }: {
        label: string;
        amount: number;
        hoursLabel?: string;
        hoursValue?: number;
    }) => `
        <div style="text-align: right; margin: -8px 0 24px 0;">
            ${typeof hoursValue === 'number' && hoursValue > 0 ? `
                <div style="display: flex; justify-content: flex-end; align-items: baseline; gap: 24px; margin: 5px 0; font-size: 16px;">
                    <span>${hoursLabel}: <strong>${hoursValue.toFixed(2)}</strong></span>
                    <span>${label}: <strong>${getCurrencySymbol(currency)}${amount.toFixed(2)}</strong></span>
                </div>
            ` : `
                <p style="margin: 5px 0; font-size: 16px;">${label}: <strong>${getCurrencySymbol(currency)}${amount.toFixed(2)}</strong></p>
            `}
        </div>
    `;

    const shouldRenderProjectSections = projectBreakdowns.length > 0
        && (projectBreakdowns.length > 1 || clientExpenseItems.length > 0 || invoiceOnlyExpenseItems.length > 0);

    if (shouldRenderProjectSections) {
        const showGroupedDocumentTotalHours = hasTotalHoursValue
            && projectBreakdowns.length > 0
            && projectBreakdowns.every((breakdown) => breakdown.pricingMode === 'hourly')
            && originalAdditionalTasks.every((task) => !usesFlatRateForTask(task))
            && clientExpenseItems.length === 0
            && invoiceOnlyExpenseItems.length === 0;
        const projectSectionsMarkup = projectBreakdowns.map((breakdown, index) => {
            const projectLineItemCount = (breakdown.tasks?.length || 0) + (breakdown.expenseItems?.length || 0);
            const shouldRenderProjectSummary = projectBreakdowns.length === 1 || projectLineItemCount > 1;
            const hasProjectBelow = index < projectBreakdowns.length - 1;
            const projectSectionMarginBottom = !shouldRenderProjectSummary && hasProjectBelow ? 36 : 24;

            return `
                <div class="invoice-project-section" style="margin-bottom: ${projectSectionMarginBottom}px;">
                    <h3 style="${groupedSectionHeadingStyle}">${escapeInvoiceHtml(breakdown.projectTitle)}</h3>
                    ${renderLineItemsTable(breakdown.tasks || [], breakdown.expenseItems || [], 'Project subtotal', breakdown.subtotal, { showSubtotalRow: false })}
                    ${shouldRenderProjectSummary ? renderGroupedSectionSummary({
                        label: 'Project subtotal',
                        amount: breakdown.subtotal,
                        hoursLabel: 'Project total hours',
                        hoursValue: typeof breakdown.totalHours === 'number' ? breakdown.totalHours : undefined,
                    }) : ''}
                </div>
            `;
        }).join('');
        const clientExpenseSectionMarkup = clientExpenseItems.length > 0 ? `
            <div class="invoice-project-section" style="margin-bottom: 24px;">
                <h3 style="${groupedSectionHeadingStyle}">Additional Expenses</h3>
                ${renderLineItemsTable([], clientExpenseItems, 'Additional expenses subtotal', clientExpenseItems.reduce((sum, expense) => sum + (expense.amount || 0), 0), { showSubtotalRow: false })}
                ${renderGroupedSectionSummary({
                    label: 'Additional expenses subtotal',
                    amount: clientExpenseItems.reduce((sum, expense) => sum + (expense.amount || 0), 0),
                })}
            </div>
        ` : '';
        const invoiceOnlyTaskSectionMarkup = originalAdditionalTasks.length > 0 ? `
            <div class="invoice-project-section" style="margin-bottom: 24px;">
                <h3 style="${groupedSectionHeadingStyle}">Additional Items</h3>
                ${renderLineItemsTable(originalAdditionalTasks, [], 'Additional items subtotal', undefined, { showSubtotalRow: false })}
                ${renderGroupedSectionSummary({
                    label: 'Additional items subtotal',
                    amount: roundMinorUnits(originalAdditionalTasks.reduce((sum, task) => sum + calculateTaskRow(task).amount, 0)),
                })}
            </div>
        ` : '';
        const invoiceOnlyExpenseSectionMarkup = invoiceOnlyExpenseItems.length > 0 ? `
            <div class="invoice-project-section" style="margin-bottom: 24px;">
                <h3 style="${groupedSectionHeadingStyle}">Invoice-only Expenses</h3>
                ${renderLineItemsTable([], invoiceOnlyExpenseItems, 'Invoice-only expenses subtotal', invoiceOnlyExpenseItems.reduce((sum, expense) => sum + (expense.amount || 0), 0), { showSubtotalRow: false })}
                ${renderGroupedSectionSummary({
                    label: 'Invoice-only expenses subtotal',
                    amount: invoiceOnlyExpenseItems.reduce((sum, expense) => sum + (expense.amount || 0), 0),
                })}
            </div>
        ` : '';

        return renderDocumentShell(
            `${projectSectionsMarkup}${clientExpenseSectionMarkup}${invoiceOnlyTaskSectionMarkup}${invoiceOnlyExpenseSectionMarkup}`,
            { showDocumentTotalHours: showGroupedDocumentTotalHours }
        );
    }

    return `
        <style>
            .invoice-document,
            .invoice-document * {
                box-sizing: border-box;
            }

            .invoice-document {
                width: 100%;
                max-width: none;
                margin: 0;
                padding: ${invoiceDocumentPadding};
                font-size: 16px;
                line-height: 1.35;
                background-color: #ffffff;
                color: #111827;
                color-scheme: light;
                -webkit-text-fill-color: #111827;
                -webkit-print-color-adjust: exact;
                print-color-adjust: exact;
                forced-color-adjust: none;
            }

            .invoice-document p,
            .invoice-document td,
            .invoice-document th,
            .invoice-document table,
            .invoice-document span,
            .invoice-document div,
            .invoice-document strong,
            .invoice-document h1,
            .invoice-document h2,
            .invoice-document h3,
            .invoice-document h4 {
                color: inherit;
                -webkit-text-fill-color: inherit;
            }

            .invoice-task-table tr,
            .invoice-totals,
            .invoice-note,
            .invoice-payment-section {
                break-inside: avoid;
                page-break-inside: avoid;
            }
        </style>
        <div class="invoice-document"${isDraftDocument ? ' data-invoice-draft="true"' : ''} style="font-family: ${invoiceDocumentFontFamily}; width: 100%; max-width: none; margin: 0; padding: ${invoiceDocumentPadding}; box-sizing: border-box; background-color: #ffffff; color: #111827; color-scheme: light; -webkit-text-fill-color: #111827; -webkit-print-color-adjust: exact; print-color-adjust: exact; forced-color-adjust: none;">
            ${topAccentBarMarkup}
            ${renderHeader()}

            <div style="display: flex; justify-content: space-between; margin-bottom: 30px;">
                <div style="${partySectionStyle}">
                    <h3 style="${sectionHeadingStyle}">${isMinimalLayout ? partyToLabel : `<strong>${partyToLabel}</strong>`}</h3>
                    <p style="margin: 0; line-height: 1.5;">
                        ${escapeInvoiceHtml(client.name)}<br>
                        ${client.address ? escapeInvoiceHtml(client.address) + '<br>' : ''}
                        ${client.city ? escapeInvoiceHtml(client.city) + ', ' : ''}${client.state ? escapeInvoiceHtml(client.state) + ' ' : ''}${escapeInvoiceHtml(client.zip || '')}${(client.city || client.state || client.zip) && client.country ? '<br>' : ''}
                        ${client.country ? escapeInvoiceHtml(client.country) : ''}
                    </p>
                </div>
                <div style="text-align: right; ${partySectionStyle}">
                    ${businessInfo ? `
                        <h3 style="${sectionHeadingStyle}">${isMinimalLayout ? partyFromLabel : `<strong>${partyFromLabel}</strong>`}</h3>
                        <p style="margin: 0; line-height: 1.5;">
                            ${businessInfo.businessName ? escapeInvoiceHtml(businessInfo.businessName) + '<br>' : ''}
                            ${businessInfo.address ? escapeInvoiceHtml(businessInfo.address) + '<br>' : ''}
                            ${(businessInfo.city || businessInfo.state || businessInfo.zip) ?
                                `${businessInfo.city ? escapeInvoiceHtml(businessInfo.city) + ', ' : ''}${businessInfo.state ? escapeInvoiceHtml(businessInfo.state) + ' ' : ''}${escapeInvoiceHtml(businessInfo.zip || '')}<br>` : ''
                            }
                            ${businessInfo.country ? escapeInvoiceHtml(businessInfo.country) + '<br>' : ''}
                            ${businessInfo.email ? escapeInvoiceHtml(businessInfo.email) + '<br>' : ''}
                            ${businessInfo.phone ? escapeInvoiceHtml(businessInfo.phone) + '<br>' : ''}
                            ${businessInfo.registrationNumber ? 'Reg: ' + escapeInvoiceHtml(businessInfo.registrationNumber) + '<br>' : ''}
                            ${businessInfo.vat ? 'VAT: ' + escapeInvoiceHtml(businessInfo.vat) + '<br>' : ''}
                            ${businessInfo.taxNumber ? 'Tax: ' + escapeInvoiceHtml(businessInfo.taxNumber) + '<br>' : ''}
                            ${businessInfo.custom && businessInfo.custom.length > 0 ?
                                businessInfo.custom.map(field => escapeInvoiceHtml(field.label) + ': ' + escapeInvoiceHtml(field.value)).join('<br>') + '<br>' : ''
                            }
                        </p>
                    ` : ''}
                </div>
            </div>

            ${(() => {
                const invoiceCurrency = currency;

                // Column layout rules:
                // - Hourly only: Description, Hours, Rate, Total
                // - Flat only: Description, Qty, Total
                // - Mixed: Description, Hours, Rate, Qty, Total
                if (hasHourlyTasks || hasFlatTasks) {
                    const showHoursAndRate = hasHourlyTasks;
                    const showQuantity = hasFlatTasks;
                    return `
            <table class="invoice-task-table" style="${tableStyle}">
                <thead>
                    <tr style="color: ${tableHeaderTextColor};">
                        <th style="padding: ${tableHeaderCellPadding}; text-align: left; vertical-align: middle; line-height: ${tableHeaderCellLineHeight}; border-bottom: ${tableHeaderBorderBottom}; background-color: ${tableHeaderBackground}; color: ${tableHeaderTextColor}; ${tableHeaderTypographyStyle}">Description</th>
                        ${showHoursAndRate ? `<th style="padding: ${tableHeaderCellPadding}; text-align: right; vertical-align: middle; line-height: ${tableHeaderCellLineHeight}; border-bottom: ${tableHeaderBorderBottom}; background-color: ${tableHeaderBackground}; color: ${tableHeaderTextColor}; ${tableHeaderTypographyStyle}">Hours</th>` : ''}
                        ${showHoursAndRate ? `<th style="padding: ${tableHeaderCellPadding}; text-align: right; vertical-align: middle; line-height: ${tableHeaderCellLineHeight}; border-bottom: ${tableHeaderBorderBottom}; background-color: ${tableHeaderBackground}; color: ${tableHeaderTextColor}; ${tableHeaderTypographyStyle}">Rate</th>` : ''}
                        ${showQuantity ? `<th style="padding: ${tableHeaderCellPadding}; text-align: right; vertical-align: middle; line-height: ${tableHeaderCellLineHeight}; border-bottom: ${tableHeaderBorderBottom}; background-color: ${tableHeaderBackground}; color: ${tableHeaderTextColor}; ${tableHeaderTypographyStyle}">Qty</th>` : ''}
                        <th style="padding: ${tableHeaderCellPadding}; text-align: right; vertical-align: middle; line-height: ${tableHeaderCellLineHeight}; border-bottom: ${tableHeaderBorderBottom}; background-color: ${tableHeaderBackground}; color: ${tableHeaderTextColor}; ${tableHeaderTypographyStyle}">Total</th>
                    </tr>
                </thead>
                <tbody>
                    ${tasks.map((task, index) => {
                        const isLastTask = index === tasks.length - 1 && additionalTasks.length === 0;
                        const borderStyle = isLastTask || !rowBorderColor ? '' : `border-bottom: 1px solid ${rowBorderColor};`;

                        // Check if this task uses flat rate
                        const hasExplicitFlatRate = task.flatRate !== undefined;
                        const usesFlatRate = task.useFlatRate === true || (task.useFlatRate !== false && hasExplicitFlatRate);

                        // Calculate task amount and hours (including merged subtasks)
                        let displayHours = parseFloat(String(task.hours)) || 0;
                        const taskTitle = task.title;

                        // Handle merged subtasks display
                        if (task.isMerged && task.mergedSubtasks && task.mergedSubtasks.length > 0) {
                            const subtaskHours = task.mergedSubtasks.reduce((total, subtask) => total + (parseFloat(String(subtask.hours)) || 0), 0);
                            displayHours = displayHours + subtaskHours;
                            // Don't add "including X subtasks" text to the title
                        }

                        // Calculate based on whether it's a flat rate task or hourly
                        let taskAmount: number;
                        if (usesFlatRate) {
                            const quantity = parseFloat(String(task.quantity)) || 1;
                            const flatRateValue = taskFlatRates && taskFlatRates[task.id] !== undefined ?
                                parseFloat(String(taskFlatRates[task.id])) || 0 :
                                (parseFloat(String(task.flatRate)) || 0);
                            taskAmount = roundMinorUnits(flatRateValue * quantity);
                        } else {
                            // For hourly tasks, calculate parent's amount
                            const parentHours = parseFloat(String(task.hours)) || 0;
                            const parentHourlyRate = resolveExplicitNumber(task.hourlyRate, taskHourlyRates[task.id], project?.hourlyRate);
                            taskAmount = parentHours * parentHourlyRate;

                            // For merged subtasks, calculate each subtask's amount with its own rate
                            if (task.isMerged && task.mergedSubtasks && task.mergedSubtasks.length > 0) {
                                task.mergedSubtasks.forEach(subtask => {
                                    const subtaskHours = parseFloat(String(subtask.hours)) || 0;
                                    const subtaskHourlyRate = resolveExplicitNumber(subtask.hourlyRate, taskHourlyRates[subtask.id], project?.hourlyRate);
                                    taskAmount += subtaskHours * subtaskHourlyRate;
                                });
                            }
                            taskAmount = roundMinorUnits(taskAmount);
                        }

                        const hours = showHoursAndRate ? (usesFlatRate ? '—' : displayHours.toFixed(2)) : '—';
                        const quantity = showQuantity ? (usesFlatRate ? formatQuantityDisplay(parseFloat(String(task.quantity)) || 1) : '—') : '—';
                        // For merged tasks with different rates, show "Mixed" instead of a single rate
                        let rateDisplay;
                        if (!showHoursAndRate || usesFlatRate) {
                            rateDisplay = '—';
                        } else if (task.isMerged && task.mergedSubtasks && task.mergedSubtasks.length > 0) {
                            // Check if all rates are the same
                            const parentRate = resolveExplicitNumber(task.hourlyRate, taskHourlyRates[task.id], project?.hourlyRate);
                            const allRatesSame = task.mergedSubtasks.every(subtask => {
                                const subtaskRate = resolveExplicitNumber(subtask.hourlyRate, taskHourlyRates[subtask.id], project?.hourlyRate);
                                return subtaskRate === parentRate;
                            });
                            rateDisplay = allRatesSame
                                ? getCurrencySymbol(invoiceCurrency) + parentRate.toFixed(2)
                                : 'Mixed';
                        } else {
                            rateDisplay = getCurrencySymbol(invoiceCurrency) + resolveExplicitNumber(task.hourlyRate, taskHourlyRates[task.id], project?.hourlyRate).toFixed(2);
                        }

                        return `
                        <tr>
                            <td style="padding: ${tableBodyCellPadding}; vertical-align: middle; line-height: ${tableBodyCellLineHeight}; ${borderStyle}">${escapeInvoiceHtml(taskTitle)}</td>
                            ${showHoursAndRate ? `<td style="padding: ${tableBodyCellPadding}; text-align: right; vertical-align: middle; line-height: ${tableBodyCellLineHeight}; ${borderStyle}">${hours}</td>` : ''}
                            ${showHoursAndRate ? `<td style="padding: ${tableBodyCellPadding}; text-align: right; vertical-align: middle; line-height: ${tableBodyCellLineHeight}; ${borderStyle}">${rateDisplay}</td>` : ''}
                            ${showQuantity ? `<td style="padding: ${tableBodyCellPadding}; text-align: right; vertical-align: middle; line-height: ${tableBodyCellLineHeight}; ${borderStyle}">${quantity}</td>` : ''}
                            <td style="padding: ${tableBodyCellPadding}; text-align: right; vertical-align: middle; line-height: ${tableBodyCellLineHeight}; ${borderStyle}">${getCurrencySymbol(invoiceCurrency)}${taskAmount.toFixed(2)}</td>
                        </tr>
                    `;
                }).join('')}
                ${additionalTasks.map((task, index) => {
                        const isLastTask = index === additionalTasks.length - 1;
                        const borderStyle = isLastTask || !rowBorderColor ? '' : `border-bottom: 1px solid ${rowBorderColor};`;

                        // Check if this additional task uses flat rate
                        const usesFlatRate = task.useFlatRate === true || (task.useFlatRate !== false && task.flatRate !== undefined);
                        const displayHours = parseFloat(String(task.hours)) || 0;

                        // Calculate based on whether it's a flat rate task or hourly
                        let taskAmount: number;
                        if (usesFlatRate) {
                            taskAmount = roundMinorUnits((parseFloat(String(task.flatRate)) || 0) * (parseFloat(String(task.quantity)) || 1));
                        } else {
                            // For hourly tasks, always multiply hours by rate
                            const hourlyRate = resolveExplicitNumber(task.hourlyRate, project?.hourlyRate);
                            taskAmount = roundMinorUnits(displayHours * hourlyRate);
                        }

                        // Show hours if we have tracked time, even for flat rate tasks
                        const hours = showHoursAndRate ? (usesFlatRate ? '—' : displayHours.toFixed(2)) : '—';
                        const rate = showHoursAndRate && !usesFlatRate ? getCurrencySymbol(invoiceCurrency) + resolveExplicitNumber(task.hourlyRate, project?.hourlyRate).toFixed(2) : '—';
                        const quantity = showQuantity ? (usesFlatRate ? formatQuantityDisplay(parseFloat(String(task.quantity)) || 1) : '—') : '—';
                        // Don't show hours in title when we have Hours column
                        const taskTitle = task.title;

                        return `
                        <tr>
                            <td style="padding: ${tableBodyCellPadding}; vertical-align: middle; line-height: ${tableBodyCellLineHeight}; ${borderStyle}">${escapeInvoiceHtml(taskTitle)}</td>
                            ${showHoursAndRate ? `<td style="padding: ${tableBodyCellPadding}; text-align: right; vertical-align: middle; line-height: ${tableBodyCellLineHeight}; ${borderStyle}">${hours}</td>` : ''}
                            ${showHoursAndRate ? `<td style="padding: ${tableBodyCellPadding}; text-align: right; vertical-align: middle; line-height: ${tableBodyCellLineHeight}; ${borderStyle}">${rate}</td>` : ''}
                            ${showQuantity ? `<td style="padding: ${tableBodyCellPadding}; text-align: right; vertical-align: middle; line-height: ${tableBodyCellLineHeight}; ${borderStyle}">${quantity}</td>` : ''}
                            <td style="padding: ${tableBodyCellPadding}; text-align: right; vertical-align: middle; line-height: ${tableBodyCellLineHeight}; ${borderStyle}">${getCurrencySymbol(invoiceCurrency)}${taskAmount.toFixed(2)}</td>
                        </tr>
                    `;
                }).join('')}
                </tbody>
            </table>`;
                } else {
                    // No tasks
                    return `
            <table class="invoice-task-table" style="${tableStyle}">
                <thead>
                    <tr style="color: ${tableHeaderTextColor};">
                        <th style="padding: ${tableHeaderCellPadding}; text-align: left; vertical-align: middle; line-height: ${tableHeaderCellLineHeight}; border-bottom: ${tableHeaderBorderBottom}; background-color: ${tableHeaderBackground}; color: ${tableHeaderTextColor}; ${tableHeaderTypographyStyle}">Description</th>
                        <th style="padding: ${tableHeaderCellPadding}; text-align: right; vertical-align: middle; line-height: ${tableHeaderCellLineHeight}; border-bottom: ${tableHeaderBorderBottom}; background-color: ${tableHeaderBackground}; color: ${tableHeaderTextColor}; ${tableHeaderTypographyStyle}">Total</th>
                    </tr>
                </thead>
                <tbody>
                    ${tasks.map((task, index) => {
                        const isLastTask = index === tasks.length - 1 && additionalTasks.length === 0;
                        const borderStyle = isLastTask || !rowBorderColor ? '' : `border-bottom: 1px solid ${rowBorderColor};`;

                        // Check if this task uses flat rate
                        const hasExplicitFlatRate = task.flatRate !== undefined;
                        const usesFlatRate = task.useFlatRate === true || (task.useFlatRate !== false && hasExplicitFlatRate);

                        // Handle merged subtasks display
                        let displayHours = parseFloat(String(task.hours)) || 0;
                        const taskTitle = task.title;

                        // Calculate task amount - consider hours for hourly tasks even in simplified table
                        let taskAmount: number;

                        if (task.isMerged && task.mergedSubtasks && task.mergedSubtasks.length > 0) {
                            const subtaskHours = task.mergedSubtasks.reduce((total, subtask) => total + (parseFloat(String(subtask.hours)) || 0), 0);
                            displayHours = displayHours + subtaskHours;
                            // Don't add "including X subtasks" text to the title
                        }

                        // Calculate the task amount based on whether it's flat rate or hourly
                        if (usesFlatRate) {
                            const quantity = parseFloat(String(task.quantity)) || 1;
                            const flatRateValue = taskFlatRates && taskFlatRates[task.id] !== undefined ?
                                parseFloat(String(taskFlatRates[task.id])) || 0 :
                                (parseFloat(String(task.flatRate)) || 0);
                            taskAmount = flatRateValue * quantity;
                        } else {
                            // For hourly tasks, calculate parent's amount
                            const parentHours = parseFloat(String(task.hours)) || 0;
                            const parentHourlyRate = parseFloat(String(task.hourlyRate)) || parseFloat(String(taskHourlyRates[task.id])) || parseFloat(String(project?.hourlyRate)) || 0;
                            taskAmount = parentHours * parentHourlyRate;

                            // For merged subtasks, calculate each subtask's amount with its own rate
                            if (task.isMerged && task.mergedSubtasks && task.mergedSubtasks.length > 0) {
                                task.mergedSubtasks.forEach(subtask => {
                                    const subtaskHours = parseFloat(String(subtask.hours)) || 0;
                                    const subtaskHourlyRate = parseFloat(String(subtask.hourlyRate)) || parseFloat(String(taskHourlyRates[subtask.id])) || parseFloat(String(project?.hourlyRate)) || 0;
                                    taskAmount += subtaskHours * subtaskHourlyRate;
                                });
                            }
                        }

                        // Always show hours when they exist, even for flat rate tasks
                        const finalTitle = displayHours > 0 ? `${taskTitle} (${displayHours.toFixed(2)}h)` : taskTitle;

                        return `
                        <tr>
                            <td style="padding: ${tableBodyCellPadding}; vertical-align: middle; line-height: ${tableBodyCellLineHeight}; ${borderStyle}">${escapeInvoiceHtml(finalTitle)}</td>
                            <td style="padding: ${tableBodyCellPadding}; text-align: right; vertical-align: middle; line-height: ${tableBodyCellLineHeight}; ${borderStyle}">${getCurrencySymbol(invoiceCurrency)}${taskAmount.toFixed(2)}</td>
                        </tr>
                    `;
                }).join('')}
                    ${additionalTasks.map((task, index) => {
                        const isLastTask = index === additionalTasks.length - 1;
                        const borderStyle = isLastTask || !rowBorderColor ? '' : `border-bottom: 1px solid ${rowBorderColor};`;

                        const displayHours = parseFloat(String(task.hours)) || 0;
                        // Check if this additional task uses flat rate
                        const usesFlatRate = task.useFlatRate === true || task.flatRate !== undefined;

                        // Calculate based on whether it's a flat rate task or hourly
                        let taskAmount;
                        if (usesFlatRate) {
                            taskAmount = (parseFloat(String(task.flatRate)) || 0) * (parseFloat(String(task.quantity)) || 1);
                        } else {
                            // For hourly tasks, multiply hours by rate
                            const hourlyRate = parseFloat(String(task.hourlyRate)) || parseFloat(String(project?.hourlyRate)) || 0;
                            taskAmount = displayHours * hourlyRate;
                        }

                        // Always show hours when they exist, even for flat rate tasks
                        const taskTitle = displayHours > 0 ? `${task.title} (${displayHours.toFixed(2)}h)` : task.title;

                        return `
                        <tr>
                            <td style="padding: ${tableBodyCellPadding}; vertical-align: middle; line-height: ${tableBodyCellLineHeight}; ${borderStyle}">${escapeInvoiceHtml(taskTitle)}</td>
                            <td style="padding: ${tableBodyCellPadding}; text-align: right; vertical-align: middle; line-height: ${tableBodyCellLineHeight}; ${borderStyle}">${getCurrencySymbol(invoiceCurrency)}${taskAmount.toFixed(2)}</td>
                        </tr>
                    `;
                }).join('')}
                </tbody>
            </table>`;
                }
            })()}

            <div class="invoice-totals" style="text-align: right; margin-bottom: 10px;">
                <div style="${totalsContainerStyle}">
                    ${subtotal ? `
                        ${hasHourlyTasks && hasTotalHoursValue ? `
                            <div style="display: flex; justify-content: flex-end; align-items: baseline; gap: 24px; margin: 5px 0; font-size: 16px;">
                                <span>Total hours: <strong>${parsedTotalHours.toFixed(2)}</strong></span>
                                <span>Subtotal: <strong>${getCurrencySymbol(currency)}${subtotal.toFixed(2)}</strong></span>
                            </div>
                        ` : `
                            <p style="margin: 5px 0; font-size: 16px;">Subtotal: <strong>${getCurrencySymbol(currency)}${subtotal.toFixed(2)}</strong></p>
                        `}

                        ${discount && discount > 0 ? `
                            <p style="margin: 5px 0; font-size: 16px; color: #dc2626;">Discount: <strong>-${getCurrencySymbol(currency)}${discount.toFixed(2)}</strong></p>
                        ` : ''}

                        ${shipping && shipping > 0 ? `
                            <p style="margin: 5px 0; font-size: 16px;">Shipping: <strong>${getCurrencySymbol(currency)}${shipping.toFixed(2)}</strong></p>
                        ` : ''}

                        ${tax && tax > 0 ? `
                            <p style="margin: 5px 0; font-size: 16px;">${escapeInvoiceHtml(taxLabel || 'Tax')} (${formatTaxRateDisplay(taxRate)}%): <strong>${getCurrencySymbol(currency)}${tax.toFixed(2)}</strong></p>
                        ` : ''}

                        <p style="margin: ${totalMarginTop} 0 0 0; font-size: 24px; color: ${totalTextColor}; ${totalDividerStyle}"><strong>Total: ${getCurrencySymbol(currency)}${resolvedTotal.toFixed(2)}</strong></p>
                    ` : `
                        <p style="margin: ${totalMarginTop} 0 0 0; font-size: 24px; color: ${totalTextColor};"><strong>Total${totalHours && parseFloat(String(totalHours)) > 0 ? ` (${parseFloat(String(totalHours)).toFixed(2)} hours)` : ''}: ${getCurrencySymbol(currency)}${resolvedTotal.toFixed(2)}</strong></p>
                    `}
                </div>
            </div>

            ${note ? `
            <div class="invoice-note" style="${noteContainerStyle}">
                <p style="font-style: italic; color: #666; font-size: 14px; line-height: ${noteLineHeight}; margin: 5px 0;">${escapeInvoiceHtml(note)}</p>
            </div>
            ` : ''}

            ${paymentMethod ? `
            <div class="invoice-payment-section" style="${paymentSectionStyle}">
                <h3 style="${paymentHeadingStyle}">${isMinimalLayout ? 'Payment Details:' : '<strong>Payment Details:</strong>'}</h3>
                <div style="${paymentCardStyle}">

                    ${renderPaymentDetailLine('Account Holder', paymentMethod.fullName)}
                    ${renderPaymentDetailLine('Bank', paymentMethod.bank)}
                    ${renderPaymentDetailLine('IBAN', paymentMethod.iban)}
                    ${renderPaymentDetailLine('SWIFT/BIC', paymentMethod.swift)}
                    ${renderPaymentDetailLine('Bank Address', paymentMethod.bankAddress)}
                    ${renderPaymentDetailLine('PayPal', paymentMethod.paypal)}

                    ${paymentMethod.custom && paymentMethod.custom.length > 0 ?
                        paymentMethod.custom.map(field =>
                            renderPaymentDetailLine(field.label, field.value)
                        ).join('') : ''
                    }
                </div>
            </div>
            ` : ''}
        </div>
    `;
};

const resolveStoredBrandLogoDataUrl = (
    invoice: StoredInvoice,
    businessBrandAssets: StoredBusinessBrandAsset[] = []
): string | null => {
    const logoAssetId = invoice.brandingSnapshot?.logoAssetId
        ?? invoice.businessInfo?.branding?.logoAssetId
        ?? null;

    if (!logoAssetId) {
        return null;
    }

    const asset = businessBrandAssets.find((candidate) => candidate.id === logoAssetId && !candidate.archivedAt);
    return asset?.dataUrl || null;
};

/**
 * Build invoice HTML from the current structured invoice data.
 */
export const buildInvoiceHtmlContent = (
    invoice: StoredInvoice,
    clients: StoredClient[] = [],
    businessBrandAssets: StoredBusinessBrandAsset[] = []
): string => {
    const foundClient = invoice.clientId
        ? clients.find((client) => client.id === invoice.clientId)
        : null;

    const clientData = foundClient ? {
        name: foundClient.clientName || '',
        contactPerson: foundClient.contactPerson || '',
        email: foundClient.email || '',
        address: foundClient.address || '',
        city: foundClient.city || '',
        state: foundClient.state || '',
        zip: foundClient.zip || '',
        country: foundClient.country || ''
    } : (invoice.client || { name: '' });

    const canonicalItems = invoice.items || [];
    const canonicalTasks: InvoiceTask[] = canonicalItems
        .filter((item) => item.lineType !== 'expense' && !item.expenseId)
        .map((item, index) => ({
            id: item.taskId || `invoice-item-${index}`,
            title: item.description,
            projectId: item.projectId || null,
            ...(item.pricingMode === 'hourly'
                ? {
                    hours: item.quantity,
                    hourlyRate: item.rate,
                    useFlatRate: false,
                }
                : {
                    flatRate: item.rate,
                    quantity: item.quantity,
                    useFlatRate: true,
                }),
        }));
    const canonicalExpenses: InvoiceExpenseItem[] = canonicalItems
        .filter((item) => item.lineType === 'expense' || Boolean(item.expenseId))
        .map((item, index) => ({
            id: item.expenseId || `invoice-expense-item-${index}`,
            title: item.description,
            amount: item.amount,
            supplierName: item.supplierName,
            projectId: item.projectId || null,
        }));
    const useCanonicalItems = canonicalItems.length > 0 && !(invoice.tasks?.length || invoice.additionalTasks?.length);

    return createInvoiceHTML({
        documentMode: invoice.documentMode,
        status: invoice.status,
        project: invoice.project,
        projectId: invoice.projectId,
        projectIds: invoice.projectIds,
        projectBreakdowns: invoice.projectBreakdowns || [],
        clientExpenseItems: invoice.clientExpenseItems || [],
        invoiceOnlyExpenseItems: invoice.invoiceOnlyExpenseItems || [],
        client: clientData,
        tasks: useCanonicalItems ? canonicalTasks : (invoice.tasks || []),
        additionalTasks: useCanonicalItems ? [] : (invoice.additionalTasks || []),
        expenseItems: useCanonicalItems ? canonicalExpenses : (invoice.expenseItems || []),
        note: invoice.note ?? invoice.notes,
        totalHours: invoice.totalHours,
        total: invoice.total,
        invoiceNumber: invoice.invoiceNumber,
        date: invoice.date,
        dueDate: invoice.dueDate,
        paymentMethod: invoice.paymentMethod,
        businessInfo: invoice.businessInfo,
        subtotal: invoice.subtotal,
        discount: invoice.discount,
        shipping: invoice.shipping,
        tax: invoice.tax,
        taxRate: invoice.taxRate,
        taxLabel: invoice.taxLabel,
        taskFlatRates: invoice.taskFlatRates,
        taskHourlyRates: invoice.taskHourlyRates,
        billingPeriodPreset: invoice.billingPeriodPreset,
        billingPeriodStart: invoice.billingPeriodStart,
        billingPeriodEnd: invoice.billingPeriodEnd,
        currency: invoice.currency,
        template: invoice.template,
        templateId: invoice.templateId,
        brandingSnapshot: invoice.brandingSnapshot,
        brandingLogoDataUrl: resolveStoredBrandLogoDataUrl(invoice, businessBrandAssets),
    });
};

/**
 * Return stored invoice HTML when it matches the current invoice number, otherwise regenerate it.
 */
export const getCurrentInvoiceHtmlContent = (
    invoice: StoredInvoice,
    clients: StoredClient[] = [],
    businessBrandAssets: StoredBusinessBrandAsset[] = []
): string => {
    const isDraft = invoice?.status === 'draft' && invoice.documentMode !== 'quote';
    const storedHtml = isDraft ? null : invoice?.htmlContent;
    const escapedInvoiceNumber = invoice?.invoiceNumber ? escapeInvoiceCancellationHtml(invoice.invoiceNumber) : '';
    const currentHtml = storedHtml && (!invoice?.invoiceNumber || storedHtml.includes(invoice.invoiceNumber) || storedHtml.includes(escapedInvoiceNumber))
        ? storedHtml
        : buildInvoiceHtmlContent(invoice, clients, businessBrandAssets);

    return isDraft
        ? currentHtml
        : applyInvoiceCancellationTreatment(currentHtml, invoice);
};

const escapeInvoiceCancellationHtml = (value: string): string => value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');

const applyInvoiceCancellationTreatment = (html: string, invoice: StoredInvoice): string => {
    if (!isInvoiceCanceled(invoice) || html.includes('data-invoice-cancellation')) {
        return html;
    }

    const canceledAtLabel = invoice.canceledAt
        ? toDisplayDate(invoice.canceledAt, {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
        })
        : '';
    const cancellationReason = typeof invoice.cancellationReason === 'string'
        ? invoice.cancellationReason.trim().slice(0, 500)
        : '';
    const safeCanceledAt = escapeInvoiceCancellationHtml(canceledAtLabel);
    const safeReason = escapeInvoiceCancellationHtml(cancellationReason);
    const reasonMarkup = safeReason
        ? `<p style="margin: 6px 0 0; font-size: 12px; line-height: 1.5;"><strong>Reason:</strong> ${safeReason}</p>`
        : '';

    return `
        <div data-invoice-cancellation="true" style="box-sizing: border-box; width: 100%; border: 4px solid #b91c1c; background: #fef2f2; color: #7f1d1d; padding: 16px 20px; margin: 0 0 20px; text-align: center; page-break-inside: avoid;">
            <div style="font-size: 28px; font-weight: 800; letter-spacing: 0.18em;">CANCELED</div>
            ${safeCanceledAt ? `<p style="margin: 6px 0 0; font-size: 12px;"><strong>Canceled:</strong> ${safeCanceledAt}</p>` : ''}
            ${reasonMarkup}
            <p style="margin: 8px 0 0; font-size: 11px;">Historical record — not payable.</p>
        </div>
        ${html}
    `;
};
