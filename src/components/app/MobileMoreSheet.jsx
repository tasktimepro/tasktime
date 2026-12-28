import PropTypes from 'prop-types';
import { EyeIcon, EyeOffIcon, MoonIcon, SearchIcon, SunIcon, UserCircleIcon } from '@/components/ui/icons';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import CloudSyncStatusPanel from '@/components/sync/CloudSyncStatusPanel';

const MobileMoreSheet = ({
    darkMode,
    isOpen,
    items,
    onClose,
    onOpenAccount,
    onOpenChange,
    onOpenSearch = null,
    onToggleDarkMode,
    onToggleTotals,
    totalsHidden,
}) => {
    const actionTileClassName = 'flex min-h-24 flex-col items-center justify-center rounded-2xl border border-border/60 bg-muted/50 px-3 py-4 text-center shadow-sm transition-colors hover:bg-accent cursor-pointer';

    const handleOpenAutoFocus = (event) => {
        event.preventDefault();
    };

    return (
        <>
            {isOpen && (
                <div
                    aria-hidden="true"
                    data-testid="mobile-more-underlay"
                    className="fixed inset-x-0 top-0 z-40 bottom-safe-nav bg-black/70"
                />
            )}

            <Dialog open={isOpen} onOpenChange={onOpenChange} modal={false}>
                <DialogContent
                    hideCloseButton
                    onOpenAutoFocus={handleOpenAutoFocus}
                    className="bottom-safe-nav left-0 right-0 top-auto flex min-h-0 w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-t-[1.75rem] rounded-b-none border-x-0 border-b-0 bg-background p-0 shadow-none max-h-safe-nav"
                >
                    <DialogTitle className="sr-only">More navigation</DialogTitle>
                    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pb-safe-sheet pt-4">
                        {onOpenSearch && (
                            <button
                                type="button"
                                onClick={onOpenSearch}
                                aria-label="Search workspace"
                                className="flex h-11 w-full items-center gap-2.5 rounded-xl border border-border/70 bg-muted/60 px-3.5 text-left text-sm text-muted-foreground shadow-sm transition-colors hover:bg-accent hover:text-foreground cursor-pointer"
                            >
                                <SearchIcon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                                <span className="truncate">Search projects, clients, tasks...</span>
                            </button>
                        )}

                        <div className="grid gap-2.5">
                            {items.map((item) => {
                                const ItemIcon = item.Icon;

                                return (
                                <button
                                    key={item.key}
                                    type="button"
                                    onClick={item.onClick}
                                    className="flex items-start gap-3 rounded-2xl border border-border/60 bg-muted/50 px-4 py-3.5 text-left shadow-sm transition-colors hover:bg-accent cursor-pointer"
                                >
                                    <div className="mt-0.5 flex h-10 w-10 items-center justify-center rounded-full bg-accent text-accent-foreground">
                                        <ItemIcon className="h-5 w-5" />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <p className="text-sm font-semibold text-foreground">{item.label}</p>
                                        <p className="mt-1 text-sm text-muted-foreground">{item.description}</p>
                                    </div>
                                </button>
                                );
                            })}
                        </div>

                        <div className="grid grid-cols-3 gap-3">
                            <button
                                type="button"
                                onClick={onToggleTotals}
                                className={actionTileClassName}
                                aria-label={totalsHidden ? 'Show totals' : 'Hide totals'}
                                title={totalsHidden ? 'Show totals' : 'Hide totals'}
                            >
                                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-accent text-accent-foreground">
                                    {totalsHidden ? (
                                        <EyeIcon className="h-5 w-5" />
                                    ) : (
                                        <EyeOffIcon className="h-5 w-5" />
                                    )}
                                </div>
                                <span className="mt-2 text-sm font-medium text-foreground">
                                    {totalsHidden ? 'Show totals' : 'Hide totals'}
                                </span>
                            </button>

                            <button
                                type="button"
                                onClick={onToggleDarkMode}
                                className={actionTileClassName}
                                aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                                title={darkMode ? 'Light mode' : 'Dark mode'}
                            >
                                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-accent text-accent-foreground">
                                    {darkMode ? (
                                        <SunIcon className="h-5 w-5" />
                                    ) : (
                                        <MoonIcon className="h-5 w-5" />
                                    )}
                                </div>
                                <span className="mt-2 text-sm font-medium text-foreground">
                                    {darkMode ? 'Light mode' : 'Dark mode'}
                                </span>
                            </button>

                            <button
                                type="button"
                                onClick={onOpenAccount}
                                className={actionTileClassName}
                                aria-label="Account"
                            >
                                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-accent text-accent-foreground">
                                    <UserCircleIcon className="h-5 w-5" />
                                </div>
                                <span className="mt-2 text-sm font-medium text-foreground">Account</span>
                            </button>
                            </div>

                        <div className="rounded-2xl border border-border/60 bg-muted/50 p-3 shadow-sm">
                            <CloudSyncStatusPanel className="space-y-1" onActionComplete={onClose} />
                        </div>
                    </div>
                </DialogContent>
            </Dialog>
        </>
    );
};

MobileMoreSheet.propTypes = {
    darkMode: PropTypes.bool.isRequired,
    isOpen: PropTypes.bool.isRequired,
    items: PropTypes.arrayOf(PropTypes.shape({
        key: PropTypes.string.isRequired,
        label: PropTypes.string.isRequired,
        description: PropTypes.string.isRequired,
        Icon: PropTypes.elementType.isRequired,
        onClick: PropTypes.func.isRequired,
    })).isRequired,
    onClose: PropTypes.func.isRequired,
    onOpenAccount: PropTypes.func.isRequired,
    onOpenChange: PropTypes.func.isRequired,
    onOpenSearch: PropTypes.func,
    onToggleDarkMode: PropTypes.func.isRequired,
    onToggleTotals: PropTypes.func.isRequired,
    totalsHidden: PropTypes.bool.isRequired,
};

export default MobileMoreSheet;