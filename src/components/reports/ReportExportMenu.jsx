import { Fragment } from 'react';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ArrowDownTrayIcon, ChevronDownIcon } from '@/components/ui/icons';

/**
 * Unified Export action menu for Reports tabs with multiple export formats.
 */
export default function ReportExportMenu({ items, label = 'Export', align = 'end', disabled = false }) {
    if (!items || items.length === 0) {
        return null;
    }

    if (items.length === 1) {
        const single = items[0];

        return (
            <Button
                type="button"
                variant="outline"
                size="sm"
                leadingIcon={ArrowDownTrayIcon}
                disabled={disabled || single.disabled}
                onClick={single.onSelect}
            >
                {single.label}
            </Button>
        );
    }

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    leadingIcon={ArrowDownTrayIcon}
                    trailingIcon={ChevronDownIcon}
                    disabled={disabled}
                >
                    {label}
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align={align} className="w-60">
                {items.map((item, index) => (
                    <Fragment key={item.id}>
                        {item.separatorBefore && index > 0 ? <DropdownMenuSeparator /> : null}
                        <DropdownMenuItem
                            disabled={item.disabled}
                            onSelect={() => item.onSelect?.()}
                            className="flex flex-col items-start gap-0.5 py-2"
                        >
                            <span className="font-medium text-foreground">{item.label}</span>
                            {item.description ? (
                                <span className="text-xs text-muted-foreground">{item.description}</span>
                            ) : null}
                        </DropdownMenuItem>
                    </Fragment>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
