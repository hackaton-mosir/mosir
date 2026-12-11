import type { DispatchOverview } from "@/src/contracts/api/dispatch";
import { formatDateRange, TIME_ZONE } from "@/lib/format";

const timestamp = new Intl.DateTimeFormat("pl-PL", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });

export function SimulatedCamera({ facility, serverNow }: { facility: DispatchOverview["facilities"][number]; serverNow: string }) {
  const lit = facility.light === "on";
  const current = facility.current;
  return (
    <section aria-label={`Kamera (symulacja): ${facility.name}`} className="min-w-0 overflow-hidden rounded-lg border">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-muted px-3 py-2 text-xs">
        <h4 className="font-semibold">Kamera (symulacja)</h4>
        <span>Światło: {facility.light === null ? "brak sterowania" : lit ? "włączone" : "wyłączone"}</span>
      </div>
      <div className="relative bg-slate-950 text-white">
        <svg viewBox="0 0 360 160" className="block w-full" role="img" aria-label="Wygenerowana scena obiektu sportowego">
          <rect width="360" height="160" fill={lit ? "#334155" : "#0f172a"} />
          <path d="M0 102L180 55 360 102V160H0Z" fill={lit ? "#166534" : "#122b26"} />
          <g fill="none" stroke={lit ? "#bbf7d0" : "#46605b"} strokeWidth="1.5">
            <path d="M45 115L180 75 315 115 180 153Z" />
            <path d="M112 95L247 134M113 134L247 95" />
            <ellipse cx="180" cy="114" rx="25" ry="10" />
            <path d="M55 115V94L86 85V104M274 104V85L305 94V115" />
          </g>
          <g stroke="#94a3b8" strokeWidth="3"><path d="M25 112V44M335 112V44" /></g>
          <g fill={lit ? "#fef08a" : "#475569"}><rect x="14" y="40" width="22" height="6" /><rect x="324" y="40" width="22" height="6" /></g>
          {lit && <g fill="#fef08a" opacity=".1"><path d="M14 46L0 140H140L36 46Z" /><path d="M324 46L220 140H360L346 46Z" /></g>}
          {current && <g fill={lit ? "#f8fafc" : "#64748b"}><circle cx="151" cy="113" r="3" /><path d="M151 116V126M147 121H155M151 126L147 132M151 126L155 132" /><circle cx="220" cy="102" r="3" /><path d="M220 105V115M216 110H224M220 115L216 121M220 115L224 121" /></g>}
        </svg>
        <div className="absolute inset-x-0 top-0 flex flex-wrap justify-between gap-1 bg-black/50 px-3 py-2 text-[10px]">
          <span className="min-w-0 break-words">{facility.name}</span>
          <time dateTime={serverNow} className="shrink-0 font-mono"><span className="text-red-400">●</span> REC {timestamp.format(new Date(serverNow))}</time>
        </div>
      </div>
      <div className="space-y-1 bg-muted/40 p-3 text-xs">
        <p className="font-medium">{current ? "Rezerwacja w toku" : "Brak rezerwacji w toku"}</p>
        {current && <p className="break-words text-muted-foreground">{formatDateRange(current.start, current.end)} · <span className="font-mono">{current.shortCode}</span></p>}
        <p className="text-muted-foreground">Scena generowana z danych systemu.</p>
      </div>
    </section>
  );
}
