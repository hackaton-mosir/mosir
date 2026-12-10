"use client";

import { DamageHistorySchema } from "@/src/contracts/api/incidents";
import { useResource } from "@/components/panel/use-resource";
import { ErrorState, LoadingState } from "@/components/panel/shared";
import { formatDateRange, formatDay, formatTime } from "@/lib/format";

export function DamageHistory({ slug }: { slug: string }) {
  const resource = useResource(`/dispatch/facilities/${encodeURIComponent(slug)}/incidents`, DamageHistorySchema, 10_000);
  return <details className="min-w-0 border-t pt-3">
    <summary className="min-h-11 cursor-pointer font-semibold">Historia szkód {resource.data ? `(${resource.data.reports.length})` : ""}</summary>
    {resource.loading && <LoadingState />}
    {resource.error !== undefined && <ErrorState error={resource.error} retry={resource.refresh} />}
    {resource.data?.reports.length === 0 && <p className="text-sm text-muted-foreground">Brak zgłoszonych szkód.</p>}
    <ul className="space-y-4">
      {resource.data?.reports.map(report => <li key={report.id} className="space-y-2 border-t pt-3 text-sm">
        <p><time dateTime={report.at}>{formatDay(report.at)}, {formatTime(report.at)}</time></p>
        <p className="whitespace-pre-wrap break-words">{report.description}</p>
        <a href={`/api/v1/dispatch/incidents/${report.id}/photo`} target="_blank" rel="noreferrer" className="inline-block rounded border p-1" aria-label="Powiększ zdjęcie szkody">
          {/* Authentication cookies must reach the protected route directly. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img loading="lazy" src={`/api/v1/dispatch/incidents/${report.id}/photo`} width={112} height={84} className="h-21 w-28 rounded object-cover" alt="Zdjęcie zgłoszonej szkody" />
        </a>
        <p>Zgłoszenie z rezerwacji: <strong className="font-mono">{report.reportingShortCode}</strong></p>
        {report.previous ? <div className="space-y-1 rounded bg-muted/50 p-2">
          <p>Poprzednia rezerwacja: <strong className="font-mono">{report.previous.shortCode}</strong></p>
          <p>{formatDateRange(report.previous.start, report.previous.end)}</p>
          {report.previous.email && <p className="break-all">Kontakt: {report.previous.email}</p>}
        </div> : <p className="text-muted-foreground">Brak wcześniejszej potwierdzonej rezerwacji.</p>}
      </li>)}
    </ul>
  </details>;
}
