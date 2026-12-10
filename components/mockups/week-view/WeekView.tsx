"use client";

import { ChevronRight, School } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { addDays, warsaw } from "@/lib/mock/clock";
import { formatDay, formatTimeRange } from "@/lib/format";
import { HELD_RESERVATION, S1_RESERVATION } from "@/lib/mock/reservations";
import type { Reservation } from "@/lib/mock/types";
import { DayStrip } from "../day-strip/DayStrip";
import { ReservationSheet } from "./ReservationSheet";

const MONDAY = "2026-12-14";
const DAYS = Array.from({ length: 7 }, (_, index) => addDays(MONDAY, index));
const RESERVATIONS: readonly Reservation[] = [
  S1_RESERVATION,
  { ...HELD_RESERVATION, id: "res-hold", token: "p2L8", start: warsaw(DAYS[1], "21:00"), end: warsaw(DAYS[1], "22:00") },
];

export function WeekView() {
  const [date, setDate] = useState(DAYS[1]);
  const [cancellations, setCancellations] = useState<Readonly<Record<string, string>>>({});
  const reservations = RESERVATIONS.filter((reservation) => formatDay(reservation.start) === formatDay(warsaw(date, "12:00")));
  const schoolDay = DAYS.indexOf(date) < 5;

  return (
    <section aria-label="Kalendarz rezerwacji" className="flex flex-col gap-4 px-4 py-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="mk-heading text-xl">Tydzień 14–20 gru</h2>
        <span className="text-sm text-muted-foreground">{formatDay(warsaw(date, "12:00"))}</span>
      </div>
      <DayStrip dates={DAYS} value={date} onChange={setDate} />
      {schoolDay && (
        <Card className="flex-row items-center gap-3 border-slot-school/30 bg-slot-school/10 p-4">
          <School className="size-5 shrink-0 text-slot-school" aria-hidden />
          <div className="flex flex-col">
            <strong>Zajęcia szkolne</strong>
            <span className="text-sm text-muted-foreground">08:00–15:00</span>
          </div>
        </Card>
      )}
      {reservations.map((reservation) => {
        const cancellation = cancellations[reservation.id];
        const held = reservation.status === "held";
        return (
          <ReservationSheet
            key={reservation.id}
            reservation={reservation}
            cancellation={cancellation}
            onCancel={(reason) => setCancellations((current) => ({ ...current, [reservation.id]: reason }))}
            trigger={
              <Button variant="outline" className="mk-surface h-auto min-h-16 w-full justify-start gap-2 whitespace-normal px-3 text-left">
                <span className="flex-1">{formatTimeRange(reservation.start, reservation.end)}</span>
                {cancellation ? <Badge variant="secondary">Anulowana</Badge> : held
                  ? <Badge className="bg-state-hold/15 text-state-hold">Hold</Badge>
                  : <Badge className="bg-state-ok/15 text-state-ok">Opłacona</Badge>}
                <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
              </Button>
            }
          />
        );
      })}
      {reservations.length === 0 && <p className="py-2 text-sm text-muted-foreground">Brak rezerwacji tego dnia.</p>}
    </section>
  );
}
