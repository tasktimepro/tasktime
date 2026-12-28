import { CategoryLabel } from '@/components/expenses/CategoryLabel';
import PropTypes from 'prop-types';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
    BanknotesIcon,
    BuildingOfficeIcon,
    ProjectIcon,
    DocumentTextIcon,
    FilterIcon,
    FunnelXIcon,
    HandCoinsIcon,
    ListFilterIcon,
    CurrencyDollarIcon,
    UserGroupIcon,
    XMarkIcon,
} from '@/components/ui/icons';
import PeriodRangePicker from '@/components/ui/period-range-picker';
import useIsMobileLayout from '@/hooks/useIsMobileLayout';
import { cn } from '@/lib/utils';

const triggerClassName = 'w-full min-w-0 bg-card hover:border-foreground/25 dark:bg-background/80';
const sectionCardClassName = 'rounded-lg border border-border bg-muted/45 p-3.5';
const sectionHeaderClassName = 'mb-3 flex items-center gap-1.5 border-b border-border/70 pb-2 text-[11px] font-semibold uppercase tracking-wider text-foreground/85';

const EXPENSE_STATUS_LABELS = {
    paid: 'Paid only',
    unpaid: 'Unpaid only',
    claimed: 'Claimed only',
    unclaimed: 'Unclaimed only',
    excluded: 'Excluded only',
};

const INVOICE_STATUS_LABELS = {
    all: 'All invoice statuses',
    paid: 'Paid only',
    unpaid: 'Unpaid only',
    overdue: 'Overdue only',
    draft: 'Draft only',
    canceled: 'Canceled only',
};

function ReportFilters({
    activeTab = 'overview',
    businessId,
    clientId,
    categoryId,
    categories,
    clients,
    currencyDisplayMode,
    customEnd,
    customStart,
    expenseDateBasis,
    expenseStatus,
    incomeDateBasis,
    invoiceStatus,
    leadingControls = null,
    onBusinessIdChange,
    onClientIdChange,
    onCategoryIdChange,
    onCurrencyDisplayModeChange,
    onCustomEndChange,
    onCustomStartChange,
    onExpenseDateBasisChange,
    onExpenseStatusChange,
    onIncomeDateBasisChange,
    onInvoiceStatusChange,
    onPeriodChange,
    onProjectIdChange,
    onResetFilters,
    period,
    periodOptions,
    projectId,
    projects,
    businessInfos,
}) {
    const isMobileLayout = useIsMobileLayout();

    const activeFilterChips = [];

    if (businessId !== 'all') {
        const business = businessInfos.find((item) => item.id === businessId);
        activeFilterChips.push({
            key: 'business',
            label: `Business: ${business?.businessName || business?.name || business?.title || 'Selected'}`,
            onRemove: () => onBusinessIdChange('all'),
        });
    }

    if (clientId !== 'all') {
        const client = clients.find((item) => item.id === clientId);
        activeFilterChips.push({
            key: 'client',
            label: `Client: ${client?.title || 'Selected'}`,
            onRemove: () => onClientIdChange('all'),
        });
    }

    if (projectId !== 'all') {
        const project = projects.find((item) => item.id === projectId);
        activeFilterChips.push({
            key: 'project',
            label: `Project: ${project?.title || 'Selected'}`,
            onRemove: () => onProjectIdChange('all'),
        });
    }

    if (categoryId !== 'all') {
        const category = categories.find((item) => item.id === categoryId);
        activeFilterChips.push({
            key: 'category',
            label: `Category: ${category?.name || 'Selected'}`,
            onRemove: () => onCategoryIdChange('all'),
        });
    }

    if (expenseStatus !== 'all') {
        activeFilterChips.push({
            key: 'expenseStatus',
            label: `Expenses: ${EXPENSE_STATUS_LABELS[expenseStatus] || expenseStatus}`,
            onRemove: () => onExpenseStatusChange('all'),
        });
    }

    if (expenseDateBasis !== 'expense-date') {
        activeFilterChips.push({
            key: 'expenseDateBasis',
            label: 'Expenses by paid date',
            onRemove: () => onExpenseDateBasisChange('expense-date'),
        });
    }

    if (invoiceStatus !== 'non-draft') {
        activeFilterChips.push({
            key: 'invoiceStatus',
            label: `Invoices: ${INVOICE_STATUS_LABELS[invoiceStatus] || invoiceStatus}`,
            onRemove: () => onInvoiceStatusChange('non-draft'),
        });
    }

    if (incomeDateBasis !== 'invoice-date') {
        activeFilterChips.push({
            key: 'incomeDateBasis',
            label: 'Income by paid date',
            onRemove: () => onIncomeDateBasisChange('invoice-date'),
        });
    }

    if (currencyDisplayMode !== 'preferred') {
        activeFilterChips.push({
            key: 'currencyDisplayMode',
            label: 'Source currencies',
            onRemove: () => onCurrencyDisplayModeChange('preferred'),
        });
    }

    const activeFilterCount = activeFilterChips.length;

    const advancedFiltersContent = (
        <div className="flex flex-col">
            <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
                <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-foreground">Filters</span>
                    {activeFilterCount > 0 ? (
                        <span className="inline-flex items-center rounded-full bg-theme-accent/15 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-theme-accent">
                            {activeFilterCount} active
                        </span>
                    ) : null}
                </div>
                <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                    leadingIcon={FunnelXIcon}
                    onClick={onResetFilters}
                >
                    Reset filters
                </Button>
            </div>

            <div className={cn('space-y-3 p-4', isMobileLayout ? 'max-h-[70vh] overflow-y-auto' : '')}>
                {/* Section 1: Assignment / Scope — balanced 3-up row */}
                <section className={sectionCardClassName}>
                    <div className={sectionHeaderClassName}>
                        <BuildingOfficeIcon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                        <span>Assignment</span>
                    </div>
                    <div className={cn('grid gap-3', isMobileLayout ? 'grid-cols-1' : 'grid-cols-3')}>
                        <div className="space-y-1.5">
                            <div className="text-xs font-medium text-muted-foreground">Business</div>
                            <Select value={businessId} onValueChange={onBusinessIdChange}>
                                <SelectTrigger className={triggerClassName} leadingIcon={BuildingOfficeIcon} aria-label="Business filter">
                                    <SelectValue placeholder="Business profile" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All businesses</SelectItem>
                                    {businessInfos.map((businessInfo) => (
                                        <SelectItem key={businessInfo.id} value={businessInfo.id}>
                                            {businessInfo.businessName || businessInfo.name || businessInfo.title || 'Untitled business'}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-1.5">
                            <div className="text-xs font-medium text-muted-foreground">Client</div>
                            <Select value={clientId} onValueChange={onClientIdChange}>
                                <SelectTrigger className={triggerClassName} leadingIcon={UserGroupIcon} aria-label="Client filter">
                                    <SelectValue placeholder="Client" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All clients</SelectItem>
                                    {clients.map((client) => (
                                        <SelectItem key={client.id} value={client.id}>
                                            {client.title}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-1.5">
                            <div className="text-xs font-medium text-muted-foreground">Project</div>
                            <Select value={projectId} onValueChange={onProjectIdChange}>
                                <SelectTrigger className={triggerClassName} leadingIcon={ProjectIcon} aria-label="Project filter">
                                    <SelectValue placeholder="Project" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All projects</SelectItem>
                                    {projects.map((project) => (
                                        <SelectItem key={project.id} value={project.id}>
                                            {project.title}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                </section>

                {/* Sections 2 & 3: Balanced 3-field Invoices & Totals + 3-field Expenses */}
                <div className={cn('grid gap-3', isMobileLayout ? 'grid-cols-1' : 'grid-cols-2')}>
                    <section className={sectionCardClassName}>
                        <div className={sectionHeaderClassName}>
                            <DocumentTextIcon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                            <span>Invoices &amp; totals</span>
                        </div>
                        <div className="space-y-3">
                            <div className="space-y-1.5">
                                <div className="text-xs font-medium text-muted-foreground">Currency display</div>
                                <Select value={currencyDisplayMode} onValueChange={onCurrencyDisplayModeChange}>
                                    <SelectTrigger className={triggerClassName} leadingIcon={CurrencyDollarIcon} aria-label="Currency display filter">
                                        <SelectValue placeholder="Currency mode" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="preferred">Preferred currency</SelectItem>
                                        <SelectItem value="source">Source currencies</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1.5">
                                <div className="text-xs font-medium text-muted-foreground">Invoice status</div>
                                <Select value={invoiceStatus} onValueChange={onInvoiceStatusChange}>
                                    <SelectTrigger className={triggerClassName} leadingIcon={DocumentTextIcon} aria-label="Invoice status filter">
                                        <SelectValue placeholder="Invoice status" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="non-draft">Non-draft invoices</SelectItem>
                                        <SelectItem value="all">All invoice statuses</SelectItem>
                                        <SelectItem value="paid">Paid only</SelectItem>
                                        <SelectItem value="unpaid">Unpaid only</SelectItem>
                                        <SelectItem value="overdue">Overdue only</SelectItem>
                                        <SelectItem value="draft">Draft only</SelectItem>
                                        <SelectItem value="canceled">Canceled only</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1.5">
                                <div className="text-xs font-medium text-muted-foreground">Income date basis</div>
                                <Select value={incomeDateBasis} onValueChange={onIncomeDateBasisChange}>
                                    <SelectTrigger className={triggerClassName} leadingIcon={BanknotesIcon} aria-label="Income date filter">
                                        <SelectValue placeholder="Income date" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="invoice-date">Income by invoice date</SelectItem>
                                        <SelectItem value="paid-date">Income by paid date</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                    </section>

                    <section className={sectionCardClassName}>
                        <div className={sectionHeaderClassName}>
                            <HandCoinsIcon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                            <span>Expenses</span>
                        </div>
                        <div className="space-y-3">
                            <div className="space-y-1.5">
                                <div className="text-xs font-medium text-muted-foreground">Expense status</div>
                                <Select value={expenseStatus} onValueChange={onExpenseStatusChange}>
                                    <SelectTrigger className={triggerClassName} leadingIcon={HandCoinsIcon} aria-label="Expense status filter">
                                        <SelectValue placeholder="Expense status" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">All expenses</SelectItem>
                                        <SelectItem value="paid">Paid only</SelectItem>
                                        <SelectItem value="unpaid">Unpaid only</SelectItem>
                                        <SelectItem value="claimed">Claimed only</SelectItem>
                                        <SelectItem value="unclaimed">Unclaimed only</SelectItem>
                                        <SelectItem value="excluded">Excluded only</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1.5">
                                <div className="text-xs font-medium text-muted-foreground">Expense date basis</div>
                                <Select value={expenseDateBasis} onValueChange={onExpenseDateBasisChange}>
                                    <SelectTrigger className={triggerClassName} leadingIcon={HandCoinsIcon} aria-label="Expense date filter">
                                        <SelectValue placeholder="Expense date" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="expense-date">Expenses by expense date</SelectItem>
                                        <SelectItem value="paid-date">Expenses by paid date</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1.5">
                                <div className="text-xs font-medium text-muted-foreground">Category</div>
                                <Select value={categoryId} onValueChange={onCategoryIdChange}>
                                    <SelectTrigger className={triggerClassName} leadingIcon={ListFilterIcon} aria-label="Category filter">
                                        <SelectValue placeholder="Category" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">All categories</SelectItem>
                                        {categories.map((category) => (
                                            <SelectItem key={category.id} value={category.id}>
                                                <CategoryLabel category={category} />
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                    </section>
                </div>
            </div>
        </div>
    );

    const showInlineClientPicker = activeTab === 'statement';
    const showInlineProjectPicker = activeTab === 'work-summary';

    return (
        <div className="space-y-2.5">
            <div className={cn(
                'flex flex-wrap items-center gap-2.5',
                isMobileLayout ? 'flex-col items-stretch' : 'justify-between'
            )}>
                {leadingControls ? (
                    <div className={cn('flex flex-wrap items-center gap-2', isMobileLayout ? 'w-full' : '')}>
                        {leadingControls}
                    </div>
                ) : <div className="hidden sm:block" />}

                <div className={cn(
                    'flex flex-wrap items-center gap-2',
                    isMobileLayout ? 'w-full flex-col items-stretch' : 'justify-end'
                )}>
                    {showInlineClientPicker ? (
                        <Select value={clientId} onValueChange={onClientIdChange}>
                            <SelectTrigger
                                className={cn('bg-background', isMobileLayout ? 'w-full' : 'w-[14rem]')}
                                leadingIcon={UserGroupIcon}
                                aria-label="Statement client selector"
                            >
                                <SelectValue placeholder="Choose a client" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">All clients</SelectItem>
                                {clients.map((client) => (
                                    <SelectItem key={client.id} value={client.id}>
                                        {client.title}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    ) : null}

                    {showInlineProjectPicker ? (
                        <Select value={projectId} onValueChange={onProjectIdChange}>
                            <SelectTrigger
                                className={cn('bg-background', isMobileLayout ? 'w-full' : 'w-[15rem]')}
                                leadingIcon={ProjectIcon}
                                aria-label="Work summary project selector"
                            >
                                <SelectValue placeholder="Choose a project" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">All projects</SelectItem>
                                {projects.map((project) => (
                                    <SelectItem key={project.id} value={project.id}>
                                        {project.title}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    ) : null}

                    <PeriodRangePicker
                        value={period}
                        onValueChange={onPeriodChange}
                        options={periodOptions}
                        customStart={customStart}
                        customEnd={customEnd}
                        onCustomStartChange={onCustomStartChange}
                        onCustomEndChange={onCustomEndChange}
                        contentAlign={isMobileLayout ? 'start' : 'end'}
                        triggerClassName={cn(
                            'bg-background justify-between',
                            isMobileLayout ? 'w-full' : 'min-w-[11rem]'
                        )}
                        className={isMobileLayout ? 'w-full' : 'w-auto'}
                        ariaLabel="Report period"
                    />

                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button
                                variant="outline"
                                className={cn(isMobileLayout ? 'w-full justify-center' : 'w-auto')}
                                leadingIcon={FilterIcon}
                            >
                                <span>More filters</span>
                                {activeFilterCount > 0 ? (
                                    <span
                                        aria-label={`${activeFilterCount} active`}
                                        className="ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-theme-accent/15 px-1.5 text-xs font-semibold tabular-nums text-theme-accent"
                                    >
                                        {activeFilterCount}
                                    </span>
                                ) : null}
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                            align={isMobileLayout ? 'start' : 'end'}
                            className={cn(
                                'p-0 shadow-xl ring-1 ring-black/5 dark:ring-white/10',
                                isMobileLayout
                                    ? 'w-[min(92vw,28rem)] max-w-[calc(100vw-1rem)]'
                                    : 'w-[42rem] max-w-[calc(100vw-3rem)]'
                            )}
                        >
                            {advancedFiltersContent}
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            </div>

            {activeFilterCount > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5" aria-label="Active filters" data-testid="active-report-filters">
                    {activeFilterChips.map((chip) => (
                        <span
                            key={chip.key}
                            className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 py-0.5 pl-2.5 pr-1 text-xs font-medium text-foreground"
                        >
                            <span>{chip.label}</span>
                            <button
                                type="button"
                                aria-label={`Remove ${chip.label} filter`}
                                onClick={chip.onRemove}
                                className="inline-flex h-4 w-4 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
                            >
                                <XMarkIcon className="h-3 w-3" />
                            </button>
                        </span>
                    ))}
                    <button
                        type="button"
                        onClick={onResetFilters}
                        className="px-1.5 py-0.5 text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
                    >
                        Reset all
                    </button>
                </div>
            ) : null}
        </div>
    );
}

ReportFilters.propTypes = {
    activeTab: PropTypes.string,
    businessId: PropTypes.string.isRequired,
    businessInfos: PropTypes.arrayOf(PropTypes.shape({
        id: PropTypes.string.isRequired,
        businessName: PropTypes.string,
        name: PropTypes.string,
        title: PropTypes.string,
    })).isRequired,
    clientId: PropTypes.string.isRequired,
    categories: PropTypes.arrayOf(PropTypes.shape({
        id: PropTypes.string.isRequired,
        name: PropTypes.string.isRequired,
    })).isRequired,
    categoryId: PropTypes.string.isRequired,
    clients: PropTypes.arrayOf(PropTypes.shape({
        id: PropTypes.string.isRequired,
        title: PropTypes.string.isRequired,
    })).isRequired,
    currencyDisplayMode: PropTypes.string.isRequired,
    customEnd: PropTypes.string.isRequired,
    customStart: PropTypes.string.isRequired,
    expenseDateBasis: PropTypes.string.isRequired,
    expenseStatus: PropTypes.string.isRequired,
    incomeDateBasis: PropTypes.string.isRequired,
    invoiceStatus: PropTypes.string.isRequired,
    leadingControls: PropTypes.node,
    onBusinessIdChange: PropTypes.func.isRequired,
    onClientIdChange: PropTypes.func.isRequired,
    onCategoryIdChange: PropTypes.func.isRequired,
    onCurrencyDisplayModeChange: PropTypes.func.isRequired,
    onCustomEndChange: PropTypes.func.isRequired,
    onCustomStartChange: PropTypes.func.isRequired,
    onExpenseDateBasisChange: PropTypes.func.isRequired,
    onExpenseStatusChange: PropTypes.func.isRequired,
    onIncomeDateBasisChange: PropTypes.func.isRequired,
    onInvoiceStatusChange: PropTypes.func.isRequired,
    onPeriodChange: PropTypes.func.isRequired,
    onProjectIdChange: PropTypes.func.isRequired,
    onResetFilters: PropTypes.func.isRequired,
    period: PropTypes.string.isRequired,
    periodOptions: PropTypes.arrayOf(PropTypes.shape({
        label: PropTypes.string.isRequired,
        value: PropTypes.string.isRequired,
    })).isRequired,
    projectId: PropTypes.string.isRequired,
    projects: PropTypes.arrayOf(PropTypes.shape({
        id: PropTypes.string.isRequired,
        title: PropTypes.string.isRequired,
    })).isRequired,
};

export default ReportFilters;
