"use client";

import { useId } from "react";

import Link from "next/link";
import { RefreshCw, ShieldCheck, TriangleAlert } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDateRange, formatPrice } from "@/lib/format";
import { getFacility } from "@/lib/mock/facilities";
import { S1_RESERVATION } from "@/lib/mock/reservations";
import { bookingHref } from "@/lib/mock/booking";
import { addMinutes } from "@/lib/mock/clock";
import { AppBar } from "../app-bar/AppBar";
import { BookingSummaryCard } from "../booking/BookingSummaryCard";
import { ContactForm } from "../booking/ContactForm";
import { useBooking } from "../booking/use-booking";
import { StickyCta } from "../sticky-cta/StickyCta";
import { CTA_CLASS } from "../ui";
import { screenHref, type ScreenProps } from "../variant";

const facility = getFacility(S1_RESERVATION.facilityId);
const { start, end, price } = S1_RESERVATION;

export function SummaryScreen({ variant }: ScreenProps) {
  const formId = useId();
  const { booking, occurrences, forward } = useBooking();
  const { start, end, price } = booking;
  const facility = getFacility(booking.facilityId);
  const listingHref = bookingHref(screenHref(variant, "ogloszenie"), facility.id);
  return (
    <main className="flex min-h-full flex-col">
      <AppBar title="Podsumowanie" backHref={occurrences.length ? screenHref(variant, "seria") : listingHref} />
      <div className="flex flex-col gap-6 px-4 pt-2 pb-6">
        <BookingSummaryCard facility={facility} start={start} end={end} price={price} />
        {occurrences.length > 0 && (
          <ul aria-label="Terminy serii" className="divide-y divide-border text-sm">
            {occurrences.map((slot) => <li className="py-2" key={slot.start}>{formatDateRange(slot.start, slot.end)}</li>)}
          </ul>
        )}
        <ContactForm id={formId} rulesHref={`${listingHref}#regulamin`} nextHref={forward(screenHref(variant, "bramka"))} />
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <ShieldCheck className="size-4 text-state-ok" aria-hidden /> Termin trzymamy dla Ciebie 15 minut na płatność.
        </p>
      </div>
      <StickyCta hint={<>Do zapłaty <strong className="text-foreground">{formatPrice(price)}</strong></>}>
        <Button type="submit" form={formId} className={CTA_CLASS}>Rezerwuj i zapłać</Button>
      </StickyCta>
    </main>
  );
}

export function SummaryTakenScreen({ variant }: ScreenProps) {
  return (
    <main className="flex min-h-full flex-col">
      <AppBar title="Podsumowanie" backHref={screenHref(variant, "ogloszenie")} />
      <div className="flex flex-col gap-6 px-4 pt-2 pb-6">
        <Alert role="alert" className="border-state-conflict/40 bg-state-conflict/10">
          <TriangleAlert className="text-state-conflict" />
          <AlertTitle className="text-base">Ktoś był szybszy</AlertTitle>
          <AlertDescription className="text-foreground/80">
            Termin wt 15 gru, 19:00–20:00 został właśnie zarezerwowany. Nic nie zapłaciłeś.
          </AlertDescription>
        </Alert>
        <BookingSummaryCard facility={facility} start={start} end={end} price={price} struck />
        <section aria-labelledby="inne" className="flex flex-col gap-2">
          <h2 id="inne" className="mk-heading text-lg">Wolne obok</h2>
          <div className="flex gap-2">
            {[120, 23 * 60, 49 * 60].map((minutes, index) => (
              <Badge key={minutes} asChild variant="secondary" className="h-11 flex-1 rounded-[var(--radius)] text-sm font-semibold text-slot-free">
                <Link href={bookingHref(screenHref(variant, "podsumowanie"), facility.id, addMinutes(start, minutes))}>{["21:00", "śr 18:00", "czw 20:00"][index]}</Link>
              </Badge>
            ))}
          </div>
        </section>
      </div>
      <StickyCta>
        <Button asChild className={CTA_CLASS}>
          <Link href={screenHref(variant, "ogloszenie")}>
            <RefreshCw className="size-5" aria-hidden /> Wróć do kalendarza
          </Link>
        </Button>
      </StickyCta>
    </main>
  );
}
