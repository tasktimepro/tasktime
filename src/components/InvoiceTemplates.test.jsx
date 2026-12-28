import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import InvoiceTemplates from './InvoiceTemplates';
import { toDisplayDate } from '../utils/dateUtils';

const templatesState = vi.hoisted(() => ({
    items: [],
    deleteInvoiceTemplate: vi.fn(),
}));

const toastMocks = vi.hoisted(() => ({
    showSuccess: vi.fn(),
    showError: vi.fn(),
}));

vi.mock('../hooks/useInvoiceTemplates.ts', () => ({
    useInvoiceTemplates: () => ({
        invoiceTemplates: templatesState.items,
        deleteInvoiceTemplate: templatesState.deleteInvoiceTemplate,
    }),
}));

vi.mock('../hooks/useBusinessInfos.ts', () => ({
    useBusinessInfos: () => ({
        defaultBusinessInfo: null,
    }),
}));

vi.mock('../hooks/useBusinessBrandAssets.ts', () => ({
    useBusinessBrandAssets: () => ({
        businessBrandAssets: [],
        getBusinessBrandAsset: vi.fn(() => null),
    }),
}));

vi.mock('../hooks/usePreferences.ts', () => ({
    usePreferences: () => ({
        preferences: { currency: 'EUR' },
    }),
}));

vi.mock('../hooks/useToast.ts', () => ({
    useToast: () => toastMocks,
}));

vi.mock('../utils/pdfUtils.ts', () => ({
    generatePDF: vi.fn(),
    getCurrentInvoiceHtmlContent: vi.fn(() => '<div>Sample template preview</div>'),
}));

describe('InvoiceTemplates', () => {
    beforeEach(() => {
        templatesState.items = [];
        templatesState.deleteInvoiceTemplate.mockReset();
        toastMocks.showSuccess.mockReset();
        toastMocks.showError.mockReset();
    });

    it('renders safely when a legacy or imported template omits invoiceNumberFormat, currentSequentialNumber, or createdAt', () => {
        templatesState.items = [
            {
                id: 'tpl-legacy',
                name: 'Legacy Consulting Template',
                prefix: 'INV-',
                useSequentialNumbers: true,
                isDefault: true,
            },
            {
                id: 'tpl-full',
                name: 'Standard Format',
                invoiceNumberFormat: 'INV-{year}-{sequential}',
                useSequentialNumbers: true,
                currentSequentialNumber: 42,
                sequentialNumberDigits: 4,
                dueDateType: 'fixed-days',
                dueDateDays: 14,
                createdAt: Date.UTC(2026, 0, 15),
            },
        ];

        render(<InvoiceTemplates openTemplateModal={vi.fn()} editTemplateModal={vi.fn()} />);

        expect(screen.getByText('Legacy Consulting Template')).toBeInTheDocument();
        expect(screen.getByText('Invoice Number: INV-0001')).toBeInTheDocument();
        expect(screen.getByText('Next Sequential: #0001')).toBeInTheDocument();
        expect(screen.getByText('Standard Format')).toBeInTheDocument();
        expect(screen.getByText('Next Sequential: #0042')).toBeInTheDocument();
    });

    it('renders empty state and handles preview and delete confirmation flows', async () => {
        const user = userEvent.setup();
        const openTemplateModal = vi.fn();
        const editTemplateModal = vi.fn();

        const { rerender } = render(
            <InvoiceTemplates openTemplateModal={openTemplateModal} editTemplateModal={editTemplateModal} />
        );

        expect(screen.getByText('No templates')).toBeInTheDocument();

        templatesState.items = [
            {
                id: 'tpl-1',
                name: 'Primary Template',
                invoiceNumberFormat: 'INV-{sequential}',
                useSequentialNumbers: true,
                currentSequentialNumber: 7,
                dueDateType: 'fixed-weeks',
                dueDateWeeks: 2,
                isDefault: true,
                createdAt: Date.UTC(2026, 2, 1),
            },
        ];

        rerender(<InvoiceTemplates openTemplateModal={openTemplateModal} editTemplateModal={editTemplateModal} />);

        await user.click(screen.getByRole('button', { name: 'More actions' }));
        await user.click(screen.getByRole('menuitem', { name: 'Preview' }));
        expect(screen.getByText('Template Preview - Primary Template')).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Close dialog' }));

        await user.click(screen.getByRole('button', { name: 'More actions' }));
        await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
        await user.click(screen.getByRole('button', { name: 'Delete' }));

        expect(templatesState.deleteInvoiceTemplate).toHaveBeenCalledWith('tpl-1');
    });

    it('handles due date variants, edit action, sample PDF download, and delete error feedback', async () => {
        const user = userEvent.setup();
        const editTemplateModal = vi.fn();
        templatesState.deleteInvoiceTemplate.mockRejectedValueOnce(new Error('Template is in use'));
        templatesState.items = [
            {
                id: 'tpl-precise',
                name: 'Precise Due Template',
                invoiceNumberFormat: 'INV-{year}-{sequential}',
                useSequentialNumbers: false,
                dueDateType: 'precise-date',
                dueDatePrecise: '2026-12-31',
                brandingOptions: { showBusinessLogo: false, useBusinessPrimaryColor: false },
            },
            {
                id: 'tpl-none',
                name: 'No Due Template',
                invoiceNumberFormat: 'INV-{date}',
                dueDateType: 'none',
            },
            {
                id: 'tpl-zero',
                name: 'Zero Days Template',
                invoiceNumberFormat: 'INV-{date}',
                dueDateType: 'fixed-days',
                dueDateDays: 0,
            },
        ];

        render(<InvoiceTemplates autoOpenCreate={true} openTemplateModal={vi.fn()} editTemplateModal={editTemplateModal} />);

        expect(screen.getByText(`Due date: ${toDisplayDate('2026-12-31')}`)).toBeInTheDocument();
        expect(screen.getByText('Due date will not be shown')).toBeInTheDocument();
        expect(screen.getByText('Due date: Not specified')).toBeInTheDocument();
        expect(screen.getByText(/without logo/)).toBeInTheDocument();
        expect(screen.getByText(/Neutral styling/)).toBeInTheDocument();

        const menuButtons = screen.getAllByRole('button', { name: 'More actions' });
        await user.click(menuButtons[0]);
        await user.click(screen.getByRole('menuitem', { name: 'Edit' }));
        expect(editTemplateModal).toHaveBeenCalledWith(expect.objectContaining({ id: 'tpl-none' }));

        await user.click(menuButtons[0]);
        await user.click(screen.getByRole('menuitem', { name: 'Preview' }));
        await user.click(screen.getByRole('button', { name: 'Download Sample PDF' }));
        await user.click(screen.getByRole('button', { name: 'Close dialog' }));

        await user.click(menuButtons[0]);
        await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
        await user.click(screen.getByRole('button', { name: 'Delete' }));
        expect(toastMocks.showError).toHaveBeenCalledWith('Template is in use');
    });
});
