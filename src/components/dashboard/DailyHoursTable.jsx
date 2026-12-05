import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { format } from 'date-fns';
import { formatDurationWithSeconds, parseStoredDate } from '@/utils/dateUtils';

/** Exact daily totals remain readable when the optional chart cannot load. */
export default function DailyHoursTable({ days }) {
    return (
        <table className="w-full text-right tabular-nums">
            <caption className="sr-only">Actual time tracked each day</caption>
            <thead><tr className="border-b"><th scope="col" className="p-2 text-left">Date</th><th scope="col" className="p-2">Billable</th><th scope="col" className="p-2">Non-billable</th><th scope="col" className="p-2">Total</th></tr></thead>
            <tbody>{days.map(day => <tr key={day.date} className="border-b last:border-0"><th scope="row" className="p-2 text-left font-normal">{format(parseStoredDate(day.date), 'd MMM')}</th><td className="p-2">{formatDurationWithSeconds(day.billable)}</td><td className="p-2">{formatDurationWithSeconds(day.nonBillable)}</td><td className="p-2">{formatDurationWithSeconds(day.total)}</td></tr>)}</tbody>
        </table>
    );
}

/** WebKit may retain a failed module preload across a normal page reload. */
export function DashboardHoursChartFallback({ days }) {
    const [state, setState] = useState('idle');

    async function reloadPage() {
        setState('loading');
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 10_000);
        try {
            const urls = Array.from(document.querySelectorAll('link[rel="modulepreload"][href]'), link => new URL(link.href))
                .filter(url => url.origin === location.origin && /^\/assets\/(?:DashboardHoursChart|charts)-[\w-]+\.js$/.test(url.pathname));
            await Promise.all(urls.map(async url => {
                const response = await fetch(url, { cache: 'reload', mode: 'same-origin', signal: controller.signal });
                if (!response.ok) throw new Error('Chart unavailable');
                await response.arrayBuffer();
            }));
            window.location.reload();
        } catch {
            setState('failed');
        } finally {
            clearTimeout(timer);
            controller.abort();
        }
    }

    return (
        <div className="min-w-0 space-y-3">
            <div className="flex items-center justify-between gap-2">
                <p role="status" className="text-sm text-muted-foreground">
                    {state === 'failed' ? 'The chart is still unavailable.' : 'The chart is unavailable.'} Daily hours are shown below.
                </p>
                <Button size="sm" variant="outline" onClick={reloadPage} disabled={state === 'loading'}>Reload page</Button>
            </div>
            <div className="max-h-64 overflow-auto"><DailyHoursTable days={days} /></div>
        </div>
    );
}
