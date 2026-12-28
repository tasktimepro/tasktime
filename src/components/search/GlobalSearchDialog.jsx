import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { StatusBadge } from '@/components/ui/status-badge';
import ProjectColorIcon from '@/components/ProjectColorIcon';
import ClientColorIcon from '@/components/ClientColorIcon';
import {
    ChartBarIcon,
    CheckSquareIcon,
    DocumentTextIcon,
    EyeIcon,
    EyeOffIcon,
    HandCoinsIcon,
    KanbanIcon,
    LayoutDashboardIcon,
    MoonIcon,
    PlusIcon,
    ProjectIcon,
    SearchIcon,
    SunIcon,
    TimerIcon,
    UserCircleIcon,
    UserGroupIcon,
    XMarkIcon,
} from '@/components/ui/icons';
import {
    buildGlobalSearchResults,
    splitSearchHighlightSegments,
} from '@/domain/search/globalSearch';
import { cn } from '@/lib/utils';

const ICON_MAP = {
    dashboard: LayoutDashboardIcon,
    planner: KanbanIcon,
    clients: UserGroupIcon,
    projects: ProjectIcon,
    invoices: DocumentTextIcon,
    expenses: HandCoinsIcon,
    reports: ChartBarIcon,
    account: UserCircleIcon,
    plus: PlusIcon,
    sun: SunIcon,
    moon: MoonIcon,
    eye: EyeIcon,
    'eye-off': EyeOffIcon,
    timer: TimerIcon,
};

const BADGE_VARIANT_BY_TONE = {
    success: 'success',
    warning: 'warning',
    danger: 'error',
    info: 'secondary',
    neutral: 'muted',
};

function HighlightedText({ text, query }) {
    const segments = useMemo(
        () => splitSearchHighlightSegments(text, query),
        [text, query]
    );

    if (segments.length <= 1 && !segments[0]?.matched) {
        return text;
    }

    return segments.map((segment, index) => (
        segment.matched ? (
            <mark
                key={`${index}-${segment.text}`}
                className="rounded-sm bg-theme-accent/20 px-0.5 text-inherit font-semibold"
            >
                {segment.text}
            </mark>
        ) : (
            <span key={`${index}-${segment.text}`}>{segment.text}</span>
        )
    ));
}

HighlightedText.propTypes = {
    query: PropTypes.string.isRequired,
    text: PropTypes.string.isRequired,
};

function renderItemIcon(item) {
    if (item.kind === 'project') {
        return (
            <ProjectColorIcon
                project={item.entity}
                client={item.clientEntity}
                className="h-4 w-4"
            />
        );
    }

    if (item.kind === 'client') {
        return (
            <ClientColorIcon
                client={item.entity}
                className="h-4 w-4"
            />
        );
    }

    if (item.kind === 'task') {
        const TaskIcon = item.iconKey === 'timer' || item.badge?.label === 'Running' || item.badge?.label === 'Paused'
            ? TimerIcon
            : CheckSquareIcon;

        return <TaskIcon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />;
    }

    if (item.kind === 'invoice') {
        return <DocumentTextIcon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />;
    }

    if (item.kind === 'expense') {
        return <HandCoinsIcon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />;
    }

    const MappedIcon = ICON_MAP[item.iconKey] || SearchIcon;
    return <MappedIcon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />;
}

/**
 * GlobalSearchDialog - Command palette (Cmd/Ctrl+K) for jumping across projects,
 * clients, tasks, invoices, expenses, pages, and quick actions.
 */
function GlobalSearchDialog({
    isOpen,
    onOpenChange,
    onSelectItem,
    projects = [],
    clients = [],
    tasks = [],
    invoices = [],
    expenses = [],
    categories = [],
    timers = [],
    darkMode = false,
    totalsHidden = false,
    preferredCurrency,
}) {
    const [query, setQuery] = useState('');
    const [activeIndex, setActiveIndex] = useState(0);
    const inputRef = useRef(null);
    const optionRefs = useRef(new Map());
    const listboxId = useId();

    const searchResult = useMemo(() => buildGlobalSearchResults(
        {
            projects,
            clients,
            tasks,
            invoices,
            expenses,
            categories,
            timers,
            darkMode,
            totalsHidden,
            preferredCurrency,
        },
        query
    ), [
        projects,
        clients,
        tasks,
        invoices,
        expenses,
        categories,
        timers,
        darkMode,
        totalsHidden,
        preferredCurrency,
        query,
    ]);

    const { flatItems, groups, totalMatches } = searchResult;
    const boundedActiveIndex = flatItems.length > 0
        ? Math.min(activeIndex, flatItems.length - 1)
        : -1;
    const activeItem = boundedActiveIndex >= 0 ? flatItems[boundedActiveIndex] : null;

    const handleDialogOpenChange = useCallback((nextOpen) => {
        if (!nextOpen) {
            setQuery('');
            setActiveIndex(0);
        }
        onOpenChange(nextOpen);
    }, [onOpenChange]);

    const handleQueryChange = useCallback((event) => {
        setQuery(event.target.value);
        setActiveIndex(0);
    }, []);

    const handleClearQuery = useCallback(() => {
        setQuery('');
        setActiveIndex(0);
        inputRef.current?.focus();
    }, []);

    const handleSelect = useCallback((item) => {
        if (!item) {
            return;
        }

        handleDialogOpenChange(false);
        onSelectItem(item);
    }, [handleDialogOpenChange, onSelectItem]);

    useEffect(() => {
        if (!isOpen || !activeItem) {
            return;
        }

        const element = optionRefs.current.get(activeItem.id);
        if (element && typeof element.scrollIntoView === 'function') {
            element.scrollIntoView({ block: 'nearest' });
        }
    }, [isOpen, activeItem]);

    const handleInputKeyDown = useCallback((event) => {
        if (event.key === 'ArrowDown') {
            if (flatItems.length === 0) return;
            event.preventDefault();
            setActiveIndex((current) => (current + 1) % flatItems.length);
            return;
        }

        if (event.key === 'ArrowUp') {
            if (flatItems.length === 0) return;
            event.preventDefault();
            setActiveIndex((current) => (current - 1 + flatItems.length) % flatItems.length);
            return;
        }

        if (event.key === 'Home' && flatItems.length > 0) {
            event.preventDefault();
            setActiveIndex(0);
            return;
        }

        if (event.key === 'End' && flatItems.length > 0) {
            event.preventDefault();
            setActiveIndex(flatItems.length - 1);
            return;
        }

        if (event.key === 'Enter' && activeItem) {
            event.preventDefault();
            handleSelect(activeItem);
        }
    }, [flatItems.length, activeItem, handleSelect]);

    const getOptionDomId = (itemId) => `${listboxId}-opt-${itemId.replace(/[^a-zA-Z0-9_-]/g, '-')}`;

    const itemIndexMap = useMemo(() => {
        const indexMap = new Map();
        flatItems.forEach((item, index) => {
            indexMap.set(item.id, index);
        });
        return indexMap;
    }, [flatItems]);

    return (
        <Dialog open={isOpen} onOpenChange={handleDialogOpenChange}>
            <DialogContent
                hideCloseButton
                className="top-4 w-[calc(100vw-1.5rem)] max-w-[38rem] translate-y-0 gap-0 overflow-hidden rounded-xl border border-border bg-card p-0 shadow-2xl ring-1 ring-black/5 dark:ring-white/10 sm:top-[14%] data-[state=closed]:slide-out-to-top-[12%] data-[state=open]:slide-in-from-top-[12%]"
            >
                <DialogTitle className="sr-only">Global search</DialogTitle>

                {/* Search Input Header */}
                <div className="flex items-center gap-2.5 border-b border-border px-3.5 py-2.5 sm:px-4 sm:py-3">
                    <SearchIcon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <input
                        ref={inputRef}
                        type="text"
                        data-autofocus
                        value={query}
                        onChange={handleQueryChange}
                        onKeyDown={handleInputKeyDown}
                        role="combobox"
                        aria-expanded="true"
                        aria-controls={listboxId}
                        aria-activedescendant={activeItem ? getOptionDomId(activeItem.id) : undefined}
                        aria-autocomplete="list"
                        aria-label="Search workspace"
                        placeholder="Search projects, clients, tasks, invoices, expenses, or actions..."
                        autoComplete="off"
                        spellCheck="false"
                        className="h-7 w-full bg-transparent text-base text-foreground placeholder:text-muted-foreground focus:outline-none sm:text-sm"
                    />
                    {query.length > 0 ? (
                        <button
                            type="button"
                            onClick={handleClearQuery}
                            aria-label="Clear search"
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer"
                        >
                            <XMarkIcon className="h-3.5 w-3.5" />
                        </button>
                    ) : null}
                    <button
                        type="button"
                        onClick={() => handleDialogOpenChange(false)}
                        aria-label="Close search"
                        className="inline-flex h-6 shrink-0 items-center justify-center rounded border border-border bg-muted/60 px-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer"
                    >
                        <span className="hidden sm:inline">Esc</span>
                        <XMarkIcon className="h-3.5 w-3.5 sm:hidden" />
                    </button>
                </div>

                {/* Search Results Listbox */}
                <div
                    id={listboxId}
                    role="listbox"
                    aria-label="Search results"
                    className="max-h-[min(56dvh,26rem)] overflow-y-auto p-1.5 sm:max-h-[min(60vh,26rem)] sm:p-2"
                >
                    {groups.length === 0 ? (
                        <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-border bg-muted/50 text-muted-foreground">
                                <SearchIcon className="h-5 w-5" aria-hidden="true" />
                            </div>
                            <div className="text-sm font-medium text-foreground">No matching results</div>
                            <div className="mt-1 max-w-sm text-xs text-muted-foreground">
                                Try searching by project, client, task, invoice number, expense, or action
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-1.5">
                            {groups.map((group) => (
                                <div key={group.id} role="group" aria-label={group.label}>
                                    <div className="flex items-center justify-between px-2.5 pb-1 pt-1.5">
                                        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                                            {group.label}
                                        </span>
                                        {group.totalCount > group.items.length ? (
                                            <span className="text-[11px] tabular-nums text-muted-foreground">
                                                Showing {group.items.length} of {group.totalCount}
                                            </span>
                                        ) : null}
                                    </div>
                                    <div className="space-y-0.5">
                                        {group.items.map((item) => {
                                            const itemIndex = itemIndexMap.get(item.id) ?? -1;
                                            const isActive = itemIndex === boundedActiveIndex;
                                            const optionDomId = getOptionDomId(item.id);

                                            return (
                                                <div
                                                    key={item.id}
                                                    ref={(node) => {
                                                        if (node) {
                                                            optionRefs.current.set(item.id, node);
                                                        } else {
                                                            optionRefs.current.delete(item.id);
                                                        }
                                                    }}
                                                    id={optionDomId}
                                                    role="option"
                                                    aria-selected={isActive}
                                                    tabIndex={-1}
                                                    onClick={() => handleSelect(item)}
                                                    onMouseMove={() => {
                                                        if (itemIndex >= 0 && itemIndex !== boundedActiveIndex) {
                                                            setActiveIndex(itemIndex);
                                                        }
                                                    }}
                                                    className={cn(
                                                        'flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition-colors sm:gap-3 sm:py-2',
                                                        isActive
                                                            ? 'bg-accent text-accent-foreground'
                                                            : 'text-foreground hover:bg-accent/60'
                                                    )}
                                                >
                                                    <div className={cn(
                                                        'flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border/70 sm:h-8 sm:w-8',
                                                        isActive ? 'bg-card' : 'bg-muted/40'
                                                    )}>
                                                        {renderItemIcon(item)}
                                                    </div>

                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex items-center gap-2">
                                                            <span className="truncate text-sm font-medium text-foreground">
                                                                <HighlightedText text={item.title} query={query} />
                                                            </span>
                                                            {item.statusBadge ? (
                                                                <StatusBadge
                                                                    status={item.statusBadge}
                                                                    size="sm"
                                                                    showIcon={false}
                                                                    className="shrink-0"
                                                                />
                                                            ) : item.badge ? (
                                                                <Badge
                                                                    variant={BADGE_VARIANT_BY_TONE[item.badge.tone] || 'muted'}
                                                                    className="shrink-0 px-2 py-0 text-[11px]"
                                                                >
                                                                    {item.badge.label}
                                                                </Badge>
                                                            ) : null}
                                                        </div>
                                                        {item.subtitle ? (
                                                            <div className="mt-0.5 truncate text-xs text-muted-foreground">
                                                                <HighlightedText text={item.subtitle} query={query} />
                                                            </div>
                                                        ) : null}
                                                    </div>

                                                    {isActive ? (
                                                        <span
                                                            aria-hidden="true"
                                                            className="hidden shrink-0 rounded border border-border bg-card px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground sm:inline-flex"
                                                        >
                                                            ↵
                                                        </span>
                                                    ) : null}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* Subtle Keyboard Hints Footer */}
                <div className="hidden items-center justify-between border-t border-border bg-muted/30 px-4 py-2 text-[11px] text-muted-foreground sm:flex">
                    <div className="flex items-center gap-3">
                        <span className="inline-flex items-center gap-1">
                            <kbd className="rounded border border-border bg-card px-1 py-0.5 font-sans text-[10px]">↑↓</kbd>
                            <span>Navigate</span>
                        </span>
                        <span className="inline-flex items-center gap-1">
                            <kbd className="rounded border border-border bg-card px-1 py-0.5 font-sans text-[10px]">↵</kbd>
                            <span>Open</span>
                        </span>
                        <span className="inline-flex items-center gap-1">
                            <kbd className="rounded border border-border bg-card px-1 py-0.5 font-sans text-[10px]">Esc</kbd>
                            <span>Close</span>
                        </span>
                    </div>
                    <span className="tabular-nums">
                        {query.trim()
                            ? `${totalMatches} ${totalMatches === 1 ? 'match' : 'matches'}`
                            : 'Quick jump'}
                    </span>
                </div>
            </DialogContent>
        </Dialog>
    );
}

GlobalSearchDialog.propTypes = {
    categories: PropTypes.array,
    clients: PropTypes.array,
    darkMode: PropTypes.bool,
    expenses: PropTypes.array,
    invoices: PropTypes.array,
    isOpen: PropTypes.bool.isRequired,
    onOpenChange: PropTypes.func.isRequired,
    onSelectItem: PropTypes.func.isRequired,
    preferredCurrency: PropTypes.string,
    projects: PropTypes.array,
    tasks: PropTypes.array,
    timers: PropTypes.array,
    totalsHidden: PropTypes.bool,
};

export default GlobalSearchDialog;
