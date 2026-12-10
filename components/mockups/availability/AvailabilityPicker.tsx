"use client";

import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { formatDay, formatPrice, formatTimeRange } from "@/lib/format";
import { bookingHref } from "@/lib/mock/booking";
import { toggleSlot, selectionTotal } from "@/lib/mock/selection";
import type { DayAvailability } from "@/lib/mock/types";
import { DayStrip } from "../day-strip/DayStrip";
import { SlotGrid } from "../slot-grid/SlotGrid";
import { StickyCta } from "../sticky-cta/StickyCta";
import { CTA_CLASS } from "../ui";

interface AvailabilityPickerProps {
  readonly facilityId: string;
  readonly slotMinutes: number;
  readonly days: readonly DayAvailability[];
  readonly maxSlots: number;
  readonly initialSelected: readonly string[];
  readonly reserveHref: string;
  readonly legend: React.ReactNode;
  /** Treść między siatką a przyklejonym CTA (np. regulamin). */
  readonly children?: React.ReactNode;
}

export function AvailabilityPicker({ facilityId, slotMinutes, days, maxSlots, initialSelected, reserveHref, legend, children }: AvailabilityPickerProps) {
  const [date, setDate] = useState(days[0].date);
  const [selected, setSelected] = useState<readonly string[]>(initialSelected);
  const day = days.find((d) => d.date === date) ?? days[0];
  const chosen = day.slots.filter((s) => selected.includes(s.id));
  const total = selectionTotal(selected, day.slots);

  const changeDay = (next: string) => {
    setDate(next);
    setSelected([]);
  };

  return (
    <>
      <section className="flex flex-col gap-3 px-4" aria-labelledby="dostepnosc">
        <div className="flex items-baseline justify-between">
          <h2 id="dostepnosc" className="mk-heading text-xl">Wybierz termin</h2>
          <span className="text-sm text-muted-foreground">maks. {maxSlots * slotMinutes} min</span>
        </div>
        <DayStrip dates={days.map((d) => d.date)} value={date} onChange={changeDay} />
        <SlotGrid slots={day.slots} selected={selected} onToggle={(id) => setSelected(toggleSlot(selected, id, day.slots, maxSlots))} />
        {legend}
      </section>
      {children}
      <div className="h-6" />
      <StickyCta
        hint={
          chosen.length > 0
            ? `${formatDay(chosen[0].start)}, ${formatTimeRange(chosen[0].start, chosen[chosen.length - 1].end)}`
            : "Zaznacz godzinę, możesz dobrać sąsiednią"
        }
      >
        {chosen.length > 0 ? (
          <Button asChild className={CTA_CLASS}>
            <Link href={bookingHref(reserveHref, facilityId, chosen[0].start, chosen.length)}>Rezerwuj · {formatPrice(total)}</Link>
          </Button>
        ) : (
          <Button className={CTA_CLASS} disabled>
            Rezerwuj
          </Button>
        )}
      </StickyCta>
    </>
  );
}
