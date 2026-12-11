"use client";

import { useState } from "react";
import { Lightbulb, LockKeyhole, PhoneCall, UnlockKeyhole, Wifi, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { formatDateRange } from "@/lib/format";
import type { KeypadResponse, SimDevice } from "@/src/contracts/api";
import { devApi } from "./api";
import { useDevAction } from "./hooks";
import { Keypad } from "./Keypad";
import { keypadMessage } from "./logic";
import { ActionNotice, Timestamp } from "./shared";
import { deviceLabel } from "@/lib/device-label";

function BatteryControl({ id, pct, disabled, onSave }: { id: string; pct: number; disabled: boolean; onSave: (pct: number) => void }) {
  const [value, setValue] = useState(pct);
  return <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); onSave(value); }}>
    <div className="flex justify-between gap-2"><Label htmlFor={`battery-${id}`}>Bateria</Label><output htmlFor={`battery-${id}`} className={value < 20 ? "text-sm font-bold text-state-conflict" : "text-sm font-mono"}>{value}%</output></div>
    <input id={`battery-${id}`} type="range" min={0} max={100} step={1} className="h-11 w-full accent-primary" value={value} onChange={(event) => setValue(Number(event.target.value))} disabled={disabled} />
    <Button className="min-h-11 w-full" variant="outline" disabled={disabled || value === pct}>Ustaw baterię na {value}%</Button>
    {pct < 20 && <p className="text-xs text-state-conflict">Niska bateria — próg alertu: poniżej 20%.</p>}
  </form>;
}

export function DeviceCard({ device, reload }: { device: SimDevice; reload: () => void }) {
  const action = useDevAction();
  const [keypadResult, setKeypadResult] = useState<KeypadResponse>();
  const mutate = (operation: () => Promise<void>, message: string) => action.run(async () => {
    await operation(); reload(); return message;
  });
  const enterPin = (pin: string) => action.run(async () => {
    setKeypadResult(undefined);
    const result = await devApi.keypad(device.id, pin);
    setKeypadResult(result);
    reload();
  });

  return <article className="min-w-0 space-y-5 rounded-xl border bg-card p-4 sm:p-5">
    <header className="flex items-start justify-between gap-3">
      <div className="min-w-0"><p className="text-xs text-muted-foreground">{device.kind === "lock" ? "Zamek" : device.kind === "switch" ? "Oświetlenie" : "Domofon"}</p>
        <h2 className="font-heading text-xl font-bold tracking-tight">{deviceLabel(device.name)}</h2><p className="mt-1 break-all font-mono text-xs text-muted-foreground">{device.id}</p></div>
      <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-xs font-medium ${device.online ? "bg-state-ok/10 text-state-ok" : "bg-state-hold/10 text-state-hold"}`}>
        {device.online ? <Wifi className="size-3" aria-hidden /> : <WifiOff className="size-3" aria-hidden />}{device.online ? "Online" : "Offline"}
      </span>
    </header>
    {device.kind === "lock" && <>
      <div className="flex items-center gap-2 rounded-lg bg-muted p-3 text-sm">
        {device.locked === false ? <UnlockKeyhole aria-hidden className="size-5" /> : <LockKeyhole aria-hidden className="size-5" />}
        {device.locked === undefined ? "Stan zamka niedostępny" : device.locked ? "Zamknięty" : "Otwarty"}
      </div>
      {device.keypadLockedUntil && <p className="text-sm text-state-hold">Blokada klawiatury do <Timestamp value={device.keypadLockedUntil} /></p>}
      {device.passageUntil && <div className="space-y-2"><p className="text-sm text-state-ok">Tryb stałego otwarcia do <Timestamp value={device.passageUntil} /> — wejście bez PIN-u.</p><Button disabled={action.busy} onClick={() => void enterPin("passage")}>Wejdź bez PIN-u</Button></div>}
      <Button variant="outline" disabled={action.busy} onClick={() => void mutate(() => devApi.tamper(device.id), "Naruszenie zamka zgłoszone dyspozytorowi.")}>Naruszenie mechaniczne</Button>
      <Keypad id={device.id} disabled={action.busy} onSubmit={enterPin} />
      <div aria-live="polite">{keypadResult && <p className={`rounded-lg p-3 text-sm font-medium ${keypadResult.result === "opened" ? "bg-state-ok/10 text-state-ok" : "bg-state-conflict/10 text-state-conflict"}`}>{keypadResult.result === "opened" ? "✓ " : "✕ "}{keypadMessage(keypadResult, device.keypadLockedUntil)}</p>}</div>
    </>}
    {device.kind === "switch" && <div className={`flex items-center gap-3 rounded-lg p-4 ${device.switchOn ? "bg-state-hold/10 text-state-hold" : "bg-muted"}`}>
      <Lightbulb aria-hidden className="size-7" /><p className="font-medium">{device.switchOn === undefined ? "Stan światła niedostępny" : device.switchOn ? "Światło włączone" : "Światło wyłączone"}</p>
    </div>}
    {device.kind === "intercom" && <Button className="min-h-14 w-full" disabled={action.busy || !device.online} onClick={() => void mutate(() => devApi.intercom(device.id), "Wezwanie wysłane do dyspozytora.")}><PhoneCall aria-hidden />Naciśnij domofon</Button>}
    <Button variant="outline" role="switch" aria-checked={device.online} aria-label={`Połączenie: ${deviceLabel(device.name)}`} className="min-h-11 w-full" disabled={action.busy} onClick={() => void mutate(() => devApi.connectivity(device.id, !device.online), device.online ? "Urządzenie odłączone." : "Urządzenie połączone. Rozpoczęto synchronizację.")}>
      {device.online ? "Odłącz urządzenie (offline)" : "Połącz urządzenie (online)"}
    </Button>
    {device.kind === "lock" && !device.online && <p className="text-xs text-muted-foreground">Zamek nadal sprawdza wgrane kody. Nowe kody i unieważnienia dotrą po powrocie online.</p>}
    {device.batteryPct !== undefined && <BatteryControl key={device.batteryPct} id={device.id} pct={device.batteryPct} disabled={action.busy} onSave={(pct) => void mutate(() => devApi.battery(device.id, pct), `Stan baterii: ${pct}%.`)} />}
    <ActionNotice action={action} />
    {device.kind === "lock" && <section className="space-y-2 border-t pt-4">
      <h3 className="text-sm font-semibold">Wgrane kody ({device.codes?.length ?? 0})</h3>
      <p className="text-xs text-muted-foreground">Referencje i okna ważności. PIN-y dostępne na biletach.</p>
      {device.codes?.length ? <ul className="space-y-2">{device.codes.map((code) => <li key={code.ref} className="rounded-lg bg-muted p-3 text-xs">
        <p className="font-semibold">{code.label}</p><p className="mt-1 break-all font-mono">{code.ref}</p><p className="mt-1">{formatDateRange(code.from, code.to)}</p>
      </li>)}</ul> : <p className="text-sm text-muted-foreground">Brak wgranych kodów.</p>}
    </section>}
  </article>;
}
