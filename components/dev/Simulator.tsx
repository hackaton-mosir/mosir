"use client";

import { useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Label } from "@/components/ui/label";
import { devApi } from "./api";
import { DeviceCard } from "./DeviceCard";
import { useDevQuery } from "./hooks";
import { BusinessClock, DevPage, ErrorNotice } from "./shared";

export function Simulator() {
  const params = useSearchParams();
  const router = useRouter();
  const facility = params.get("facility") || undefined;
  const load = useCallback((signal?: AbortSignal) => devApi.devices(facility, signal), [facility]);
  const devices = useDevQuery(load);
  const facilities = useDevQuery(devApi.facilities, 30_000);
  const known = new Map((facilities.data?.items ?? []).map((item) => [item.slug, item.name]));
  for (const device of devices.data?.devices ?? []) {
    if (!known.has(device.facilitySlug)) known.set(device.facilitySlug, device.facilitySlug);
  }
  if (facility && !known.has(facility)) known.set(facility, facility);

  return <DevPage title="Symulator urządzeń" description="Klawiatury, łączność i bateria urządzeń. Stan odświeża się co 2 sekundy; próby wejścia sprawdza serwer.">
    <BusinessClock />
    <div className="max-w-md space-y-2">
      <Label htmlFor="facility">Obiekt</Label>
      <select id="facility" value={facility ?? ""} className="h-12 w-full rounded-lg border border-input bg-background px-3 text-base" onChange={(event) => {
        router.replace(event.target.value ? `/dev/symulator?${new URLSearchParams({ facility: event.target.value })}` : "/dev/symulator");
      }}>
        <option value="">Wszystkie obiekty</option>
        {Array.from(known, ([slug, name]) => <option key={slug} value={slug}>{name}</option>)}
      </select>
    </div>
    <ErrorNotice error={devices.error} retry={devices.reload} />
    <ErrorNotice error={facilities.error} retry={facilities.reload} />
    {devices.loading && <p role="status" className="rounded-xl bg-muted p-6 text-sm">Pobieranie urządzeń…</p>}
    {devices.data?.devices.length === 0 && <p className="rounded-xl border p-6 text-sm text-muted-foreground">Brak urządzeń dla wybranego obiektu.</p>}
    <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
      {devices.data?.devices.filter((device) => !facility || device.facilitySlug === facility).map((device) => <div key={device.id} className="min-w-0 space-y-2">
        {!facility && <p className="px-1 text-xs text-muted-foreground">{known.get(device.facilitySlug)}</p>}
        <DeviceCard device={device} reload={devices.reload} />
      </div>)}
    </div>
  </DevPage>;
}
