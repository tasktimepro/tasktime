import { useInvoices } from '@/hooks/useInvoices';
import UnbilledMetricContent from './UnbilledMetricContent';
import { ArrowLeftIcon, BanknotesIcon, ChartBarIcon, CheckSquareIcon, DocumentTextIcon, PencilIcon, ArchiveBoxIcon, TrashIcon, HandCoinsIcon, CheckIcon } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { useState, useMemo, useCallback, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import TaskTree from './TaskTree';
import InvoiceGenerator from './InvoiceGenerator';
import InvoicesList from './InvoicesList';
import { BILLING_FEATURES } from '@/config/billingFeatures';
import { useBilling } from '@/contexts/BillingContext';
import { evaluateEntitlementFeature } from '@/domain/entitlements/entitlementPolicy';
import EntityProfitabilityPanel from './reports/EntityProfitabilityPanel';
import { DEFAULT_CURRENCY, fetchExchangeRates, formatCurrency, getCurrencySymbol, getProjectCurrency, normalizeCurrencyCode } from '../utils/currencyUtils.ts';
import { millisecondsToHours, toDisplayDate } from '../utils/dateUtils.ts';
import { useToast } from '../hooks/useToast.ts';
import { getInvoiceTotal, getPaidInvoiceConvertedAmount, getInvoicesForProject, isInvoiceOutstanding, isInvoicePaid, isMultiProjectInvoice } from '../utils/invoiceUtils.ts';
import { useTimers } from '../hooks/useTimers.ts';
import { useProjects } from '../hooks/useProjects.ts';
import { useExpenses } from '../hooks/useExpenses.ts';
import { usePreferences } from '../hooks/usePreferences.ts';
import { getBillableDurationMs } from '../utils/timeEntryDurationUtils.ts';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { MoreHorizontal } from 'lucide-react';
import ProjectDeleteDialog from './modals/ProjectDeleteDialog';
import ExpensesSection from './expenses/ExpensesSection';
import useIsMobileLayout from '../hooks/useIsMobileLayout';
import { cn } from '@/lib/utils';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import ProjectNotesEditor from './ProjectNotesEditor';
import ProjectColorIcon from './ProjectColorIcon';
import {
    getProjectDeadlineStatus,
    getProjectEstimateSummary,
    isProjectInQuoteMode,
} from '@/utils/projectPlanningUtils.ts';

function formatHoursMetric(value) {
    if (!Number.isFinite(value)) {
        return '0';
    }

    const roundedValue = Math.round(value * 100) / 100;

    return Number.isInteger(roundedValue) ? roundedValue.toString() : roundedValue.toFixed(2);
}

/**
 * ProjectDashboard component - Main dashboard view for a selected project
 */
const ProjectDashboard = ({
    project,
    tasks,
    timeEntries,
    onBackToProjects,
    paymentMethods,
    businessInfos,
    clients,
    invoices,
    invoiceTemplates,
    activeModal,
    // Modal functions
    openClientModal,
    openProjectModal,
    openBusinessModal,
    openPaymentMethodModal,
    openTemplateModal,
    openTaskModal,
    onViewTask,
    navigateToClient,
    navigateToReports = null,
    navigateToAccount = null,
    openExpenseModal,
    openExpenseView
}) => {
    const isMobileLayout = useIsMobileLayout();
    const billing = useBilling();
    const isProfitabilityAllowed = !BILLING_FEATURES.advancedReportsEnforcement
        || evaluateEntitlementFeature(billing.resolution, 'reports.access').allowed;
    // Invoice editing state
    const [editingInvoice, setEditingInvoice] = useState(null);
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [activeTab, setActiveTab] = useState('tasks');
    const [mobileDocumentGenerator, setMobileDocumentGenerator] = useState(null);
    const [exchangeRates, setExchangeRates] = useState(null);
    const { showError, showSuccess } = useToast();
    const { getTimerForProject } = useTimers({ subscribeToClock: false });
    const { deleteProject, archiveProject, unarchiveProject, updateProject } = useProjects();
    const { expenses } = useExpenses({ includeArchived: true });
    const { preferences } = usePreferences();
    const { invoices: deletionInvoices = [] } = useInvoices({ includeArchived: true });
    const projectTimer = getTimerForProject(project.id);
    const projectCurrency = useMemo(
        () => getProjectCurrency(project, clients, preferences.currency),
        [clients, preferences.currency, project]
    );
    
    // Get invoices for this project
    const projectInvoices = getInvoicesForProject(invoices, project.id);
    const projectHasSharedInvoices = useMemo(() => {
        return getInvoicesForProject([...invoices, ...deletionInvoices], project.id).some((invoice) => isMultiProjectInvoice(invoice));
    }, [invoices, deletionInvoices, project.id]);

    const projectExpenses = useMemo(() => {
        return expenses.filter((expense) => expense.projectId === project.id);
    }, [expenses, project.id]);

    const needsExchangeRatesForProfitability = useMemo(() => {
        const targetCurrency = normalizeCurrencyCode(projectCurrency);
        return projectExpenses.some((expense) => normalizeCurrencyCode(expense?.currency || targetCurrency) !== targetCurrency)
            || projectInvoices.some((invoice) => normalizeCurrencyCode(invoice?.currency || targetCurrency) !== targetCurrency);
    }, [projectCurrency, projectExpenses, projectInvoices]);

    useEffect(() => {
        if (!isProfitabilityAllowed || !needsExchangeRatesForProfitability || exchangeRates) {
            return undefined;
        }

        let active = true;
        fetchExchangeRates()
            .then((result) => {
                if (active && result?.rates) {
                    setExchangeRates(result.rates);
                }
            })
            .catch(() => {
                // Keep currency safety guard active if FX rates cannot load.
            });

        return () => {
            active = false;
        };
    }, [isProfitabilityAllowed, needsExchangeRatesForProfitability, exchangeRates]);

    const expenseTotalsByCurrency = useMemo(() => {
        return projectExpenses.reduce((acc, expense) => {
            const currency = expense.currency || preferences.currency || DEFAULT_CURRENCY;
            acc[currency] = (acc[currency] || 0) + (expense.amount || 0);
            return acc;
        }, {});
    }, [projectExpenses, preferences.currency]);

    const unbilledExpenseTotalsByCurrency = useMemo(() => {
        return projectExpenses
            .filter((expense) => expense.billable && expense.billingStatus === 'unbilled')
            .reduce((acc, expense) => {
                const currency = expense.currency || preferences.currency || DEFAULT_CURRENCY;
                acc[currency] = (acc[currency] || 0) + (expense.amount || 0);
                return acc;
            }, {});
    }, [projectExpenses, preferences.currency]);

    const formatAmounts = (amounts) => {
        const entries = Object.entries(amounts).filter(([, value]) => value > 0);
        if (entries.length === 0) return '—';
        if (entries.length === 1) {
            const [currency, value] = entries[0];
            return formatCurrency(value, currency);
        }
        return entries.map(([currency, value]) => `${formatCurrency(value, currency)} ${currency}`).join(' · ');
    };
    
    /**
     * Handle editing an existing invoice
     */
    const handleEditInvoice = (invoice) => {
        // Check if a timer is currently active (running, not paused)
        if (projectTimer && !projectTimer.isPaused) {
            showError('Cannot update an invoice while a timer is active. Please pause the timer first.');
            return;
        }
        
        setEditingInvoice(invoice);
    };

    const performProjectDeletion = useCallback(async (projectId, shouldDeleteInvoices = false) => {
        try {
            await deleteProject(projectId, { includeInvoiceDeletion: shouldDeleteInvoices });
            showSuccess('Project deleted successfully');
            return true;
        } catch (error) {
            showError(error.message || 'Unable to delete project');
            return false;
        }
    }, [deleteProject, showSuccess, showError]);

    const handleEditProject = () => {
        openProjectModal?.(project);
    };

    const handleArchiveProject = () => {
        archiveProject(project.id);
        showSuccess('Project archived');
    };

    const handleUnarchiveProject = () => {
        unarchiveProject(project.id);
        showSuccess('Project unarchived');
    };

    const handleDeleteProject = () => {
        setShowDeleteModal(true);
    };

    const handleConfirmDelete = async () => {
        if (!await performProjectDeletion(project.id, false)) return;
        setShowDeleteModal(false);
        onBackToProjects();
    };

    const handleForceDelete = async () => {
        if (!await performProjectDeletion(project.id, true)) return;
        setShowDeleteModal(false);
        onBackToProjects();
    };

    const handleCloseDeleteModal = () => {
        setShowDeleteModal(false);
    };

    const handleOpenMobileDocumentGenerator = useCallback((mode) => {
        setMobileDocumentGenerator((previous) => ({
            mode,
            key: (previous?.key || 0) + 1,
        }));
    }, []);

    const handleResolveDeadline = useCallback(() => {
        if (!project.deadline) {
            return;
        }

        updateProject(project.id, { deadlineResolvedAt: Date.now() });
        showSuccess('Project deadline marked complete.');
    }, [project.deadline, project.id, showSuccess, updateProject]);

    const handleReopenDeadline = useCallback(() => {
        if (!project.deadline) {
            return;
        }

        updateProject(project.id, { deadlineResolvedAt: null });
        showSuccess('Project deadline reopened.');
    }, [project.deadline, project.id, showSuccess, updateProject]);

    const projectIsQuoteMode = isProjectInQuoteMode(project);
    const showActivateProjectActions = projectIsQuoteMode && !project.archived && !project.isPersonal;

    const handleActivateProject = useCallback(() => {
        if (!showActivateProjectActions) {
            return;
        }

        updateProject(project.id, { statusMode: 'active' });
        showSuccess('Project is now active and ready to generate invoices.');
    }, [project.id, showActivateProjectActions, showSuccess, updateProject]);

    // Get tasks for this project
    const projectTasks = tasks.filter(task => task.projectId === project.id);

    // Get time entries for this project's tasks
    const projectTaskIds = projectTasks.map(task => task.id);

    const projectTimeEntries = timeEntries.filter(entry => 
        projectTaskIds.includes(entry.taskId)
    );

    // Calculate project metrics
    const projectMetrics = useMemo(() => {
        // Total revenue from paid invoices only
        const totalRevenue = projectInvoices.reduce((total, invoice) => {
            if (isInvoicePaid(invoice)) {
                const resolvedPaidAmount = getPaidInvoiceConvertedAmount(invoice, projectCurrency);
                return total + (resolvedPaidAmount.success ? resolvedPaidAmount.amount : getInvoiceTotal(invoice));
            }
            return total;
        }, 0);

        // Calculate pending amount from unpaid invoices
        const pendingAmount = projectInvoices.reduce((total, invoice) => {
            if (isInvoiceOutstanding(invoice)) {
                return total + getInvoiceTotal(invoice);
            }
            return total;
        }, 0);

        // Calculate unbilled potential revenue
        let potentialRevenue = 0;

        if (project.hourlyRate && !project.flatRate) {
            // Get explicitly billable tasks (tasks with billable === true)
            const billableTasks = projectTasks.filter(task => task.billable === true);
            const billableTaskIds = billableTasks.map(task => task.id);
            
            // Get time entries for billable tasks that haven't been billed yet
            const unbilledEntries = projectTimeEntries.filter(entry => {
                // Only include entries for tasks that are explicitly marked as billable
                if (!billableTaskIds.includes(entry.taskId)) return false;
                
                // Find the task for this entry
                const task = projectTasks.find(t => t.id === entry.taskId);
                if (!task) return false;
                if (!entry.end || entry.end <= entry.start) return false;
                
                // Use task-specific lastBilledAt - if never billed, all entries are pending
                const taskLastBilledAt = task.lastBilledAt || 0;
                
                // Only include entries created after this task's last billing date
                return entry.start > taskLastBilledAt;
            });

            // Group unbilled entries by task and round each task's hours (same logic as invoice)
            const taskTimeMap = {};
            unbilledEntries.forEach(entry => {
                if (!taskTimeMap[entry.taskId]) {
                    taskTimeMap[entry.taskId] = 0;
                }
                taskTimeMap[entry.taskId] += getBillableDurationMs(entry);
            });

            // Calculate total rounded hours (matching invoice calculation)
            const unbilledHours = Object.values(taskTimeMap).reduce((total, taskTime) => {
                const taskHours = millisecondsToHours(taskTime);
                const roundedTaskHours = Math.round(taskHours * 100) / 100; // Round to 2 decimal places
                return total + roundedTaskHours;
            }, 0);

            potentialRevenue = unbilledHours * project.hourlyRate;
        }

        return {
            totalRevenue,
            pendingAmount,
            potentialRevenue
        };
    }, [projectCurrency, projectTimeEntries, projectInvoices, project, projectTasks]);

    const projectClient = useMemo(() => {
        if (!project.preferredClientId) return null;
        return clients.find(client => client.id === project.preferredClientId) || null;
    }, [clients, project.preferredClientId]);

    const planningSummary = useMemo(() => {
        return getProjectEstimateSummary(
            project,
            tasks,
            timeEntries,
            clients,
            preferences.currency || DEFAULT_CURRENCY
        );
    }, [clients, preferences.currency, project, tasks, timeEntries]);

    const deadlineStatus = useMemo(() => getProjectDeadlineStatus(project), [project]);
    const hasPlanningMetrics = !project.isPersonal && (
        planningSummary.hasTaskEstimates
        || planningSummary.hasBudgetAmount
        || deadlineStatus.hasDeadline
    );
    const estimateProgressRatio = planningSummary.estimatedHours > 0
        ? planningSummary.actualHours / planningSummary.estimatedHours
        : null;
    const projectedEarnings = Math.max(
        projectMetrics.totalRevenue + projectMetrics.pendingAmount + projectMetrics.potentialRevenue,
        planningSummary.estimatedAmount
    );
    const targetProgressRatio = planningSummary.effectiveTargetAmount && planningSummary.effectiveTargetAmount > 0
        ? projectedEarnings / planningSummary.effectiveTargetAmount
        : null;
    const targetAmountDelta = planningSummary.effectiveTargetAmount !== null
        ? planningSummary.effectiveTargetAmount - projectedEarnings
        : null;
    return (
        <div className={cn('space-y-6', isMobileLayout && 'space-y-4')}>
            {/* Header */}
            <div className={cn('flex justify-between gap-3 items-center')}>
                <div className={cn('flex items-center min-w-0', isMobileLayout ? 'flex-1 gap-3' : 'space-x-4')}>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={onBackToProjects}
                        className="text-muted-foreground hover:text-foreground"
                        title="Back to Projects"
                        aria-label="Back to Projects"
                    >
                        <ArrowLeftIcon className="h-5 w-5" />
                    </Button>

                    <div>
                        <div className="flex items-center flex-wrap gap-2">
                            <ProjectColorIcon
                                project={project}
                                client={projectClient}
                                className="h-6 w-6"
                                testId="project-dashboard-icon"
                                title={project.color ? 'Project color' : projectClient?.color ? 'Client inherited color' : 'Project'}
                            />
                            <h1 className="text-2xl font-bold text-foreground">{project.title}</h1>
                            {projectIsQuoteMode && (
                                <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                                    Quote stage
                                </span>
                            )}
                            {project.archived && (
                                <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                                    Archived
                                </span>
                            )}
                        </div>

                        {(projectClient || (project.hourlyRate && !project.flatRate)) && (
                            <p className="text-sm text-muted-foreground">
                                {projectClient && (
                                    <>
                                        <button
                                            type="button"
                                            onClick={() => navigateToClient?.(projectClient.id)}
                                            className="hover:text-foreground hover:underline cursor-pointer"
                                        >
                                            {projectClient.title}
                                        </button>
                                        {project.hourlyRate && !project.flatRate && (
                                            <span className="mx-1">•</span>
                                        )}
                                    </>
                                )}
                                {project.hourlyRate && !project.flatRate && (
                                    <span className="sensitive-data">
                                        {`${getCurrencySymbol(projectCurrency)}${project.hourlyRate}/${projectCurrency} per hour`}
                                    </span>
                                )}
                            </p>
                        )}
                    </div>
                </div>

                <div className={cn('flex items-center gap-3', isMobileLayout && 'shrink-0')}>
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button
                                variant="outline"
                                size="icon"
                                className="shrink-0 rounded-full text-muted-foreground"
                                title="More actions"
                                aria-label="More actions"
                            >
                                <MoreHorizontal className="h-5 w-5" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                            {!project.isPersonal && isMobileLayout && (
                                <DropdownMenuItem
                                    onSelect={() => handleOpenMobileDocumentGenerator(projectIsQuoteMode ? 'quote' : 'invoice')}
                                    className="flex items-center space-x-2 pr-5"
                                >
                                    <DocumentTextIcon className="h-4 w-4" />
                                    <span>{projectIsQuoteMode ? 'Generate Quote' : 'Generate Invoice'}</span>
                                </DropdownMenuItem>
                            )}
                            {showActivateProjectActions && (
                                <DropdownMenuItem
                                    onClick={handleActivateProject}
                                    className="status-success-action flex items-center space-x-2 pr-5"
                                >
                                    <CheckIcon className="h-4 w-4" />
                                    <span>Activate Project</span>
                                </DropdownMenuItem>
                            )}
                            <DropdownMenuItem
                                onClick={handleEditProject}
                                className="status-warning-action flex items-center space-x-2 pr-5"
                            >
                                <PencilIcon className="h-4 w-4" />
                                <span>Edit</span>
                            </DropdownMenuItem>
                            {project.archived ? (
                                <DropdownMenuItem
                                    onClick={handleUnarchiveProject}
                                    className="status-info-action flex items-center space-x-2 pr-5"
                                >
                                    <ArchiveBoxIcon className="h-4 w-4" />
                                    <span>Unarchive</span>
                                </DropdownMenuItem>
                            ) : (
                                <DropdownMenuItem
                                    onClick={handleArchiveProject}
                                    className="status-info-action flex items-center space-x-2 pr-5"
                                >
                                    <ArchiveBoxIcon className="h-4 w-4" />
                                    <span>Archive</span>
                                </DropdownMenuItem>
                            )}
                            <DropdownMenuItem
                                onClick={handleDeleteProject}
                                className="status-danger-action flex items-center space-x-2 pr-5"
                            >
                                <TrashIcon className="h-4 w-4" />
                                <span>Delete</span>
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>

                    {!project.isPersonal && (!isMobileLayout && (
                        <InvoiceGenerator
                            project={project}
                            timeEntries={projectTimeEntries}
                            paymentMethods={paymentMethods}
                            businessInfos={businessInfos}
                            clients={clients}
                            activeModal={activeModal}
                            mode={projectIsQuoteMode ? 'quote' : 'invoice'}
                            // Modal functions
                            openClientModal={openClientModal}
                            openProjectModal={openProjectModal}
                            openBusinessModal={openBusinessModal}
                            openPaymentMethodModal={openPaymentMethodModal}
                            openTemplateModal={openTemplateModal}
                        />
                    ))}
                </div>
            </div>

            <ProjectDeleteDialog
                isOpen={showDeleteModal}
                onClose={handleCloseDeleteModal}
                project={project}
                hasInvoices={getInvoicesForProject([...invoices, ...deletionInvoices], project.id).length > 0}
                hasSharedInvoices={projectHasSharedInvoices}
                onConfirmDelete={handleConfirmDelete}
                onArchive={() => {
                    handleArchiveProject();
                    handleCloseDeleteModal();
                }}
                onForceDelete={handleForceDelete}
            />

            {mobileDocumentGenerator && (
                <InvoiceGenerator
                    key={`mobile-document-generator-${mobileDocumentGenerator.mode}-${mobileDocumentGenerator.key}`}
                    project={project}
                    timeEntries={projectTimeEntries}
                    paymentMethods={paymentMethods}
                    businessInfos={businessInfos}
                    clients={clients}
                    activeModal={activeModal}
                    showButton={false}
                    mode={mobileDocumentGenerator.mode}
                    openClientModal={openClientModal}
                    openProjectModal={openProjectModal}
                    openBusinessModal={openBusinessModal}
                    openPaymentMethodModal={openPaymentMethodModal}
                    openTemplateModal={openTemplateModal}
                />
            )}

            {/* Project Metrics - Only show for non-personal projects */}
            {!project.isPersonal && (
                <div
                    className={cn(
                        isMobileLayout
                            ? '-mx-4 flex gap-3 overflow-x-auto px-4 pb-[2px] scrollbar-hide'
                            : 'grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4'
                    )}
                    data-testid="project-metrics-row"
                >
                    <Card className={cn('h-full', isMobileLayout && 'h-auto min-w-[15.5rem] flex-shrink-0')}>
                        <CardContent className={cn('flex items-center h-full', isMobileLayout ? 'p-3' : 'p-5')}>
                            <UnbilledMetricContent
                                testId="project-unbilled-metric-content"
                                workAmount={formatCurrency(projectMetrics.potentialRevenue, projectCurrency)}
                                expenseAmount={Object.values(unbilledExpenseTotalsByCurrency).some(amount => amount > 0)
                                    ? formatAmounts(unbilledExpenseTotalsByCurrency) : null}
                            />
                        </CardContent>
                    </Card>

                    <Card className={cn('h-full', isMobileLayout && 'h-auto min-w-[15.5rem] flex-shrink-0')}>
                        <CardContent className={cn('flex items-center h-full', isMobileLayout ? 'p-3' : 'p-5')}>
                            <div className="flex items-center w-full">
                                <div className="flex-shrink-0">
                                    <DocumentTextIcon className="h-5 w-5 text-muted-foreground" />
                                </div>
                                <div className="ml-4 w-0 flex-1">
                                    <dl>
                                        <dt className="text-sm font-medium text-muted-foreground truncate">Pending</dt>
                                        <dd className={cn('font-semibold text-foreground', isMobileLayout ? 'text-base' : 'text-lg')}>
                                            <span className="sensitive-data">
                                                {formatCurrency(projectMetrics.pendingAmount, projectCurrency)}
                                            </span>
                                        </dd>
                                    </dl>
                                </div>
                            </div>
                        </CardContent>
                    </Card>

                    {projectExpenses.length > 0 && (
                        <Card className={cn('h-full', isMobileLayout && 'h-auto min-w-[15.5rem] flex-shrink-0')}>
                            <CardContent className={cn('flex items-center h-full', isMobileLayout ? 'p-3' : 'p-5')}>
                                <div className="flex items-center w-full">
                                    <div className="flex-shrink-0">
                                        <HandCoinsIcon className="h-5 w-5 text-muted-foreground" />
                                    </div>
                                    <div className="ml-4 w-0 flex-1">
                                        <dl>
                                            <dt className="text-sm font-medium text-muted-foreground truncate">Expenses</dt>
                                            <dd className={cn('font-semibold text-foreground', isMobileLayout ? 'text-base' : 'text-lg')}>
                                                <span className="sensitive-data">
                                                    {formatAmounts(expenseTotalsByCurrency)}
                                                </span>
                                            </dd>
                                        </dl>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>
                    )}

                    <Card className={cn('h-full', isMobileLayout && 'h-auto min-w-[15.5rem] flex-shrink-0')}>
                        <CardContent className={cn('flex items-center h-full', isMobileLayout ? 'p-3' : 'p-5')}>
                            <div className="flex items-center w-full">
                                <div className="flex-shrink-0">
                                    <BanknotesIcon className="h-5 w-5 text-muted-foreground" />
                                </div>
                                <div className="ml-4 w-0 flex-1">
                                    <dl>
                                        <dt className="text-sm font-medium text-muted-foreground truncate">Paid Revenue</dt>
                                        <dd className={cn('font-semibold text-foreground', isMobileLayout ? 'text-base' : 'text-lg')}>
                                            <span className="sensitive-data">
                                                {formatCurrency(projectMetrics.totalRevenue, projectCurrency)}
                                            </span>
                                        </dd>
                                    </dl>
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                </div>
            )}

            {(() => {
                const showInvoicesTab = !project.isPersonal && !projectIsQuoteMode;
                const resolvedActiveTab = activeTab === 'invoices' && !showInvoicesTab ? 'tasks' : activeTab;
                const tabTriggerClassName = cn(
                    'flex items-center gap-1.5 font-medium text-sm whitespace-nowrap transition-colors',
                    isMobileLayout
                        ? 'rounded-full border border-border bg-transparent px-3 py-1.5 text-muted-foreground data-[state=active]:border-theme-accent data-[state=active]:bg-theme-accent/10 data-[state=active]:text-foreground data-[state=active]:shadow-none'
                        : 'mr-7 border-b-2 border-transparent rounded-none bg-transparent px-1 py-2 text-muted-foreground data-[state=active]:bg-transparent data-[state=active]:border-theme-accent data-[state=active]:text-foreground data-[state=active]:shadow-none hover:text-foreground hover:border-border'
                );

                return (
                    <Tabs value={resolvedActiveTab} onValueChange={setActiveTab}>
                        <TabsList className={cn(
                            'w-full bg-transparent rounded-none',
                            isMobileLayout
                                ? 'h-auto flex-wrap justify-start gap-2 border-0 p-0'
                                : 'justify-start border-b border-border p-0'
                        )}>
                            <TabsTrigger value="tasks" className={tabTriggerClassName}>
                                <CheckSquareIcon className="h-4 w-4" aria-hidden="true" />
                                <span>Tasks</span>
                            </TabsTrigger>
                            <TabsTrigger value="notes" className={tabTriggerClassName}>
                                <PencilIcon className="h-4 w-4" aria-hidden="true" />
                                <span>Notes</span>
                            </TabsTrigger>
                            <TabsTrigger value="expenses" className={tabTriggerClassName}>
                                <HandCoinsIcon className="h-4 w-4" aria-hidden="true" />
                                <span>Expenses ({projectExpenses.length})</span>
                            </TabsTrigger>
                            {showInvoicesTab && (
                                <TabsTrigger value="invoices" className={tabTriggerClassName}>
                                    <DocumentTextIcon className="h-4 w-4" aria-hidden="true" />
                                    <span>Invoices ({projectInvoices.length})</span>
                                </TabsTrigger>
                            )}
                            <TabsTrigger value="profitability" className={tabTriggerClassName}>
                                <ChartBarIcon className="h-4 w-4" aria-hidden="true" />
                                <span>Profitability</span>
                            </TabsTrigger>
                        </TabsList>

                        <TabsContent value="tasks" className="mt-4 space-y-6">
                            <Card>
                                <CardContent className={cn(isMobileLayout ? 'px-3 py-3' : 'pt-6')}>
                                    <TaskTree
                                        project={project}
                                        onEditTask={openTaskModal}
                                        onViewTask={onViewTask}
                                    />
                                </CardContent>
                            </Card>

                            {hasPlanningMetrics && (
                                <Card data-testid="planning-progress-card">
                                    <CardHeader className={cn(isMobileLayout && 'px-3 py-3')}>
                                        <div className="flex flex-wrap items-center gap-3">
                                            <CardTitle className="text-lg">Planning &amp; Progress</CardTitle>
                                            {showActivateProjectActions && (
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    leadingIcon={CheckIcon}
                                                    className="ml-auto"
                                                    onClick={handleActivateProject}
                                                >
                                                    Activate Project
                                                </Button>
                                            )}
                                        </div>
                                    </CardHeader>
                                    <CardContent className={cn(isMobileLayout ? 'space-y-4 px-3 pb-3 pt-0' : 'space-y-4')}>
                                        <div className={cn('grid gap-4', isMobileLayout ? 'grid-cols-1' : 'md:grid-cols-2 xl:grid-cols-3')}>
                                            {planningSummary.hasTaskEstimates && (
                                                <div className="space-y-2 rounded-lg border border-border p-4">
                                                    <p className="text-sm font-medium text-foreground">Estimated hours</p>
                                                    <p className="text-sm text-muted-foreground">
                                                        {formatHoursMetric(planningSummary.actualHours)} of {formatHoursMetric(planningSummary.estimatedHours)} hours tracked
                                                    </p>
                                                    {estimateProgressRatio !== null && (
                                                        <>
                                                            <div className="h-2 overflow-hidden rounded-full bg-muted">
                                                                <div
                                                                    className="h-full rounded-full bg-primary"
                                                                    style={{ width: `${Math.min(estimateProgressRatio * 100, 100)}%` }}
                                                                />
                                                            </div>
                                                            <p className="text-xs text-muted-foreground">
                                                                {Math.round(estimateProgressRatio * 100)}% of estimated hours used
                                                            </p>
                                                        </>
                                                    )}
                                                </div>
                                            )}

                                            {(planningSummary.estimatedAmount > 0 || planningSummary.hasBudgetAmount) && (
                                                <div className="space-y-2 rounded-lg border border-border p-4">
                                                    <p className="text-sm font-medium text-foreground">
                                                        {planningSummary.hasBudgetAmount ? 'Target amount' : 'Quoted amount'}
                                                    </p>
                                                    {planningSummary.hasBudgetAmount && planningSummary.effectiveTargetAmount !== null && (
                                                        <p className="text-sm text-muted-foreground sensitive-data">
                                                            Target amount: {formatCurrency(planningSummary.effectiveTargetAmount, planningSummary.currency)}
                                                        </p>
                                                    )}
                                                    {!planningSummary.hasBudgetAmount && planningSummary.estimatedAmount > 0 && (
                                                        <p className="text-sm text-muted-foreground sensitive-data">
                                                            Quoted amount: {formatCurrency(planningSummary.estimatedAmount, planningSummary.currency)}
                                                        </p>
                                                    )}
                                                    {targetProgressRatio !== null && (
                                                        <>
                                                            <div className="h-2 overflow-hidden rounded-full bg-muted">
                                                                <div
                                                                    className="h-full rounded-full bg-foreground"
                                                                    style={{ width: `${Math.min(targetProgressRatio * 100, 100)}%` }}
                                                                />
                                                            </div>
                                                            {targetAmountDelta !== null && (
                                                                <p className="text-xs text-muted-foreground sensitive-data">
                                                                    {targetAmountDelta > 0
                                                                        ? `Remaining to target: ${formatCurrency(targetAmountDelta, planningSummary.currency)}`
                                                                        : targetAmountDelta < 0
                                                                            ? `Ahead of target by ${formatCurrency(Math.abs(targetAmountDelta), planningSummary.currency)}`
                                                                            : 'On target'}
                                                                </p>
                                                            )}
                                                            <p className="text-xs text-muted-foreground sensitive-data">
                                                                Projected earnings: {formatCurrency(projectedEarnings, planningSummary.currency)}
                                                            </p>
                                                        </>
                                                    )}
                                                </div>
                                            )}

                                            {deadlineStatus.hasDeadline && (
                                                <div className="space-y-2 rounded-lg border border-border p-4">
                                                    <div className="flex items-start justify-between gap-3">
                                                        <p className="text-sm font-medium text-foreground">Deadline</p>
                                                        {deadlineStatus.isResolved && (
                                                            <Badge variant="success" className="gap-1 whitespace-nowrap">
                                                                <CheckIcon className="h-3 w-3" />
                                                                Completed {toDisplayDate(deadlineStatus.resolvedAt, { month: 'short', day: 'numeric' })}
                                                            </Badge>
                                                        )}
                                                        {!deadlineStatus.isResolved && deadlineStatus.isOverdue && (
                                                            <Badge variant="warning" className="whitespace-nowrap">
                                                                Overdue
                                                            </Badge>
                                                        )}
                                                    </div>
                                                    <p className="text-sm font-medium text-foreground">
                                                        {deadlineStatus.deadline}
                                                    </p>
                                                    {!deadlineStatus.isResolved && (
                                                        <p className="text-sm text-muted-foreground">
                                                            {deadlineStatus.isOverdue
                                                                ? `${Math.abs(deadlineStatus.daysRemaining || 0)} day${Math.abs(deadlineStatus.daysRemaining || 0) === 1 ? '' : 's'} overdue`
                                                                : deadlineStatus.isToday
                                                                    ? 'Due today'
                                                                    : `${deadlineStatus.daysRemaining} day${deadlineStatus.daysRemaining === 1 ? '' : 's'} remaining`}
                                                        </p>
                                                    )}
                                                    {!project.archived && (
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            size="sm"
                                                            className="mt-1"
                                                            onClick={deadlineStatus.isResolved ? handleReopenDeadline : handleResolveDeadline}
                                                        >
                                                            {deadlineStatus.isResolved ? 'Reopen deadline' : 'Mark complete'}
                                                        </Button>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    </CardContent>
                                </Card>
                            )}
                        </TabsContent>

                        <TabsContent value="notes" className="mt-4">
                            <ProjectNotesEditor key={project.id} project={project} />
                        </TabsContent>

                        <TabsContent value="expenses" className="mt-4">
                            <ExpensesSection
                                clientId={projectClient?.id}
                                projectId={project.id}
                                clients={clients}
                                projects={[project]}
                                openExpenseModal={openExpenseModal}
                                openExpenseView={openExpenseView}
                                defaultExpanded={true}
                                collapsible={false}
                            />
                        </TabsContent>

                        {showInvoicesTab && (
                            <TabsContent value="invoices" className="mt-4">
                                <Card>
                                    <CardHeader className={cn(isMobileLayout && 'px-3 py-3')}>
                                        <div className="flex flex-wrap items-center justify-between gap-3">
                                            <CardTitle className="text-lg">
                                                Invoices ({projectInvoices.length})
                                            </CardTitle>

                                            <div className="ml-auto shrink-0">
                                                <InvoiceGenerator
                                                    project={project}
                                                    timeEntries={projectTimeEntries}
                                                    editingInvoice={editingInvoice}
                                                    onInvoiceSaved={() => setEditingInvoice(null)}
                                                    paymentMethods={paymentMethods}
                                                    businessInfos={businessInfos}
                                                    clients={clients}
                                                    activeModal={activeModal}
                                                    openClientModal={openClientModal}
                                                    openProjectModal={openProjectModal}
                                                    openBusinessModal={openBusinessModal}
                                                    openPaymentMethodModal={openPaymentMethodModal}
                                                    openTemplateModal={openTemplateModal}
                                                />
                                            </div>
                                        </div>
                                    </CardHeader>

                                    <CardContent id="project-invoices-list" className={cn(isMobileLayout && 'px-3 pb-3 pt-0')}>
                                        <InvoicesList
                                            projectInvoices={projectInvoices}
                                            onEditInvoice={handleEditInvoice}
                                            paymentMethods={paymentMethods}
                                            businessInfos={businessInfos}
                                            clients={clients}
                                            hideNewInvoiceButton={true}
                                            invoiceTemplates={invoiceTemplates}
                                        />
                                    </CardContent>
                                </Card>
                            </TabsContent>
                        )}

                        <TabsContent value="profitability" className="mt-4">
                            <EntityProfitabilityPanel
                                scope="project"
                                currency={projectCurrency}
                                project={project}
                                client={projectClient}
                                projects={[project]}
                                clients={clients}
                                tasks={projectTasks}
                                timeEntries={projectTimeEntries}
                                invoices={projectInvoices}
                                expenses={projectExpenses}
                                unbilledWorkAmount={projectMetrics.potentialRevenue}
                                exchangeRates={exchangeRates}
                                onOpenReports={navigateToReports ? () => navigateToReports({ section: 'work-summary' }) : null}
                                onOpenBilling={navigateToAccount ? () => navigateToAccount({ section: 'billing' }) : null}
                                onOpenSync={navigateToAccount ? () => navigateToAccount({ section: 'sync' }) : null}
                            />
                        </TabsContent>
                    </Tabs>
                );
            })()}
        </div>
    );
};

export default ProjectDashboard;
