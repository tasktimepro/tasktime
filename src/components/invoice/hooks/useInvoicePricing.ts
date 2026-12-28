import { useMemo } from 'react';
import { getFiniteInvoiceNumber } from '@/domain/invoices/invoiceNumbers';
import { roundMinorUnits } from '@/utils/currencyUtils';
import { getClientHourlyRate } from '@/utils/projectPlanningUtils';

type TaskItem = {
    id: string;
    parentTaskId?: string | null;
    hours?: number | string;
    hourlyRate?: number | string;
    flatRate?: number | string;
    quantity?: number | string;
    useFlatRate?: boolean;
};

type AdditionalTask = {
    hours?: number | string;
    hourlyRate?: number | string;
    flatRate?: number | string;
    quantity?: number | string;
    useFlatRate?: boolean;
};

type ExpenseItem = {
    id: string;
    amount?: number;
};

type InvoiceOnlyExpenseItem = {
    amount?: number;
};

type BusinessInfo = {
    taxEnabled?: boolean;
    taxRate?: number;
    taxLabel?: string;
};

type ClientInfo = {
    hourlyRate?: number;
    defaultHourlyRate?: number;
    disableTax?: boolean;
};

type ProjectInfo = {
    hourlyRate?: number;
};

type TaxOverride = {
    enabled: boolean;
    rate: string | number;
    label?: string;
};

type InvoicePricingParams = {
    invoiceTasks: TaskItem[];
    additionalTasks: AdditionalTask[];
    expenseItems: ExpenseItem[];
    invoiceOnlyExpenses?: InvoiceOnlyExpenseItem[];
    editableHours: Record<string, number | string>;
    discountType: 'percentage' | 'fixed';
    discountValue: number | string;
    shippingAmount: number | string;
    taxOverride: TaxOverride;
    taskFlatRates: Record<string, number | string>;
    useFlatRate: Record<string, boolean>;
    taskHourlyRates: Record<string, number | string>;
    taskQuantities: Record<string, number | string>;
    selectedTasksForBilling: Record<string, boolean>;
    selectedExpensesForBilling: Record<string, boolean>;
    mergedSubtasks: Record<string, boolean>;
    selectedBusinessInfo?: BusinessInfo | null;
    selectedClient?: ClientInfo | null;
    selectedProject?: ProjectInfo | null;
};

/**
 * useInvoicePricing - Calculates pricing breakdown for invoice.
 */
const useInvoicePricing = ({
    invoiceTasks,
    additionalTasks,
    expenseItems = [],
    invoiceOnlyExpenses = [],
    editableHours,
    discountType,
    discountValue,
    shippingAmount,
    taxOverride,
    taskFlatRates,
    useFlatRate,
    taskHourlyRates,
    taskQuantities,
    selectedTasksForBilling,
    selectedExpensesForBilling = {},
    mergedSubtasks,
    selectedBusinessInfo,
    selectedClient,
    selectedProject
}: InvoicePricingParams) => {
    const selectedClientHourlyRate = getClientHourlyRate(selectedClient);

    const pricing = useMemo(() => {
        if (invoiceTasks.length === 0 && additionalTasks.length === 0 && expenseItems.length === 0 && invoiceOnlyExpenses.length === 0) {
            return {
                subtotal: 0,
                discount: 0,
                shipping: 0,
                tax: 0,
                total: 0,
                totalHours: 0,
                taxRate: 0,
                taxLabel: 'VAT'
            };
        }

        // Calculate project subtotal by adding up task amounts
        let projectSubtotal = 0;
        let additionalTaskAmount = 0;
        let totalHours = 0;
        let expenseAmount = 0;

        const getNumber = (value: unknown, fallback = 0) => {
            return getFiniteInvoiceNumber(value) ?? fallback;
        };

        const getTaskHourlyRate = (task: TaskItem) => {
            if (Object.prototype.hasOwnProperty.call(taskHourlyRates, task.id)) {
                const customRate = getFiniteInvoiceNumber(taskHourlyRates[task.id]);

                if (customRate !== null) {
                    return customRate;
                }

                if (taskHourlyRates[task.id] !== '') {
                    return 0;
                }
            }

            return getFiniteInvoiceNumber(task.hourlyRate)
                ?? getFiniteInvoiceNumber(selectedProject?.hourlyRate)
                ?? getFiniteInvoiceNumber(selectedClientHourlyRate)
                ?? 0;
        };

        // Calculate regular project tasks subtotal (only include selected tasks)
        invoiceTasks.forEach(task => {
            // Skip if task is null or id is missing
            if (!task || !task.id) return;

            // Only include selected tasks in pricing calculation
            if (!selectedTasksForBilling[task.id]) return;

            // Skip subtasks if their parent is merged (they're included in parent calculation)
            if (task.parentTaskId && mergedSubtasks[task?.parentTaskId]) return;

            let taskHours = getNumber(editableHours[task.id] ?? task.hours);

            // If this task has merged subtasks, include their hours too
            if (task && task.id && mergedSubtasks[task.id]) {
                const subtasks = invoiceTasks.filter(subtask => subtask && subtask.parentTaskId === task.id);
                const subtaskHours = subtasks.reduce((total, subtask) => {
                    const hours = getNumber(editableHours[subtask.id] ?? subtask.hours);
                    return total + hours;
                }, 0);
                taskHours += subtaskHours;
            }

            const usesTaskFlatRate = Object.prototype.hasOwnProperty.call(useFlatRate, task.id)
                ? useFlatRate[task.id]
                : task.useFlatRate === true;

            if (usesTaskFlatRate) {
                // Use flat rate for this task with quantity
                const quantity = getFiniteInvoiceNumber(taskQuantities[task.id])
                    ?? getFiniteInvoiceNumber(task.quantity)
                    ?? 1;
                const flatRateValue = getNumber(taskFlatRates[task.id] ?? task.flatRate);
                projectSubtotal += roundMinorUnits(flatRateValue * quantity);
            } else {
                // Only count hours for hourly tasks
                totalHours += taskHours;
                // Calculate parent task amount with its own rate
                const parentHours = getNumber(editableHours[task.id] ?? task.hours);
                const parentHourlyRate = getTaskHourlyRate(task);
                let taskAmount = parentHours * parentHourlyRate;

                // If this task has merged subtasks, calculate each subtask's amount with its own rate
                if (task && task.id && mergedSubtasks[task.id]) {
                    const subtasks = invoiceTasks.filter(subtask => subtask && subtask.parentTaskId === task.id);
                    subtasks.forEach(subtask => {
                        const subtaskHours = getNumber(editableHours[subtask.id] ?? subtask.hours);
                        // Use subtask's own hourly rate if set, otherwise fall back
                        const subtaskHourlyRate = getTaskHourlyRate(subtask);
                        taskAmount += subtaskHours * subtaskHourlyRate;
                    });
                }

                projectSubtotal += roundMinorUnits(taskAmount);
            }
        });

        // Calculate additional tasks subtotal
        additionalTasks.forEach(task => {
            if (task.useFlatRate) {
                // Use flat rate with quantity
                const quantity = getFiniteInvoiceNumber(task.quantity) ?? 1;
                additionalTaskAmount += roundMinorUnits(getNumber(task.flatRate) * quantity);
            } else {
                const hourlyRate = getFiniteInvoiceNumber(task.hourlyRate)
                    ?? getFiniteInvoiceNumber(selectedProject?.hourlyRate)
                    ?? getFiniteInvoiceNumber(selectedClientHourlyRate)
                    ?? 0;
                const taskHours = getNumber(task.hours);
                additionalTaskAmount += roundMinorUnits(taskHours * hourlyRate);
                // Add hours to total for hourly tasks
                totalHours += taskHours;
            }
        });

        expenseItems.forEach(expense => {
            if (!expense || !expense.id) return;
            if (!selectedExpensesForBilling[expense.id]) return;
            expenseAmount += roundMinorUnits(expense.amount || 0);
        });

        invoiceOnlyExpenses.forEach((expense) => {
            if (!expense) return;
            expenseAmount += roundMinorUnits(expense.amount || 0);
        });

        const subtotal = roundMinorUnits(projectSubtotal + additionalTaskAmount + expenseAmount);

        // Calculate discount (clamped to [0, subtotal] so discount cannot cause negative tax/total)
        const discountVal = discountValue === '' ? 0 : discountValue;
        const rawDiscount = discountType === 'percentage'
            ? roundMinorUnits(subtotal * (Number(discountVal) / 100))
            : roundMinorUnits(Number(discountVal));
        const discount = Math.min(Math.max(0, rawDiscount), Math.max(0, subtotal));

        // Subtotal after discount
        const afterDiscount = roundMinorUnits(subtotal - discount);

        // Add shipping (clamped non-negative so negative shipping cannot invert tax/total)
        const shipping = Math.max(0, roundMinorUnits(shippingAmount === '' ? 0 : parseFloat(String(shippingAmount)) || 0));
        const afterShipping = roundMinorUnits(afterDiscount + shipping);

        // Calculate tax
        let taxRate = 0;
        let taxLabel = 'VAT';

        if (taxOverride.enabled) {
            taxRate = taxOverride.rate === '' ? 0 : parseFloat(String(taxOverride.rate)) || 0;
            taxLabel = taxOverride.label || 'Tax';
        } else if (selectedBusinessInfo && selectedBusinessInfo.taxEnabled && (!selectedClient || !selectedClient.disableTax)) {
            // Use business tax settings if enabled and client doesn't have tax disabled
            taxRate = selectedBusinessInfo.taxRate || 0;
            taxLabel = selectedBusinessInfo.taxLabel || 'VAT';
        }

        const tax = roundMinorUnits(afterShipping * (taxRate / 100));
        const total = roundMinorUnits(afterShipping + tax);

        return {
            subtotal,
            discount,
            shipping,
            tax,
            total,
            totalHours: roundMinorUnits(totalHours),
            taxRate,
            taxLabel
        };
    }, [
        selectedProject,
        invoiceTasks,
        additionalTasks,
        expenseItems,
        invoiceOnlyExpenses,
        editableHours,
        discountType,
        discountValue,
        shippingAmount,
        taxOverride,
        taskFlatRates,
        useFlatRate,
        taskHourlyRates,
        taskQuantities,
        selectedTasksForBilling,
        selectedExpensesForBilling,
        mergedSubtasks,
        selectedBusinessInfo,
        selectedClient,
        selectedClientHourlyRate
    ]);

    return pricing;
};

export default useInvoicePricing;
