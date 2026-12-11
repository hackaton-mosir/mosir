"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { command } from "@/components/panel/api";
import { ErrorState } from "@/components/panel/shared";
import { formatDay, formatTime } from "@/lib/format";
import type { DispatchOverview } from "@/src/contracts/api";

type Device = DispatchOverview["facilities"][number]["devices"][number];
export function PassageForm({ device, serverNow, refresh }: { device: Device; serverNow: string; refresh: () => void }) {
  const id = useId();
  const [reason, setReason] = useState("");
  const [minutes, setMinutes] = useState(120);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const active = !!device.passageUntil && device.passageUntil > serverNow;
  if (device.kind !== "lock") return null;
  const end = new Date(+new Date(serverNow) + (Number.isFinite(minutes) ? Math.min(720, Math.max(1, minutes)) : 120) * 60_000).toISOString();
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !device.online) return;
    setBusy(true); setError(undefined);
    try {
      await command(`/dispatch/devices/${encodeURIComponent(device.id)}/passage`, "POST", { reason, until: active ? null : end });
      setReason(""); refresh();
    } catch (error) { setError(error); }
    finally { setBusy(false); }
  }
  return <form className="space-y-2 border-t pt-2" onSubmit={submit}>
    {active && <p className="text-xs font-semibold text-state-ok">Tryb stałego otwarcia do {formatDay(device.passageUntil!)} {formatTime(device.passageUntil!)}</p>}
    <label htmlFor={`${id}-reason`} className="block text-xs">Powód {active ? "zakończenia" : "stałego otwarcia"}</label>
    <Input id={`${id}-reason`} value={reason} onChange={event => setReason(event.target.value)} required maxLength={1000} placeholder="Np. lekcje WF lub turniej" disabled={busy} />
    {!active && <>
      <label htmlFor={`${id}-minutes`} className="block text-xs">Zakończ za (minuty, maks. 720)</label>
      <Input id={`${id}-minutes`} type="number" min={1} max={720} step={1} required value={minutes} onChange={event => setMinutes(Number(event.target.value))} disabled={busy} />
      <p className="text-xs text-muted-foreground">Koniec: {formatDay(end)} {formatTime(end)} · czas systemu</p>
    </>}
    <Button size="sm" variant="outline" disabled={busy || !device.online}>{busy ? "Zapisywanie…" : active ? "Zakończ stałe otwarcie" : "Włącz stałe otwarcie"}</Button>
    {!device.online && <p className="text-xs text-state-hold">Zmiana trybu wymaga połączenia z zamkiem.</p>}
    {error !== undefined && <ErrorState error={error} />}
  </form>;
}
