"use client";

import { Clock3, LockKeyhole, LockKeyholeOpen } from "lucide-react";
import { useId, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { formatDateRange, formatDay, formatTime } from "@/lib/format";
import { addMinutes, MOCK_NOW, warsaw } from "@/lib/mock/clock";
import { acceptsPin } from "@/lib/mock/lock-access";
import { LOCKS } from "@/lib/mock/locks";
import type { EngineEvent, Lock } from "@/lib/mock/types";
import { LockKeypad } from "../lock-keypad/LockKeypad";
import { PanelShell } from "../panel/PanelShell";
import type { ScreenProps } from "../variant";

const DEMO_TIME = warsaw("2026-12-15", "18:55");

function SimulatedLock({ lock, now, onEvent }: { lock: Lock; now: string; onEvent: (text: string, severity: EngineEvent["severity"]) => void }) {
  const onlineId = useId();
  const [unlocked, setUnlocked] = useState(lock.state === "unlocked");
  const [online, setOnline] = useState(lock.online);
  const [message, setMessage] = useState("");

  function tryPin(pin: string) {
    const accepted = acceptsPin(lock.codes, pin, now);
    const text = accepted ? "Zamek otwarty" : "PIN jest nieprawidłowy lub poza oknem ważności";
    if (accepted) setUnlocked(true);
    setMessage(text);
    onEvent(`${lock.name} · ${text}`, accepted ? "success" : "warning");
  }

  return (
    <Card className="mk-surface gap-3 p-4">
      <div className="flex items-center gap-2">
        {unlocked ? <LockKeyholeOpen className="size-5 text-state-ok" aria-hidden /> : <LockKeyhole className="size-5" aria-hidden />}
        <strong className="flex-1">{unlocked ? "Otwarty" : "Zamknięty"}</strong>
        <Label htmlFor={onlineId} className="min-h-11">{online ? "Online" : "Offline"}</Label>
        <Switch id={onlineId} checked={online} onCheckedChange={(connected) => {
          setOnline(connected);
          onEvent(`${lock.name} · ${connected ? "online" : "offline"}`, connected ? "info" : "warning");
        }} />
      </div>
      <LockKeypad onSubmit={tryPin} disabled={unlocked} />
      {unlocked && <Button variant="outline" className="h-11" onClick={() => {
        setUnlocked(false);
        setMessage("Zamek zamknięty");
        onEvent(`${lock.name} · zamek zamknięty`, "info");
      }}>Zamknij zamek</Button>}
      <p role="status" className="text-sm">{message}</p>
      <div className="border-t border-border pt-3">
        <h2 className="mb-2 font-semibold">Wgrane kody</h2>
        {lock.codes.length === 0 && <p className="text-sm text-muted-foreground">Brak wgranych kodów.</p>}
        <ul className="flex flex-col gap-2">
          {lock.codes.map((code) => (
            <li key={code.pin} className="flex items-start gap-2 text-sm">
              <Badge variant="secondary" className="font-mono">{code.pin}</Badge>
              <span>{formatDateRange(code.from, code.to)} <small className="block text-muted-foreground">{code.label}</small></span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

export function SimulatorScreen({ variant }: ScreenProps) {
  const lockId = useId();
  const [now, setNow] = useState(MOCK_NOW);
  const [selected, setSelected] = useState(LOCKS[0].id);
  const [events, setEvents] = useState<readonly EngineEvent[]>([]);

  function log(text: string, severity: EngineEvent["severity"], at = now) {
    setEvents((current) => [{ id: String(current.length), at, severity, text }, ...current]);
  }

  function moveClock(next: string) {
    setNow(next);
    log("Przestawiono zegar silnika", "info", next);
  }

  return (
    <PanelShell variant={variant} active="symulator" title="Symulator urządzeń">
      <div className="flex flex-col gap-4 px-4 py-5">
        <Card className="mk-surface gap-3 p-4">
          <div className="flex items-center gap-3">
            <Clock3 className="size-6" aria-hidden />
            <div className="flex flex-col">
              <span className="text-sm text-muted-foreground">Zegar silnika · {formatDay(now)}</span>
              <time dateTime={now} className="mk-heading text-3xl tabular-nums">{formatTime(now)}</time>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Button className="h-11" variant="secondary" onClick={() => moveClock(addMinutes(now, 15))}>+15 min</Button>
            <Button className="h-11" variant="secondary" onClick={() => moveClock(addMinutes(now, 60))}>+1 h</Button>
            <Button className="h-11" variant="secondary" onClick={() => moveClock(DEMO_TIME)}>18:55</Button>
          </div>
        </Card>
        <div className="flex flex-col gap-2">
          <Label htmlFor={lockId}>Zamek</Label>
          <Select value={selected} onValueChange={setSelected}>
            <SelectTrigger id={lockId} className="h-11! w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {LOCKS.map((lock) => <SelectItem key={lock.id} value={lock.id}>{lock.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {LOCKS.map((lock) => (
          <div key={lock.id} hidden={lock.id !== selected}><SimulatedLock lock={lock} now={now} onEvent={log} /></div>
        ))}
        <section>
          <h2 className="mk-heading mb-2 text-xl">Log zdarzeń</h2>
          {events.length === 0 && <p className="text-sm text-muted-foreground">Zdarzenia pojawią się po użyciu symulatora.</p>}
          <ol className="divide-y divide-border" aria-live="polite">
            {events.slice(0, 10).map((event) => (
              <li key={event.id} className="flex gap-3 py-2 text-sm">
                <time dateTime={event.at} className="text-muted-foreground">{formatTime(event.at)}</time>
                <span className={event.severity === "warning" ? "text-state-conflict" : undefined}>{event.text}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </PanelShell>
  );
}
