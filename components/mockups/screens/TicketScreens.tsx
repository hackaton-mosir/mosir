"use client";

import { Repeat } from "lucide-react";
import { useState } from "react";

import { Card } from "@/components/ui/card";
import { formatDateRange, formatDay, formatPrice } from "@/lib/format";
import { addMinutes, MOCK_NOW } from "@/lib/mock/clock";
import { getFacility } from "@/lib/mock/facilities";
import { SERIES_RESERVATION } from "@/lib/mock/reservations";
import { getSeriesPreview, seriesSummary } from "@/lib/mock/series";
import { AppBar } from "../app-bar/AppBar";
import { useBooking } from "../booking/use-booking";
import { AddToCalendarButton } from "../ticket/AddToCalendarButton";
import { CancelDrawer } from "../ticket/CancelDrawer";
import { EntrySteps } from "../ticket/EntrySteps";
import { Ticket } from "../ticket/Ticket";
import { screenHref, type ScreenProps } from "../variant";

function refundFor(start: string, price: number) {
  return Date.parse(start) - Date.parse(MOCK_NOW) >= 24 * 60 * 60_000 ? price : price / 2;
}

export function TicketScreen({ variant }: ScreenProps) {
  const { booking } = useBooking();
  const [cancelled, setCancelled] = useState(false);
  const facility = getFacility(booking.facilityId);
  const { start, end, price, pin, validFrom, validTo, entryPath } = booking;
  const refund = refundFor(start, price);

  return (
    <main className="flex min-h-full flex-col">
      <AppBar title="Bilet" backHref={screenHref(variant, "moje-rezerwacje")} />
      <div className="flex flex-col gap-6 px-4 pt-2 pb-8">
        {cancelled ? (
          <Card className="gap-2 p-4" role="status">
            <h2 className="mk-heading text-xl">Rezerwacja anulowana</h2>
            <p>{facility.name} · {formatDateRange(start, end)}</p>
            <p>Zlecono zwrot {formatPrice(refund)}. PIN jest nieaktywny.</p>
          </Card>
        ) : (
          <>
            <Ticket facility={facility} pin={pin} validFrom={validFrom} validTo={validTo} price={price} when={formatDateRange(start, end)} />
            <EntrySteps steps={entryPath} />
            <div className="flex flex-col gap-2">
              <AddToCalendarButton name={facility.name} address={facility.address} times={[booking]} />
              <CancelDrawer label="Anuluj rezerwację" what="rezerwację" refund={refund} onConfirm={() => setCancelled(true)} />
            </div>
          </>
        )}
      </div>
    </main>
  );
}

export function SeriesTicketScreen({ variant }: ScreenProps) {
  const { occurrences } = useBooking();
  const [cancelled, setCancelled] = useState<readonly string[]>([]);
  const facility = getFacility(SERIES_RESERVATION.facilityId);
  const slots = occurrences.length ? occurrences : getSeriesPreview().filter((slot) => slot.state === "free");
  const remaining = slots.filter((slot) => !cancelled.includes(slot.start));
  const { total } = seriesSummary(slots);
  const first = remaining[0];

  return (
    <main className="flex min-h-full flex-col">
      <AppBar title="Bilet serii" backHref={screenHref(variant, "moje-rezerwacje")} />
      <div className="flex flex-col gap-6 px-4 pt-2 pb-8">
        {first ? (
          <>
            <Ticket facility={facility} pin={SERIES_RESERVATION.pin}
              validFrom={addMinutes(first.start, -10)} validTo={addMinutes(first.end, 5)}
              price={total} statusLabel="Seria opłacona"
              when={<span className="flex items-center gap-2"><Repeat className="size-5" aria-hidden /> Najbliższy termin: {formatDateRange(first.start, first.end)}</span>}
            />
            <p className="-mt-3 text-sm text-muted-foreground">Ten sam PIN na każdy termin. Działa od 10 min przed do 5 min po zajęciach.</p>
          </>
        ) : <p role="status">Wszystkie terminy zostały anulowane. PIN jest nieaktywny.</p>}
        <section className="flex flex-col gap-2">
          <h2 className="mk-heading text-lg">Terminy</h2>
          <ul className="divide-y divide-border rounded-[var(--radius)] border border-border">
            {slots.map((slot) => (
              <li key={slot.start} className="flex min-h-14 items-center justify-between gap-2 pl-4">
                <span className="font-medium">{formatDateRange(slot.start, slot.end)}</span>
                {cancelled.includes(slot.start) ? <span className="px-3 text-sm text-muted-foreground">Anulowany</span> : (
                  <CancelDrawer label="Anuluj" what={`termin ${formatDay(slot.start)}`} refund={refundFor(slot.start, slot.price)}
                    triggerClassName="h-11 px-4 text-state-conflict" onConfirm={() => setCancelled((current) => [...current, slot.start])} />
                )}
              </li>
            ))}
          </ul>
        </section>
        <AddToCalendarButton name={facility.name} address={facility.address} times={remaining} />
      </div>
    </main>
  );
}
