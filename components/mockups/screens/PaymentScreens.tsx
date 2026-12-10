"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CreditCard, FlaskConical, Hourglass } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatPrice } from "@/lib/format";
import { getFacility } from "@/lib/mock/facilities";
import { HOLD_SECONDS_LEFT, HOLD_SECONDS_TOTAL } from "@/lib/mock/reservations";
import { AppBar } from "../app-bar/AppBar";
import { BookingSummaryCard } from "../booking/BookingSummaryCard";
import { useBooking } from "../booking/use-booking";
import { HoldCountdown } from "../hold-countdown/HoldCountdown";
import { StickyCta } from "../sticky-cta/StickyCta";
import { CTA_CLASS, CTA_SECONDARY_CLASS } from "../ui";
import { screenHref, type ScreenProps } from "../variant";

/** Testowa bramka płatności — celowo neutralna, wyraźnie oznaczona. */
export function GatewayScreen({ variant }: ScreenProps) {
  const router = useRouter();
  const { booking: reservation, occurrences, deadline, forward } = useBooking();
  const facility = getFacility(reservation.facilityId);
  const expiredHref = forward(screenHref(variant, "rezerwacja-wygasla"));

  useEffect(() => {
    if (!deadline) return;
    const remaining = Math.min(HOLD_SECONDS_TOTAL * 1000, Math.max(0, deadline - Date.now()));
    const timeout = setTimeout(() => router.replace(expiredHref), remaining);
    return () => clearTimeout(timeout);
  }, [deadline, expiredHref, router]);

  return (
    <main className="flex min-h-full flex-col bg-muted">
      <div className="flex items-center justify-center gap-2 bg-state-hold px-4 py-2 text-sm font-bold text-background">
        <FlaskConical className="size-4" aria-hidden /> Bramka testowa — pieniądze nie są pobierane
      </div>
      <div className="flex flex-1 flex-col gap-5 px-4 pt-8">
        <Card className="items-center gap-2 p-6 text-center">
          <CreditCard className="size-8 text-muted-foreground" aria-hidden />
          <span className="text-sm text-muted-foreground">Kwota</span>
          <span className="mk-heading text-5xl">{formatPrice(reservation.price)}</span>
          <span className="text-sm">Tytuł: <strong>Rezerwacja {reservation.token} · {facility.name}</strong></span>
          <span className="text-xs text-muted-foreground">Odbiorca: MOSiR Lublin</span>
        </Card>
        <p className="text-center text-sm text-muted-foreground">Wybierz wynik płatności, żeby zobaczyć każdy stan rezerwacji.</p>
        <div className="flex flex-col gap-2">
          <Button asChild className={CTA_CLASS}>
            <Link href={forward(screenHref(variant, occurrences.length ? "bilet-seria" : "bilet"))}>Zapłać</Link>
          </Button>
          <Button asChild variant="outline" className={CTA_SECONDARY_CLASS}>
            <Link href={forward(screenHref(variant, "rezerwacja-hold"))}>Odrzuć płatność</Link>
          </Button>
          <Button asChild variant="ghost" className={CTA_SECONDARY_CLASS}>
            <Link href={forward(screenHref(variant, "rezerwacja-wygasla"))}>Nic nie rób (hold wygaśnie)</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}

export function HoldScreen({ variant }: ScreenProps) {
  const router = useRouter();
  const { booking: reservation, deadline, forward } = useBooking();
  const facility = getFacility(reservation.facilityId);
  const expiredHref = forward(screenHref(variant, "rezerwacja-wygasla"));
  return (
    <main className="flex min-h-full flex-col">
      <AppBar title="Twoja rezerwacja" backHref={forward(screenHref(variant, "podsumowanie"))} />
      <div className="flex flex-col gap-6 px-4 pt-2 pb-6">
        <Badge className="h-8 gap-1.5 self-start bg-state-hold/15 px-3 text-sm text-state-hold">
          <Hourglass aria-hidden /> Czeka na płatność
        </Badge>
        <HoldCountdown secondsLeft={deadline ? HOLD_SECONDS_TOTAL : HOLD_SECONDS_LEFT} totalSeconds={HOLD_SECONDS_TOTAL} deadline={deadline} onExpire={() => router.replace(expiredHref)} />
        <p className="text-center text-muted-foreground">
          Płatność nie doszła do skutku. Spróbuj jeszcze raz — po upływie czasu termin wróci do puli.
        </p>
        <BookingSummaryCard facility={facility} start={reservation.start} end={reservation.end} price={reservation.price} />
      </div>
      <StickyCta>
        <Button asChild className={CTA_CLASS}>
          <Link href={forward(screenHref(variant, "bramka"))}>Zapłać {formatPrice(reservation.price)}</Link>
        </Button>
      </StickyCta>
    </main>
  );
}
