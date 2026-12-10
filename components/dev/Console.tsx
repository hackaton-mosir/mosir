"use client";

import Link from "next/link";
import { useState } from "react";
import { Clock3, RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatTime } from "@/lib/format";
import type { ClockChangeResponse } from "@/src/contracts/api";
import { ERROR_MESSAGES } from "@/src/contracts/errors";
import { devApi } from "./api";
import { useDevAction, useDevQuery } from "./hooks";
import { DEMO_TIMES, findGateLock, fromWarsawInput, toWarsawInput } from "./logic";
import { ActionNotice, ClockReadout, DevPage, ErrorNotice, Panel, Timestamp } from "./shared";

export function DemoConsole() {
  const clock = useDevQuery(devApi.clock);
  const action = useDevAction();
  const [target, setTarget] = useState("");
  const [lastChange, setLastChange] = useState<ClockChangeResponse>();
  const [simulatorLink, setSimulatorLink] = useState<string>();

  const changeClock = (operation: () => Promise<ClockChangeResponse>, facility?: string) => action.run(async () => {
    const result = await operation();
    setLastChange(result);
    setSimulatorLink(facility ? `/dev/symulator?facility=${facility}` : undefined);
    clock.reload();
    return `Zegar: ${formatTime(result.from)} → ${formatTime(result.to)}. Wykonane zadania: ${result.jobsRun}.`;
  });

  const reset = () => action.run(async () => {
    const start = performance.now();
    const result = await devApi.reset();
    const seconds = ((performance.now() - start) / 1000).toFixed(2);
    setLastChange(undefined);
    setSimulatorLink(undefined);
    clock.reload();
    return `Demo zresetowane w ${seconds} s. Zegar: ${formatTime(result.now)}.`;
  });

  const wrongPins = () => action.run(async () => {
    const { devices } = await devApi.devices("orlik-krasnicka");
    const gate = findGateLock(devices);
    let rejected = 0;
    for (let attempt = 0; attempt < 5; attempt++) {
      const random = crypto.getRandomValues(new Uint32Array(1))[0];
      const result = await devApi.keypad(gate.id, String(random % 1_000_000).padStart(6, "0"));
      if (result.result === "rejected") rejected++;
    }
    setSimulatorLink("/dev/symulator?facility=orlik-krasnicka");
    return `${gate.name}: wysłano 5 losowych PIN-ów, odrzucono ${rejected}/5. Sprawdź blokadę klawiatury i alert w panelu dyspozytora.`;
  });

  return <DevPage title="Konsola demo" description="Steruj czasem i odtwarzaj scenariusze jury. Zmiana zegara od razu wykonuje zadania silnika.">
    <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
      <Panel title="Zegar biznesowy">
        <ClockReadout now={clock.data?.now} />
        <ErrorNotice error={clock.error} retry={clock.reload} />
        <div className="flex flex-wrap gap-2">
          <Button className="min-h-11" disabled={action.busy} onClick={() => void changeClock(() => devApi.advanceClock(15))}><Clock3 aria-hidden /> +15 min</Button>
          <Button variant="secondary" className="min-h-11" disabled={action.busy} onClick={() => void changeClock(() => devApi.advanceClock(60))}>+1 h</Button>
        </div>
        <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); void changeClock(() => devApi.setClock(fromWarsawInput(target))); }}>
          <Label htmlFor="clock-target">Ustaw na… (czas polski)</Label>
          <div className="flex flex-wrap gap-2">
            <Input id="clock-target" className="h-11 max-w-xs" type="datetime-local" value={target} min={clock.data ? toWarsawInput(clock.data.now) : undefined} onChange={(event) => setTarget(event.target.value)} required disabled={action.busy} />
            <Button className="min-h-11" variant="outline" disabled={action.busy || !target}>Ustaw zegar</Button>
          </div>
        </form>
        <p className="rounded-lg border border-dashed bg-muted p-3 text-sm text-muted-foreground" aria-disabled="true">↶ {ERROR_MESSAGES.clock_backwards}</p>
        <div className="border-t pt-4">
          <Button variant="destructive" className="min-h-11" disabled={action.busy} onClick={() => void reset()}><RotateCcw aria-hidden />Reset demo</Button>
          <p className="mt-2 text-xs text-muted-foreground">Usuwa rezerwacje demo i odtwarza dane startowe. Start: wtorek 15 grudnia, 17:00.</p>
        </div>
      </Panel>
      <Panel title="Skróty scenariuszy">
        <p className="text-sm text-muted-foreground">Kolejność demo: 18:55 → S5 20:00 → 20:10 → +15 min → 21:04 → 21:06.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Button variant="outline" className="min-h-12" disabled={action.busy} onClick={() => void changeClock(() => devApi.setClock(DEMO_TIMES.entry), "orlik-husarska")}>S1 · wtorek 18:55</Button>
          <Button variant="outline" className="min-h-12" disabled={action.busy} onClick={() => void changeClock(() => devApi.setClock(DEMO_TIMES.damage), "orlik-husarska")}>S5 · wtorek 20:00</Button>
          <Button asChild variant="outline" className="min-h-12"><Link href="/dev/poczta">S5 · otwórz bilet z poczty</Link></Button>
          <Button variant="outline" className="min-h-12" disabled={action.busy} onClick={() => void changeClock(() => devApi.setClock(DEMO_TIMES.afterWindow), "orlik-husarska")}>S1 · wtorek 20:10</Button>
          <Button variant="outline" className="min-h-12" disabled={action.busy} onClick={() => void changeClock(() => devApi.advanceClock(15))}>S2 · +15 min</Button>
          <Button asChild variant="outline" className="min-h-12"><Link href="/panel/logowanie">S3 · dyrektor</Link></Button>
          <Button variant="outline" className="min-h-12 sm:col-span-2" disabled={action.busy} onClick={() => void wrongPins()}>S6 · 5 złych PIN-ów</Button>
          <Button variant="outline" className="min-h-12" disabled={action.busy} onClick={() => void changeClock(() => devApi.setClock(DEMO_TIMES.beforeLightsOff), "orlik-krasnicka")}>S8 · 21:04</Button>
          <Button variant="outline" className="min-h-12" disabled={action.busy} onClick={() => void changeClock(() => devApi.setClock(DEMO_TIMES.afterLightsOff), "orlik-krasnicka")}>S8 · 21:06</Button>
        </div>
        <p className="text-xs text-muted-foreground">S1: PIN działa od 18:50 do 20:05. S8: światło gaśnie o 21:05.</p>
      </Panel>
    </div>
    <Panel title="Ostatnia operacja">
      <ActionNotice action={action} />
      {!action.busy && !action.message && !action.error && !lastChange && <p className="text-sm text-muted-foreground">Wybierz skrót lub zmień czas.</p>}
      {lastChange && <dl className="grid gap-3 text-sm sm:grid-cols-3">
        <div><dt className="text-muted-foreground">Od</dt><dd><Timestamp value={lastChange.from} /></dd></div>
        <div><dt className="text-muted-foreground">Do</dt><dd><Timestamp value={lastChange.to} /></dd></div>
        <div><dt className="text-muted-foreground">Wykonane zadania</dt><dd className="font-mono">{lastChange.jobsRun}</dd></div>
      </dl>}
      {simulatorLink && <Button asChild className="min-h-11"><Link href={simulatorLink}>Otwórz symulator obiektu →</Link></Button>}
    </Panel>
  </DevPage>;
}
