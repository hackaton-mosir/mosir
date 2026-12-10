"use client";

import { Button } from "@/components/ui/button";
import { devApi } from "./api";
import { useDevQuery } from "./hooks";
import { BusinessClock, DevPage, ErrorNotice, Panel, Timestamp } from "./shared";

export function EngineState() {
  const state = useDevQuery(devApi.state);
  const data = state.data;
  return <DevPage title="Stan silnika" description="Kolejka zadań, aktywne blokady terminów i kody oczekujące na instalację. Stan odświeża się co 2 sekundy.">
    <BusinessClock />
    <ErrorNotice error={state.error} retry={state.reload} />
    <Button variant="outline" className="min-h-11" onClick={state.reload}>Odśwież stan</Button>
    {state.loading && <p role="status">Pobieranie stanu silnika…</p>}
    {data && <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[["Zadania w kolejce", data.pendingJobs.length], ["Aktywne holdy", data.activeHolds.length], ["Kody do instalacji", data.assignmentsToInstall], ["Nieudane zadania", data.failedJobs]].map(([label, count]) => <div key={label} className="space-y-2 rounded-xl border p-4"><p className="text-sm text-muted-foreground">{label}</p><p className={`font-mono text-3xl font-semibold ${label === "Nieudane zadania" && Number(count) > 0 ? "text-state-conflict" : ""}`}>{count}</p></div>)}
      </div>
      <Panel title="Zaplanowane zadania">
        {data.pendingJobs.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b text-muted-foreground"><th className="p-3 font-medium">Zadanie</th><th className="p-3 font-medium">Termin</th><th className="p-3 font-medium">Próby</th></tr></thead><tbody>
          {[...data.pendingJobs].sort((a, b) => Date.parse(a.runAt) - Date.parse(b.runAt)).map((job) => <tr key={job.id} className="border-b last:border-0"><td className="p-3"><p className="font-medium">{job.type}</p><p className="mt-1 break-all font-mono text-xs text-muted-foreground">{job.id}</p></td><td className="whitespace-nowrap p-3"><Timestamp value={job.runAt} /></td><td className="p-3 font-mono">{job.attempts}</td></tr>)}
        </tbody></table></div> : <p className="text-sm text-muted-foreground">Brak oczekujących zadań.</p>}
      </Panel>
      <Panel title="Aktywne blokady na płatność">
        {data.activeHolds.length ? <ul className="grid gap-3 sm:grid-cols-2">{data.activeHolds.map((hold) => <li key={hold.shortCode} className="space-y-2 rounded-lg bg-muted p-4 text-sm"><p className="font-mono font-semibold">{hold.shortCode}</p><p className="break-all">{hold.facilitySlug}</p><p className="text-state-hold">Wygasa: <Timestamp value={hold.holdExpiresAt} /></p></li>)}</ul> : <p className="text-sm text-muted-foreground">Brak aktywnych holdów. Nieopłacone rezerwacje pojawią się tutaj na 15 minut.</p>}
      </Panel>
      <p className="text-xs text-muted-foreground">Odpowiedź serwera: <Timestamp value={data.serverNow} /></p>
    </>}
  </DevPage>;
}
