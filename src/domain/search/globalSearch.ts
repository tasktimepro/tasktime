import { DEFAULT_CURRENCY, formatCurrency } from '@/utils/currencyUtils';
import { toDisplayDate } from '@/utils/dateUtils';
import { getInvoiceProjectTitle, getInvoiceStatus, getInvoiceTotal } from '@/utils/invoiceUtils';

export type GlobalSearchItemKind = 'project' | 'client' | 'task' | 'invoice' | 'expense' | 'page' | 'action';

export type GlobalSearchGroupId =
    | 'timers'
    | 'projects'
    | 'clients'
    | 'tasks'
    | 'invoices'
    | 'expenses'
    | 'pages'
    | 'actions';

export type GlobalSearchActionId =
    | 'create-task'
    | 'create-project'
    | 'create-client'
    | 'create-expense'
    | 'toggle-dark-mode'
    | 'toggle-totals';

export type GlobalSearchInvoiceTab = 'draft' | 'overdue' | 'outstanding' | 'paid' | 'canceled';

export interface GlobalSearchRoute {
    view: 'dashboard' | 'planner' | 'clients' | 'projects' | 'invoices' | 'expenses' | 'reports' | 'account';
    section?: string | null;
    tab?: string | null;
}

export interface GlobalSearchBadge {
    label: string;
    tone?: 'neutral' | 'success' | 'warning' | 'info' | 'danger';
}

export interface GlobalSearchItem {
    id: string;
    kind: GlobalSearchItemKind;
    title: string;
    subtitle?: string;
    entityId?: string;
    entity?: Record<string, any>;
    clientEntity?: Record<string, any> | null;
    iconKey?: string;
    statusBadge?: string | null;
    badge?: GlobalSearchBadge | null;
    invoiceTab?: GlobalSearchInvoiceTab;
    route?: GlobalSearchRoute;
    actionId?: GlobalSearchActionId;
    score?: number;
}

export interface GlobalSearchGroup {
    id: GlobalSearchGroupId;
    label: string;
    items: GlobalSearchItem[];
    totalCount: number;
}

export interface GlobalSearchResult {
    query: string;
    groups: GlobalSearchGroup[];
    flatItems: GlobalSearchItem[];
    totalMatches: number;
}

export interface GlobalSearchCorpus {
    projects?: any[];
    clients?: any[];
    tasks?: any[];
    invoices?: any[];
    expenses?: any[];
    categories?: any[];
    timers?: any[];
    darkMode?: boolean;
    totalsHidden?: boolean;
    preferredCurrency?: string;
}

export interface GlobalSearchOptions {
    maxPerGroup?: number;
    maxQuickProjects?: number;
}

export interface HighlightSegment {
    text: string;
    matched: boolean;
}

const DEFAULT_MAX_PER_GROUP = 5;
const DEFAULT_MAX_QUICK_PROJECTS = 5;

const GROUP_LABELS: Record<GlobalSearchGroupId, string> = {
    timers: 'Active timers',
    projects: 'Projects',
    clients: 'Clients',
    tasks: 'Tasks',
    invoices: 'Invoices',
    expenses: 'Expenses',
    pages: 'Pages & reports',
    actions: 'Actions',
};

const PAGE_SHORTCUTS: Array<{
    id: string;
    title: string;
    subtitle: string;
    iconKey: string;
    route: GlobalSearchRoute;
    keywords: string[];
    featured?: boolean;
}> = [
    {
        id: 'page:dashboard',
        title: 'Dashboard',
        subtitle: 'Daily overview and active work',
        iconKey: 'dashboard',
        route: { view: 'dashboard' },
        keywords: ['home', 'overview', 'today', 'summary'],
        featured: true,
    },
    {
        id: 'page:planner',
        title: 'Plan & Track',
        subtitle: 'Weekly schedule and daily goals',
        iconKey: 'planner',
        route: { view: 'planner' },
        keywords: ['planner', 'week', 'schedule', 'calendar', 'goals'],
        featured: true,
    },
    {
        id: 'page:clients',
        title: 'Clients',
        subtitle: 'Manage client profiles and billing defaults',
        iconKey: 'clients',
        route: { view: 'clients' },
        keywords: ['customers', 'accounts', 'contacts'],
        featured: true,
    },
    {
        id: 'page:projects',
        title: 'Projects',
        subtitle: 'Browse all projects and tasks',
        iconKey: 'projects',
        route: { view: 'projects' },
        keywords: ['work', 'boards', 'retainers'],
        featured: true,
    },
    {
        id: 'page:invoices',
        title: 'Invoices',
        subtitle: 'Issued invoices, drafts, and payments',
        iconKey: 'invoices',
        route: { view: 'invoices', section: 'invoices' },
        keywords: ['billing', 'receivables', 'payments'],
        featured: true,
    },
    {
        id: 'page:expenses',
        title: 'Expenses',
        subtitle: 'Track expenses, categories, and claims',
        iconKey: 'expenses',
        route: { view: 'expenses' },
        keywords: ['costs', 'receipts', 'spending', 'vendors'],
        featured: true,
    },
    {
        id: 'page:reports',
        title: 'Reports',
        subtitle: 'Cashflow, profit, hours, and tax summaries',
        iconKey: 'reports',
        route: { view: 'reports', section: 'overview' },
        keywords: ['analytics', 'charts', 'insights', 'finance'],
        featured: true,
    },
    {
        id: 'page:account',
        title: 'Account & Settings',
        subtitle: 'Preferences, sync, backups, and billing',
        iconKey: 'account',
        route: { view: 'account', section: 'preferences' },
        keywords: ['settings', 'sync', 'backup', 'export', 'import', 'preferences', 'pro'],
    },
    {
        id: 'page:invoice-templates',
        title: 'Invoice Templates',
        subtitle: 'Invoices · Layouts and numbering rules',
        iconKey: 'invoices',
        route: { view: 'invoices', section: 'templates' },
        keywords: ['templates', 'numbering', 'pdf'],
    },
    {
        id: 'page:payment-methods',
        title: 'Payment Methods',
        subtitle: 'Invoices · Bank accounts and payment instructions',
        iconKey: 'invoices',
        route: { view: 'invoices', section: 'payment-methods' },
        keywords: ['iban', 'bank', 'wire', 'paypal', 'stripe'],
    },
    {
        id: 'page:business-info',
        title: 'Your Business',
        subtitle: 'Invoices · Business profiles and tax IDs',
        iconKey: 'invoices',
        route: { view: 'invoices', section: 'business-info' },
        keywords: ['company', 'vat', 'tax id', 'business profile', 'logo'],
    },
    {
        id: 'page:reports-monthly',
        title: 'Monthly Breakdown',
        subtitle: 'Reports · Month-by-month revenue, expenses, and profit',
        iconKey: 'reports',
        route: { view: 'reports', section: 'monthly' },
        keywords: ['monthly', 'revenue', 'profit', 'trend'],
    },
    {
        id: 'page:reports-outstanding',
        title: 'Outstanding & Aging',
        subtitle: 'Reports · Unpaid and overdue receivables',
        iconKey: 'reports',
        route: { view: 'reports', section: 'outstanding' },
        keywords: ['overdue', 'unpaid', 'aging', 'receivables'],
    },
    {
        id: 'page:reports-time',
        title: 'Hours Worked',
        subtitle: 'Reports · Billable and non-billable time breakdown',
        iconKey: 'reports',
        route: { view: 'reports', section: 'hours-worked' },
        keywords: ['time', 'hours', 'utilization', 'timesheet'],
    },
    {
        id: 'page:reports-to-invoice',
        title: 'Unbilled Work (To Invoice)',
        subtitle: 'Reports · Ready-to-bill hours and expenses',
        iconKey: 'reports',
        route: { view: 'reports', section: 'to-invoice' },
        keywords: ['unbilled', 'to invoice', 'ready to bill'],
    },
    {
        id: 'page:reports-tax',
        title: 'Tax & VAT Summary',
        subtitle: 'Reports · Output VAT, input VAT, and tax periods',
        iconKey: 'reports',
        route: { view: 'reports', section: 'tax' },
        keywords: ['tax', 'vat', 'deductible', 'accountant'],
    },
    {
        id: 'page:reports-statement',
        title: 'Client Statement',
        subtitle: 'Reports · Client billing ledger and balance',
        iconKey: 'reports',
        route: { view: 'reports', section: 'statement' },
        keywords: ['statement', 'client report', 'ledger'],
    },
    {
        id: 'page:reports-work-summary',
        title: 'Work Summary',
        subtitle: 'Reports · Project task and hours breakdown',
        iconKey: 'reports',
        route: { view: 'reports', section: 'work-summary' },
        keywords: ['work summary', 'project report', 'deliverables'],
    },
];

/**
 * Normalize text for case-insensitive, accent-folded search matching.
 */
export function normalizeSearchText(value: unknown): string {
    if (value === null || value === undefined) {
        return '';
    }

    return String(value)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

/**
 * Split a search query into normalized whitespace-delimited tokens.
 */
export function tokenizeSearchQuery(query: string): string[] {
    const normalized = normalizeSearchText(query);
    if (!normalized) {
        return [];
    }

    return normalized.split(/\s+/).filter(Boolean);
}

/**
 * Score how well a candidate matches all query tokens.
 * Returns null when any token fails to match.
 */
function scoreCandidate(
    tokens: string[],
    primaryText: string,
    secondaryFields: Array<string | null | undefined>,
    boost = 0
): number | null {
    const normalizedPrimary = normalizeSearchText(primaryText);
    const normalizedSecondary = secondaryFields
        .map((field) => normalizeSearchText(field))
        .filter(Boolean)
        .join(' ');
    const combined = `${normalizedPrimary} ${normalizedSecondary}`.trim();

    if (!combined) {
        return null;
    }

    let score = boost;

    for (const token of tokens) {
        if (!combined.includes(token)) {
            return null;
        }

        if (normalizedPrimary === token) {
            score += 120;
        } else if (normalizedPrimary.startsWith(token)) {
            score += 80;
        } else if (
            normalizedPrimary.includes(` ${token}`)
            || normalizedPrimary.includes(`-${token}`)
            || normalizedPrimary.includes(`/${token}`)
        ) {
            score += 55;
        } else if (normalizedPrimary.includes(token)) {
            score += 35;
        } else {
            score += 20;
        }
    }

    // Bonus for full-phrase match in primary text
    const fullQuery = tokens.join(' ');
    if (tokens.length > 1 && normalizedPrimary.includes(fullQuery)) {
        score += 30;
    }

    return score;
}

/**
 * Map an invoice record to its bucket tab on the Invoices page.
 */
export function getInvoiceListTabForSearch(invoice: any): GlobalSearchInvoiceTab {
    const status = getInvoiceStatus(invoice);

    if (status === 'draft') return 'draft';
    if (status === 'paid') return 'paid';
    if (status === 'canceled') return 'canceled';
    if (status === 'overdue') return 'overdue';

    return 'outstanding';
}

function getRecencyTimestamp(entity: any): number {
    const candidates = [entity?.updatedAt, entity?.lastActive, entity?.createdAt];
    for (const value of candidates) {
        if (typeof value === 'number' && Number.isFinite(value)) {
            return value;
        }
        if (typeof value === 'string' && value.trim()) {
            const parsed = Date.parse(value);
            if (Number.isFinite(parsed)) {
                return parsed;
            }
        }
    }
    return 0;
}

function buildQuickActions(darkMode: boolean, totalsHidden: boolean): Array<GlobalSearchItem & { keywords: string[] }> {
    return [
        {
            id: 'action:create-task',
            kind: 'action',
            actionId: 'create-task',
            title: 'New task',
            subtitle: 'Create a task or quick to-do',
            iconKey: 'plus',
            keywords: ['add task', 'create task', 'todo', 'new'],
        },
        {
            id: 'action:create-expense',
            kind: 'action',
            actionId: 'create-expense',
            title: 'New expense',
            subtitle: 'Record a business or billable expense',
            iconKey: 'expenses',
            keywords: ['add expense', 'log expense', 'receipt', 'cost'],
        },
        {
            id: 'action:create-project',
            kind: 'action',
            actionId: 'create-project',
            title: 'New project',
            subtitle: 'Start a new client or internal project',
            iconKey: 'projects',
            keywords: ['add project', 'create project'],
        },
        {
            id: 'action:create-client',
            kind: 'action',
            actionId: 'create-client',
            title: 'New client',
            subtitle: 'Add a client profile',
            iconKey: 'clients',
            keywords: ['add client', 'create client', 'customer'],
        },
        {
            id: 'action:toggle-dark-mode',
            kind: 'action',
            actionId: 'toggle-dark-mode',
            title: darkMode ? 'Switch to light mode' : 'Switch to dark mode',
            subtitle: 'Appearance · Toggle interface theme',
            iconKey: darkMode ? 'sun' : 'moon',
            keywords: ['theme', 'dark mode', 'light mode', 'appearance'],
        },
        {
            id: 'action:toggle-totals',
            kind: 'action',
            actionId: 'toggle-totals',
            title: totalsHidden ? 'Show totals' : 'Hide totals',
            subtitle: 'Privacy · Toggle visible financial amounts',
            iconKey: totalsHidden ? 'eye' : 'eye-off',
            keywords: ['privacy', 'blur', 'amounts', 'totals', 'money'],
        },
    ];
}

function formatSubtitleParts(parts: Array<string | null | undefined>): string | undefined {
    const cleaned = parts.map((part) => (part ? String(part).trim() : '')).filter(Boolean);
    return cleaned.length > 0 ? cleaned.join(' · ') : undefined;
}

/**
 * Build grouped global search results across local workspace entities, pages, and actions.
 */
export function buildGlobalSearchResults(
    corpus: GlobalSearchCorpus,
    query: string,
    options: GlobalSearchOptions = {}
): GlobalSearchResult {
    const {
        projects = [],
        clients = [],
        tasks = [],
        invoices = [],
        expenses = [],
        categories = [],
        timers = [],
        darkMode = false,
        totalsHidden = false,
        preferredCurrency = DEFAULT_CURRENCY,
    } = corpus;

    const maxPerGroup = options.maxPerGroup ?? DEFAULT_MAX_PER_GROUP;
    const maxQuickProjects = options.maxQuickProjects ?? DEFAULT_MAX_QUICK_PROJECTS;

    const clientsById = new Map<string, any>();
    clients.forEach((client) => {
        if (client?.id) clientsById.set(client.id, client);
    });

    const projectsById = new Map<string, any>();
    projects.forEach((project) => {
        if (project?.id) projectsById.set(project.id, project);
    });

    const tasksById = new Map<string, any>();
    tasks.forEach((task) => {
        if (task?.id) tasksById.set(task.id, task);
    });

    const categoriesById = new Map<string, any>();
    categories.forEach((category) => {
        if (category?.id) categoriesById.set(category.id, category);
    });

    const activeTimerByProjectId = new Map<string, any>();
    const activeTimerByTaskId = new Map<string, any>();
    timers.forEach((timer) => {
        if (timer?.projectId) activeTimerByProjectId.set(timer.projectId, timer);
        if (timer?.taskId) activeTimerByTaskId.set(timer.taskId, timer);
    });

    const actions = buildQuickActions(darkMode, totalsHidden);
    const tokens = tokenizeSearchQuery(query);

    // Empty query: show active timers, quick-jump active projects, actions, and main pages
    if (tokens.length === 0) {
        const groups: GlobalSearchGroup[] = [];

        const timerItems: GlobalSearchItem[] = timers
            .map((timer) => {
                const task = timer?.taskId ? tasksById.get(timer.taskId) : null;
                const project = timer?.projectId ? projectsById.get(timer.projectId) : null;
                if (!task) {
                    return null;
                }

                const isPaused = Boolean(timer.isPaused || timer.paused);
                return {
                    id: `timer:${task.id}`,
                    kind: 'task' as const,
                    title: task.title || 'Untitled task',
                    subtitle: formatSubtitleParts([project?.title || 'Standalone task', timer.note]),
                    entityId: task.id,
                    entity: task,
                    iconKey: 'timer',
                    badge: {
                        label: isPaused ? 'Paused' : 'Running',
                        tone: isPaused ? 'warning' : 'success',
                    },
                };
            })
            .filter(Boolean) as GlobalSearchItem[];

        if (timerItems.length > 0) {
            groups.push({
                id: 'timers',
                label: GROUP_LABELS.timers,
                items: timerItems,
                totalCount: timerItems.length,
            });
        }

        const quickProjects = projects
            .filter((project) => project && !project.archived)
            .sort((left, right) => {
                const leftTimer = activeTimerByProjectId.has(left.id) ? 1 : 0;
                const rightTimer = activeTimerByProjectId.has(right.id) ? 1 : 0;
                if (leftTimer !== rightTimer) {
                    return rightTimer - leftTimer;
                }

                const recencyDelta = getRecencyTimestamp(right) - getRecencyTimestamp(left);
                if (recencyDelta !== 0) {
                    return recencyDelta;
                }

                return String(left.title || '').localeCompare(String(right.title || ''));
            });

        if (quickProjects.length > 0) {
            const visibleProjects: GlobalSearchItem[] = quickProjects
                .slice(0, maxQuickProjects)
                .map((project) => {
                    const client = project.preferredClientId ? clientsById.get(project.preferredClientId) : null;
                    const projectTimer = activeTimerByProjectId.get(project.id);
                    const isPaused = Boolean(projectTimer?.isPaused || projectTimer?.paused);

                    return {
                        id: `project:${project.id}`,
                        kind: 'project',
                        title: project.title || 'Untitled project',
                        subtitle: client?.title || 'No client assigned',
                        entityId: project.id,
                        entity: project,
                        clientEntity: client,
                        badge: projectTimer
                            ? {
                                label: isPaused ? 'Paused' : 'Running',
                                tone: isPaused ? 'warning' : 'success',
                            }
                            : null,
                    };
                });

            groups.push({
                id: 'projects',
                label: 'Quick jump · Projects',
                items: visibleProjects,
                totalCount: quickProjects.length,
            });
        }

        groups.push({
            id: 'actions',
            label: GROUP_LABELS.actions,
            items: actions.map((action) => ({
                id: action.id,
                kind: action.kind,
                actionId: action.actionId,
                title: action.title,
                subtitle: action.subtitle,
                iconKey: action.iconKey,
            })),
            totalCount: actions.length,
        });

        const featuredPages: GlobalSearchItem[] = PAGE_SHORTCUTS
            .filter((page) => page.featured)
            .map((page) => ({
                id: page.id,
                kind: 'page',
                title: page.title,
                subtitle: page.subtitle,
                iconKey: page.iconKey,
                route: page.route,
            }));

        groups.push({
            id: 'pages',
            label: 'Pages',
            items: featuredPages,
            totalCount: featuredPages.length,
        });

        const flatItems = groups.flatMap((group) => group.items);
        return {
            query: '',
            groups,
            flatItems,
            totalMatches: flatItems.length,
        };
    }

    // Active query search across every category
    const sortByScoreThenTitle = (left: GlobalSearchItem, right: GlobalSearchItem) => {
        const scoreDiff = (right.score || 0) - (left.score || 0);
        if (scoreDiff !== 0) {
            return scoreDiff;
        }

        return left.title.localeCompare(right.title);
    };

    const projectMatches: GlobalSearchItem[] = [];
    projects.forEach((project) => {
        if (!project?.id) return;
        const client = project.preferredClientId ? clientsById.get(project.preferredClientId) : null;
        const projectTimer = activeTimerByProjectId.get(project.id);
        const boost = (project.archived ? -25 : 15) + (projectTimer ? 12 : 0);
        const isQuoteProject = project.statusMode === 'quote';
        const score = scoreCandidate(
            tokens,
            project.title || '',
            [
                client?.title || client?.name,
                project.description,
                isQuoteProject ? 'quote' : '',
                project.archived ? 'archived' : '',
            ],
            boost
        );

        if (score === null) return;

        const isPaused = Boolean(projectTimer?.isPaused || projectTimer?.paused);
        projectMatches.push({
            id: `project:${project.id}`,
            kind: 'project',
            title: project.title || 'Untitled project',
            subtitle: client?.title || client?.name || 'No client assigned',
            entityId: project.id,
            entity: project,
            clientEntity: client,
            badge: projectTimer
                ? { label: isPaused ? 'Paused' : 'Running', tone: isPaused ? 'warning' : 'success' }
                : project.archived
                    ? { label: 'Archived', tone: 'neutral' }
                    : isQuoteProject
                        ? { label: 'Quote', tone: 'warning' }
                        : null,
            score,
        });
    });
    projectMatches.sort(sortByScoreThenTitle);

    const projectCountByClientId = new Map<string, number>();
    projects.forEach((project) => {
        if (project?.preferredClientId && !project.archived) {
            projectCountByClientId.set(
                project.preferredClientId,
                (projectCountByClientId.get(project.preferredClientId) || 0) + 1
            );
        }
    });

    const clientMatches: GlobalSearchItem[] = [];
    clients.forEach((client) => {
        if (!client?.id) return;
        const displayName = client.title || client.name || 'Untitled client';
        const boost = client.archived ? -25 : 15;
        const score = scoreCandidate(
            tokens,
            displayName,
            [
                client.clientName,
                client.contactPerson,
                client.email,
                client.vat,
                client.taxNumber,
                client.country,
                client.city,
                client.defaultCurrency,
                client.notes,
                client.archived ? 'archived' : '',
            ],
            boost
        );

        if (score === null) return;

        const activeCount = projectCountByClientId.get(client.id) || 0;
        const projectLabel = activeCount === 1 ? '1 active project' : `${activeCount} active projects`;
        clientMatches.push({
            id: `client:${client.id}`,
            kind: 'client',
            title: displayName,
            subtitle: formatSubtitleParts([projectLabel, client.contactPerson, client.email]),
            entityId: client.id,
            entity: client,
            badge: client.archived ? { label: 'Archived', tone: 'neutral' } : null,
            score,
        });
    });
    clientMatches.sort(sortByScoreThenTitle);

    const taskMatches: GlobalSearchItem[] = [];
    tasks.forEach((task) => {
        if (!task?.id) return;
        const project = task.projectId ? projectsById.get(task.projectId) : null;
        const parentTask = task.parentTaskId ? tasksById.get(task.parentTaskId) : null;
        const taskTimer = activeTimerByTaskId.get(task.id);
        const boost = (task.completed ? -20 : 12) + (taskTimer ? 15 : 0);
        const score = scoreCandidate(
            tokens,
            task.title || '',
            [project?.title, parentTask?.title, task.note, task.description],
            boost
        );

        if (score === null) return;

        const isPaused = Boolean(taskTimer?.isPaused || taskTimer?.paused);
        taskMatches.push({
            id: `task:${task.id}`,
            kind: 'task',
            title: task.title || 'Untitled task',
            subtitle: formatSubtitleParts([
                project?.title || 'Standalone task',
                parentTask?.title ? `Subtask of ${parentTask.title}` : null,
            ]),
            entityId: task.id,
            entity: task,
            badge: taskTimer
                ? { label: isPaused ? 'Paused' : 'Running', tone: isPaused ? 'warning' : 'success' }
                : task.completed
                    ? { label: 'Completed', tone: 'neutral' }
                    : null,
            score,
        });
    });
    taskMatches.sort(sortByScoreThenTitle);

    const invoiceMatches: GlobalSearchItem[] = [];
    invoices.forEach((invoice) => {
        if (!invoice?.id) return;
        const client = invoice.clientId ? clientsById.get(invoice.clientId) : null;
        const clientName = client?.title || client?.name || invoice.clientName || '';
        const projectTitle = getInvoiceProjectTitle(invoice, projectsById);
        const status = getInvoiceStatus(invoice);
        const invoiceNumber = invoice.invoiceNumber || 'Untitled invoice';
        const invoiceDate = invoice.date || invoice.issueDate || null;
        const score = scoreCandidate(
            tokens,
            invoiceNumber,
            [clientName, projectTitle, status, invoice.currency, invoiceDate, invoice.notes],
            8
        );

        if (score === null) return;

        const totalAmount = getInvoiceTotal(invoice);
        const amountLabel = totalsHidden
            ? null
            : formatCurrency(totalAmount, invoice.currency || preferredCurrency);

        invoiceMatches.push({
            id: `invoice:${invoice.id}`,
            kind: 'invoice',
            title: invoiceNumber,
            subtitle: formatSubtitleParts([
                clientName || projectTitle || null,
                invoiceDate ? toDisplayDate(invoiceDate) : null,
                amountLabel,
            ]),
            entityId: invoice.id,
            entity: invoice,
            statusBadge: status,
            invoiceTab: getInvoiceListTabForSearch(invoice),
            score,
        });
    });
    invoiceMatches.sort(sortByScoreThenTitle);

    const expenseMatches: GlobalSearchItem[] = [];
    expenses.forEach((expense) => {
        if (!expense?.id) return;
        const category = expense.categoryId ? categoriesById.get(expense.categoryId) : null;
        const project = expense.projectId ? projectsById.get(expense.projectId) : null;
        const client = expense.clientId ? clientsById.get(expense.clientId) : null;
        const supplier = expense.supplierName || expense.vendor || null;
        const expenseDate = expense.date || expense.expenseDate || null;
        const expenseStatus = expense.paymentStatus || expense.status || null;
        const claimStatus = expense.taxClaimStatus || expense.claimStatus || null;
        const expenseTitle = expense.title || supplier || 'Untitled expense';
        const score = scoreCandidate(
            tokens,
            expenseTitle,
            [
                supplier,
                expense.receiptNumber,
                category?.name,
                project?.title,
                client?.title || client?.name,
                expense.note,
                expense.notes,
                expenseStatus,
                claimStatus,
                expenseDate,
            ],
            6
        );

        if (score === null) return;

        const numericAmount = typeof expense.amount === 'number' && Number.isFinite(expense.amount)
            ? expense.amount
            : 0;
        const amountLabel = totalsHidden
            ? null
            : formatCurrency(numericAmount, expense.currency || preferredCurrency);

        expenseMatches.push({
            id: `expense:${expense.id}`,
            kind: 'expense',
            title: expenseTitle,
            subtitle: formatSubtitleParts([
                supplier && supplier !== expenseTitle ? supplier : null,
                category?.name || null,
                expenseDate ? toDisplayDate(expenseDate) : null,
                amountLabel,
            ]),
            entityId: expense.id,
            entity: expense,
            statusBadge: expenseStatus,
            score,
        });
    });
    expenseMatches.sort(sortByScoreThenTitle);

    const pageMatches: GlobalSearchItem[] = [];
    PAGE_SHORTCUTS.forEach((page) => {
        const score = scoreCandidate(tokens, page.title, [page.subtitle, ...page.keywords], 4);
        if (score === null) return;

        pageMatches.push({
            id: page.id,
            kind: 'page',
            title: page.title,
            subtitle: page.subtitle,
            iconKey: page.iconKey,
            route: page.route,
            score,
        });
    });
    pageMatches.sort(sortByScoreThenTitle);

    const actionMatches: GlobalSearchItem[] = [];
    actions.forEach(({ keywords, ...action }) => {
        const score = scoreCandidate(tokens, action.title, [action.subtitle, ...keywords], 2);
        if (score === null) return;

        actionMatches.push({
            ...action,
            score,
        });
    });
    actionMatches.sort(sortByScoreThenTitle);

    const rawGroups: Array<{ id: GlobalSearchGroupId; items: GlobalSearchItem[]; priority: number }> = [
        { id: 'projects', items: projectMatches, priority: 0 },
        { id: 'clients', items: clientMatches, priority: 1 },
        { id: 'tasks', items: taskMatches, priority: 2 },
        { id: 'invoices', items: invoiceMatches, priority: 3 },
        { id: 'expenses', items: expenseMatches, priority: 4 },
        { id: 'pages', items: pageMatches, priority: 5 },
        { id: 'actions', items: actionMatches, priority: 6 },
    ];

    const matchedGroups = rawGroups
        .filter(({ items }) => items.length > 0)
        .sort((left, right) => {
            const leftTopScore = left.items[0]?.score ?? 0;
            const rightTopScore = right.items[0]?.score ?? 0;
            if (leftTopScore !== rightTopScore) {
                return rightTopScore - leftTopScore;
            }

            return left.priority - right.priority;
        });

    const groups: GlobalSearchGroup[] = [];
    let totalMatches = 0;

    matchedGroups.forEach(({ id, items }) => {
        totalMatches += items.length;
        groups.push({
            id,
            label: GROUP_LABELS[id],
            items: items.slice(0, maxPerGroup),
            totalCount: items.length,
        });
    });

    const flatItems = groups.flatMap((group) => group.items);

    return {
        query: query.trim(),
        groups,
        flatItems,
        totalMatches,
    };
}

/**
 * Split display text into highlighted/plain segments matching any accent-folded query token.
 */
export function splitSearchHighlightSegments(text: string, query: string): HighlightSegment[] {
    if (!text) {
        return [];
    }

    const tokens = tokenizeSearchQuery(query);
    if (tokens.length === 0) {
        return [{ text, matched: false }];
    }

    // Build parallel normalized string and source-character index map so accents map back cleanly
    const normalizedChars: string[] = [];
    const sourceIndexMap: number[] = [];

    for (let index = 0; index < text.length; index += 1) {
        const folded = text[index]
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase();

        for (let charOffset = 0; charOffset < folded.length; charOffset += 1) {
            normalizedChars.push(folded[charOffset]);
            sourceIndexMap.push(index);
        }
    }

    const normalizedText = normalizedChars.join('');
    const matchedFlags = new Array<boolean>(text.length).fill(false);

    for (const token of tokens) {
        let searchFrom = 0;
        while (searchFrom < normalizedText.length) {
            const matchIndex = normalizedText.indexOf(token, searchFrom);
            if (matchIndex === -1) {
                break;
            }

            const endIndex = matchIndex + token.length;
            for (let cursor = matchIndex; cursor < endIndex; cursor += 1) {
                const sourceIndex = sourceIndexMap[cursor];
                if (sourceIndex !== undefined) {
                    matchedFlags[sourceIndex] = true;
                }
            }
            searchFrom = endIndex;
        }
    }

    const segments: HighlightSegment[] = [];
    let currentMatched = matchedFlags[0];
    let currentStart = 0;

    for (let index = 1; index < text.length; index += 1) {
        if (matchedFlags[index] !== currentMatched) {
            segments.push({
                text: text.slice(currentStart, index),
                matched: currentMatched,
            });
            currentMatched = matchedFlags[index];
            currentStart = index;
        }
    }

    segments.push({
        text: text.slice(currentStart),
        matched: currentMatched,
    });

    return segments;
}
