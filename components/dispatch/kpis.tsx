import type { DispatchOverview } from "@/src/contracts/api/dispatch";
import { formatAmount, formatDay } from "@/lib/format";

export function DispatchKpis({ data }: { data: DispatchOverview }) {
  const kpis = data.kpis;
  const values = [
    { label: "Obłożenie", value: `${kpis.bookedHours.toLocaleString("pl-PL", { maximumFractionDigits: 2 })} h`, detail: "Opłacone godziny w dzisiejszym dniu" },
    { label: "Przychód dziś", value: formatAmount(kpis.revenueGrosze), detail: "Opłacone terminy rozpoczynające się dziś" },
    { label: "Frekwencja", value: `${kpis.attendedOccurrences} / ${kpis.startedOccurrences}`, detail: "Terminy z wejściem PIN-em / rozpoczęte" },
    { label: "Szkody", value: String(kpis.damageReports), detail: `Zgłoszenia dziś · otwarte alerty: ${kpis.openAlerts}` },
  ];
  return (
    <section aria-label="Dzienne wskaźniki dyspozytora" className="space-y-3">
      <p className="text-sm text-muted-foreground">Dzisiaj · {formatDay(data.serverNow)} · zegar obiektów, Europe/Warsaw</p>
      <dl className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4">
        {values.map(item => (
          <div key={item.label} className="min-w-0 rounded-xl border bg-card p-4">
            <dt className="text-sm text-muted-foreground">{item.label}</dt>
            <dd className="mt-2 break-words text-2xl font-semibold tabular-nums">{item.value}</dd>
            <dd className="mt-2 text-xs text-muted-foreground">{item.detail}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
