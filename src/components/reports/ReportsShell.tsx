import { useEffect } from 'react';
import { Rocket } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useUrlState } from '@/hooks/useUrlState';
import useIsMobileLayout from '@/hooks/useIsMobileLayout';
import type { EntitlementResolution } from '@/domain/entitlements/entitlementTypes';
import {
    evaluateEntitlementFeature,
    type EntitlementState,
} from '@/domain/entitlements/entitlementPolicy';
import { cn } from '@/lib/utils';
import { ReportsOverview } from './ReportsOverview';
import { ReportsProPreview } from '@/components/billing/ReportsProPreview';
import { Button } from '@/components/ui/button';
import {
    REPORT_PRIMARY_TABS,
    getReportSubTabs,
    normalizeReportSection,
    resolveDefaultSectionForPrimaryTab,
    resolvePrimaryReportTab,
} from './reportNavigation';

export const REPORT_SECTIONS = REPORT_PRIMARY_TABS;

export function ReportsShell({
    resolution,
    entitlementState,
    onReadyChange,
    renderAdvanced,
    showGetPro = false,
}: {
    resolution: EntitlementResolution;
    entitlementState: EntitlementState;
    onReadyChange?: ((ready: boolean) => void) | null;
    renderAdvanced: () => React.ReactNode;
    showGetPro?: boolean;
}) {
    const { urlParams, updateUrl } = useUrlState();
    const isMobileLayout = useIsMobileLayout();
    const activeSection = normalizeReportSection(urlParams.section);
    const activePrimaryTab = resolvePrimaryReportTab(activeSection);
    const activeSubTabs = getReportSubTabs(activeSection);

    useEffect(() => {
        if (urlParams.section !== activeSection) {
            updateUrl({ section: activeSection, create: null, tab: null });
        }
    }, [activeSection, updateUrl, urlParams.section]);
    const access = evaluateEntitlementFeature(resolution, 'reports.access');

    if (access.allowed) {
        return renderAdvanced();
    }

    const advanced = activeSection !== 'overview';
    return (
        <div className="space-y-6 pb-20">
            <div className="space-y-3">
                <Tabs
                    value={activePrimaryTab}
                    onValueChange={(primaryTab: string) => {
                        if (primaryTab === activePrimaryTab) {
                            return;
                        }

                        updateUrl({
                            section: resolveDefaultSectionForPrimaryTab(primaryTab),
                            create: null,
                            tab: null,
                        });
                    }}
                >
                    <div className={cn(
                        'overflow-x-auto pb-1 scrollbar-hide',
                        isMobileLayout ? '-mx-4 px-4' : ''
                    )}>
                        <TabsList className={cn(
                            'bg-transparent rounded-none w-max min-w-full flex-nowrap',
                            isMobileLayout
                                ? 'h-auto justify-start gap-2 border-0 p-0'
                                : 'h-auto justify-start border-b border-border p-0'
                        )}>
                            {REPORT_PRIMARY_TABS.map(section => {
                                const Icon = section.icon;

                                return (
                                    <TabsTrigger
                                        key={section.value}
                                        value={section.value}
                                        className={cn(
                                            'flex items-center font-medium text-sm whitespace-nowrap transition-colors',
                                            isMobileLayout
                                                ? 'shrink-0 rounded-full border border-border bg-transparent px-3 py-1.5 text-muted-foreground data-[state=active]:border-theme-accent data-[state=active]:bg-theme-accent/10 data-[state=active]:text-foreground data-[state=active]:shadow-none'
                                                : 'shrink-0 mr-7 border-b-2 border-transparent rounded-none bg-transparent px-1 py-2 text-muted-foreground data-[state=active]:bg-transparent data-[state=active]:border-theme-accent data-[state=active]:text-foreground data-[state=active]:shadow-none hover:text-foreground hover:border-border'
                                        )}
                                    >
                                        <Icon className="mr-2 h-4 w-4" />
                                        {section.label}
                                    </TabsTrigger>
                                );
                            })}
                        </TabsList>
                    </div>
                </Tabs>

                {activeSubTabs.length > 0 ? (
                    <div
                        role="group"
                        aria-label="Report view"
                        className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1"
                    >
                        {activeSubTabs.map((subTab) => {
                            const isSelected = activeSection === subTab.value;

                            return (
                                <button
                                    key={subTab.value}
                                    type="button"
                                    aria-pressed={isSelected}
                                    onClick={() => updateUrl({ section: subTab.value, create: null, tab: null })}
                                    className={cn(
                                        'rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring',
                                        isSelected
                                            ? 'bg-background text-foreground shadow-sm'
                                            : 'text-muted-foreground hover:text-foreground'
                                    )}
                                >
                                    {subTab.label}
                                </button>
                            );
                        })}
                    </div>
                ) : null}
            </div>
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-bold text-foreground">Reports</h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Review the current month or open an advanced Pro report.
                    </p>
                </div>
                {!advanced && showGetPro ? (
                    <Button
                        leadingIcon={Rocket}
                        onClick={() => updateUrl({
                            view: 'account', section: 'billing', create: null, tab: null,
                        })}
                    >
                        Get Pro
                    </Button>
                ) : null}
            </div>
            {!advanced ? <ReportsOverview onReadyChange={onReadyChange} /> : null}
            {advanced ? (
                <ReportsProPreview
                    section={activeSection}
                    resolution={resolution}
                    entitlementState={entitlementState}
                    showGetPro={showGetPro}
                    onReadyChange={onReadyChange}
                    onOpenBilling={() => updateUrl({ view: 'account', section: 'billing', create: null, tab: null })}
                    onOpenSync={() => updateUrl({ view: 'account', section: 'sync', create: null, tab: null })}
                    onBackToOverview={() => updateUrl({ section: 'overview', create: null, tab: null })}
                />
            ) : null}
        </div>
    );
}
