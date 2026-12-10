"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Clock3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WeekViewSchema, type WeekView } from "@/src/contracts/api";
import { formatCountdown, formatDateRange, formatDay } from "@/lib/format";
import { facilityPath, PanelFacilitiesResponseSchema } from "./api";
import { useResource } from "./use-resource";
import { CancelReservation } from "./cancel-reservation";
import {
  mondayOf,
  onLocalDay,
  shiftDate,
  STATUS_LABELS,
  holdSeconds,
} from "./calendar-values";
import {
  EmptyState,
  ErrorState,
  FacilityHeading,
  FacilityNav,
  LoadingState,
} from "./shared";

function Countdown({
  expiresAt,
  serverNow,
  receivedAt,
}: {
  expiresAt: string;
  serverNow: string;
  receivedAt: number;
}) {
  const [now, setNow] = useState(receivedAt);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = holdSeconds(expiresAt, serverNow, receivedAt, now);
  return (
    <p className="mt-2 flex items-center gap-1.5 font-mono text-xs font-semibold text-state-hold">
      <Clock3 className="size-3.5" aria-hidden />
      {seconds > 0
        ? `Na płatność ${formatCountdown(seconds)}`
        : "Sprawdzamy status płatności…"}
    </p>
  );
}

function DayContents({
  date,
  data,
  receivedAt,
  onCancelled,
}: {
  date: string;
  data: WeekView;
  receivedAt: number;
  onCancelled: () => void;
}) {
  const blocks = data.blocks.filter((item) =>
    onLocalDay(item.start, item.end, date),
  );
  const occurrences = data.occurrences.filter((item) =>
    onLocalDay(item.start, item.end, date),
  );
  const entries = [
    ...blocks.map((item, index) => ({
      kind: "block" as const,
      item,
      id: `block-${index}`,
      start: item.start,
    })),
    ...occurrences.map((item) => ({
      kind: "occurrence" as const,
      item,
      id: item.id,
      start: item.start,
    })),
  ].sort((a, b) => a.start.localeCompare(b.start));
  return (
    <div className="space-y-2">
      {entries.length === 0 && (
        <p className="py-8 text-center text-xs text-muted-foreground">
          Brak wpisów
        </p>
      )}
      {entries.map((entry) =>
        entry.kind === "block" ? (
          <div
            key={entry.id}
            className="space-y-2 rounded-lg border bg-muted p-3 text-sm"
          >
            <p className="font-semibold">
              {entry.item.kind === "school"
                ? "Czas szkoły"
                : "Przerwa serwisowa"}
            </p>
            <p className="text-xs tabular-nums">
              {formatDateRange(entry.item.start, entry.item.end)}
            </p>
            <p className="text-xs text-muted-foreground">
              {entry.item.note || "Obiekt niedostępny dla rezerwacji"}
            </p>
          </div>
        ) : (
          <div
            key={entry.id}
            className={`space-y-2 rounded-lg border p-3 text-sm ${entry.item.status === "conflicted" ? "border-state-conflict/40 bg-state-conflict/5" : entry.item.holdExpiresAt && entry.item.paymentStatus === "pending" ? "border-state-hold/40 bg-state-hold/5" : "bg-background"}`}
          >
            <p className="font-mono font-semibold">
              {entry.item.reservationShortCode}
            </p>
            <p className="text-xs tabular-nums">
              {formatDateRange(entry.item.start, entry.item.end)}
            </p>
            <p className="text-xs font-medium">
              {STATUS_LABELS[entry.item.status] ??
                "Status w trakcie aktualizacji"}
            </p>
            <p className="text-xs text-muted-foreground">
              {STATUS_LABELS[entry.item.paymentStatus] ??
                "Status płatności w trakcie aktualizacji"}
            </p>
            {entry.item.holdExpiresAt &&
              entry.item.paymentStatus === "pending" &&
              ["held", "active"].includes(entry.item.status) && (
                <Countdown
                  key={`${entry.item.holdExpiresAt}-${receivedAt}`}
                  expiresAt={entry.item.holdExpiresAt}
                  serverNow={data.serverNow}
                  receivedAt={receivedAt}
                />
              )}
            {entry.item.cancellable && (
              <CancelReservation item={entry.item} onCancelled={onCancelled} />
            )}
          </div>
        ),
      )}
    </div>
  );
}

function WeekCalendar({
  id,
  initialWeek,
}: {
  id: string;
  initialWeek: string;
}) {
  const [week, setWeek] = useState(initialWeek);
  const [selected, setSelected] = useState(0);
  const days = Array.from({ length: 7 }, (_, index) => shiftDate(week, index));
  const query = new URLSearchParams({ from: week, to: shiftDate(week, 7) });
  const resource = useResource(
    `${facilityPath(id)}/reservations?${query}`,
    WeekViewSchema,
    3000,
  );
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="mk-heading text-xl">
            {formatDay(`${week}T12:00:00Z`)} –{" "}
            {formatDay(`${days[6]}T12:00:00Z`)}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Europe/Warsaw · aktualizacja co 3 sekundy
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            className="size-11"
            aria-label="Poprzedni tydzień"
            onClick={() => setWeek(shiftDate(week, -7))}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <Button
            variant="outline"
            className="h-11"
            onClick={() => setWeek(initialWeek)}
          >
            Bieżący tydzień
          </Button>
          <Button
            variant="outline"
            className="size-11"
            aria-label="Następny tydzień"
            onClick={() => setWeek(shiftDate(week, 7))}
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-2">
          <span className="size-3 rounded-sm border bg-muted" aria-hidden />
          Szkoła / serwis
        </span>
        <span className="flex items-center gap-2">
          <span
            className="size-3 rounded-sm border border-state-hold bg-state-hold/10"
            aria-hidden
          />
          Oczekuje na płatność
        </span>
        <span className="flex items-center gap-2">
          <span
            className="size-3 rounded-sm border border-state-conflict bg-state-conflict/10"
            aria-hidden
          />
          Kolizja
        </span>
      </div>
      {resource.loading && <LoadingState />}
      {resource.error !== undefined && (
        <ErrorState error={resource.error} retry={resource.refresh} />
      )}
      {resource.data && (
        <>
          <div
            role="group"
            aria-label="Wybierz dzień tygodnia"
            className="flex gap-1 overflow-x-auto lg:hidden"
          >
            {days.map((date, index) => (
              <Button
                key={date}
                variant={index === selected ? "default" : "outline"}
                className="h-12 shrink-0"
                aria-pressed={index === selected}
                onClick={() => setSelected(index)}
              >
                {formatDay(`${date}T12:00:00Z`)}
              </Button>
            ))}
          </div>
          <div className="grid gap-3 lg:grid-cols-7">
            {days.map((date, index) => (
              <section
                key={date}
                aria-label={formatDay(`${date}T12:00:00Z`)}
                className={`min-w-0 rounded-xl border p-2 ${index === selected ? "block" : "hidden lg:block"}`}
              >
                <h3 className="mb-3 border-b px-1 pb-3 pt-1 text-sm font-semibold">
                  {formatDay(`${date}T12:00:00Z`)}
                </h3>
                <DayContents
                  date={date}
                  data={resource.data!}
                  receivedAt={resource.receivedAt!}
                  onCancelled={resource.refresh}
                />
              </section>
            ))}
          </div>
          {resource.data.blocks.length === 0 &&
            resource.data.occurrences.length === 0 && (
              <EmptyState>
                W tym tygodniu nie ma blokad ani rezerwacji.
              </EmptyState>
            )}
        </>
      )}
    </>
  );
}

export function ReservationsScreen({ id }: { id: string }) {
  // Fetch the server's business date before choosing the initial week.
  const initial = useResource("/panel/facilities", PanelFacilitiesResponseSchema);
  return (
    <>
      <FacilityHeading id={id} title="Kalendarz rezerwacji" />
      <FacilityNav id={id} active="rezerwacje" />
      {initial.loading && <LoadingState />}
      {initial.error !== undefined && (
        <ErrorState error={initial.error} retry={initial.refresh} />
      )}
      {initial.data && (
        <WeekCalendar id={id} initialWeek={mondayOf(initial.data.serverNow)} />
      )}
    </>
  );
}
