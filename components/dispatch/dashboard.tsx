"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Battery,
  Lightbulb,
  LockKeyhole,
  UnlockKeyhole,
  PhoneCall,
  Radio,
  Wifi,
  WifiOff,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DispatchOverviewSchema,
  ServiceTasksResponseSchema,
  type DispatchOverview,
} from "@/src/contracts/api";
import { formatDateRange, formatDay, formatTime } from "@/lib/format";
import { command, facilityHref } from "@/components/panel/api";
import { useResource } from "@/components/panel/use-resource";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeading,
} from "@/components/panel/shared";
import { sortedAlerts } from "./feed-values";
import { LiveFeed } from "./feed";
import { PassageForm } from "./passage-form";
import { UnlockForm } from "./unlock-form";
import { ServiceCodeForm } from "./service-code-form";
import { ServiceTasksSection } from "./service-tasks";
import { SimulatedCamera } from "./camera";
import { DispatchKpis } from "./kpis";
import { DamageHistory } from "./damage-history";
import { deviceLabel } from "@/lib/device-label";

type Facility = DispatchOverview["facilities"][number];
const ALERT_LABELS = {
  BRUTE_FORCE: "Wiele nieudanych prób wejścia",
  LOW_BATTERY: "Niska bateria",
  TAMPER: "Naruszenie zamka",
  OFFLINE: "Urządzenie offline",
  DAMAGE: "Zgłoszona szkoda",
};

function BookingLine({
  label,
  booking,
}: {
  label: string;
  booking?: Facility["current"];
}) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      {booking ? (
        <>
          <p className="mt-1 text-sm font-semibold tabular-nums">
            {formatDateRange(booking.start, booking.end)}
          </p>
          <p className="font-mono text-xs text-muted-foreground">
            {booking.shortCode}
          </p>
        </>
      ) : (
        <p className="mt-1 text-sm">Brak rezerwacji</p>
      )}
    </div>
  );
}

function FacilityCard({
  facility,
  refresh,
  serverNow,
}: {
  facility: Facility;
  refresh: () => void;
  serverNow: string;
}) {
  return (
    <Card className="min-w-0 gap-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <h3 className="mk-heading text-xl">
          <Link
            className="hover:underline"
            href={`${facilityHref(facility.slug)}/rezerwacje`}
          >
            {facility.name}
          </Link>
        </h3>
        <span
          className={`flex shrink-0 items-center gap-1.5 text-xs ${facility.light === "on" ? "text-state-hold" : "text-muted-foreground"}`}
        >
          <Lightbulb className="size-4" aria-hidden />
          {facility.light === null
            ? "Brak światła"
            : facility.light === "on"
              ? "Włączone"
              : "Wyłączone"}
        </span>
      </div>
      <SimulatedCamera facility={facility} serverNow={serverNow} />
      <ul className="space-y-3 rounded-lg bg-muted/50 p-3">
        {facility.devices.length === 0 && (
          <li className="text-sm text-muted-foreground">Brak urządzeń</li>
        )}
        {facility.devices.map((device) => (
          <li key={device.id} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="font-medium">{deviceLabel(device.name)}</span>
              <span
                className={`flex shrink-0 items-center gap-1 text-xs ${device.online ? "text-state-ok" : "text-state-conflict"}`}
              >
                {device.online ? (
                  <Wifi className="size-3.5" aria-hidden />
                ) : (
                  <WifiOff className="size-3.5" aria-hidden />
                )}
                {device.online ? "Online" : "Offline"}
              </span>
            </div>
            <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
              {device.locked !== undefined && (
                <span className="flex items-center gap-1">
                  {device.locked ? (
                    <LockKeyhole className="size-3.5" aria-hidden />
                  ) : (
                    <UnlockKeyhole className="size-3.5" aria-hidden />
                  )}
                  {device.locked ? "Zamknięty" : "Otwarty"}
                </span>
              )}
              {device.batteryPct !== undefined && (
                <span
                  className={`flex items-center gap-1 ${device.batteryPct < 20 ? "font-semibold text-state-hold" : ""}`}
                >
                  <Battery className="size-3.5" aria-hidden />
                  {device.batteryPct}%
                  {device.batteryPct < 20 && " · wymień baterię"}
                </span>
              )}
            </div>
            <PassageForm device={device} serverNow={serverNow} refresh={refresh} />
          </li>
        ))}
      </ul>
      <div className="grid grid-cols-2 gap-3">
        <BookingLine label="Teraz" booking={facility.current} />
        <BookingLine label="Następna" booking={facility.next} />
      </div>
      <UnlockForm devices={facility.devices} refresh={refresh} />
      <ServiceCodeForm facility={facility} refresh={refresh} serverNow={serverNow} />
      <DamageHistory slug={facility.slug} />
    </Card>
  );
}

function AlertCard({
  alert,
  name,
  refresh,
}: {
  alert: DispatchOverview["alerts"][number];
  name: string;
  refresh: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  async function act(action: "ack" | "resolve") {
    setBusy(true);
    setError(undefined);
    try {
      await command(
        `/dispatch/alerts/${encodeURIComponent(alert.id)}/${action}`,
        "POST",
      );
      toast.success(action === "ack" ? "Przyjęto alert" : "Zamknięto alert");
      refresh();
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      className={`space-y-3 rounded-xl border p-4 ${alert.severity === "error" ? "border-state-conflict/30 bg-state-conflict/5" : "border-state-hold/30 bg-state-hold/5"}`}
    >
      <div>
        <p
          className={`text-xs font-semibold uppercase ${alert.severity === "error" ? "text-state-conflict" : "text-state-hold"}`}
        >
          {alert.severity === "error" ? "Pilne" : "Ostrzeżenie"} ·{" "}
          {alert.status === "open" ? "Nowe" : "Przyjęte"}
        </p>
        <h3 className="mt-1 text-sm font-semibold">
          {ALERT_LABELS[alert.type]}
        </h3>
        <p className="mt-1 text-xs text-muted-foreground">
          {name} · {deviceLabel(alert.deviceName)}
        </p>
        <time
          className="mt-1 block text-xs text-muted-foreground"
          dateTime={alert.openedAt}
        >
          {formatDay(alert.openedAt)}, {formatTime(alert.openedAt)}
        </time>
      </div>
      <div className="flex flex-wrap gap-2">
        {alert.status === "open" && (
          <Button
            variant="outline"
            className="h-11 flex-1"
            disabled={busy}
            onClick={() => act("ack")}
          >
            Przyjmij
          </Button>
        )}
        <Button
          variant="outline"
          className="h-11 flex-1"
          disabled={busy}
          onClick={() => act("resolve")}
        >
          Rozwiąż
        </Button>
      </div>
      {error !== undefined && <ErrorState error={error} />}
    </div>
  );
}

export function DispatchScreen() {
  const resource = useResource(
    "/dispatch/overview",
    DispatchOverviewSchema,
    3000,
  );
  const tasks = useResource("/dispatch/service-tasks", ServiceTasksResponseSchema, 3000);
  const refresh = () => { resource.refresh(); tasks.refresh(); };
  const data = resource.data;
  return (
    <>
      <PageHeading eyebrow="Nadzór MOSiR" title="Dyspozytor">
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <span className="flex items-center gap-2">
            <Radio className="size-4" aria-hidden />
            Aktualizacja co 3 sekundy
          </span>
          {tasks.data && (
            <a href="#zadania-serwisowe" className="font-medium underline underline-offset-4">
              Zadania do obsłużenia: {tasks.data.tasks.filter(task => task.status === "open" || task.status === "in_progress").length}
            </a>
          )}
          {data && (
            <span>
              Zegar obiektów: {formatDay(data.serverNow)},{" "}
              {formatTime(data.serverNow)}
            </span>
          )}
        </div>
      </PageHeading>
      {resource.loading && <LoadingState />}
      {resource.error !== undefined && (
        <ErrorState error={resource.error} retry={resource.refresh} />
      )}
      {data && <DispatchKpis data={data} />}
      {data?.intercomCalls.map((call) => {
        const facility = data.facilities.find(
          (item) => item.slug === call.facilitySlug,
        );
        return (
          <Card
            key={call.id}
            className="gap-4 border-state-hold/40 bg-state-hold/5 p-5"
          >
            <div className="flex items-center gap-3">
              <PhoneCall className="size-6 text-state-hold" aria-hidden />
              <div>
                <h2 className="mk-heading text-xl">
                  Domofon · {facility?.name ?? call.facilitySlug}
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Wezwanie {formatDay(call.at)}, {formatTime(call.at)}
                </p>
              </div>
            </div>
            {facility && (
              <div className="grid gap-6 md:grid-cols-2">
                <div className="space-y-4">
                  <BookingLine
                    label="Bieżąca rezerwacja"
                    booking={facility.current}
                  />
                  <BookingLine
                    label="Następna rezerwacja"
                    booking={facility.next}
                  />
                </div>
                <UnlockForm
                  devices={facility.devices}
                  refresh={refresh}
                />
              </div>
            )}
          </Card>
        );
      })}
      <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_320px]">
        <section className="min-w-0 space-y-4">
          <div className="flex items-baseline justify-between">
            <h2 className="mk-heading text-2xl">Obiekty</h2>
            {data && (
              <span className="text-sm text-muted-foreground">
                {data.facilities.length} obiektów
              </span>
            )}
          </div>
          {data?.facilities.length === 0 && (
            <EmptyState>Brak obiektów w nadzorze.</EmptyState>
          )}
          <div className="grid items-start gap-4 md:grid-cols-2">
            {data?.facilities.map((facility) => (
              <FacilityCard
                key={facility.slug}
                facility={facility}
                refresh={refresh}
                serverNow={data.serverNow}
              />
            ))}
          </div>
        </section>
        <aside className="space-y-4">
          <h2 className="mk-heading text-2xl">
            Alerty{" "}
            {data && (
              <span className="text-muted-foreground">
                {data.alerts.length}
              </span>
            )}
          </h2>
          {data?.alerts.length === 0 && (
            <EmptyState>Brak otwartych alertów.</EmptyState>
          )}
          {data &&
            sortedAlerts(data.alerts).map((alert) => (
              <AlertCard
                key={`${alert.id}-${alert.status}`}
                alert={alert}
                name={
                  data.facilities.find((f) => f.slug === alert.facilitySlug)
                    ?.name ?? alert.facilitySlug
                }
                refresh={refresh}
              />
            ))}
        </aside>
      </div>
      {tasks.loading && <LoadingState />}
      {tasks.error !== undefined && <ErrorState error={tasks.error} retry={tasks.refresh} />}
      {tasks.data && <ServiceTasksSection data={tasks.data} refresh={refresh} />}
      <section className="border-t pt-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="mk-heading text-2xl">Na żywo</h2>
          <p className="text-xs text-muted-foreground">Ostatnie 200 zdarzeń</p>
        </div>
        <LiveFeed path="/dispatch/feed" />
      </section>
    </>
  );
}
