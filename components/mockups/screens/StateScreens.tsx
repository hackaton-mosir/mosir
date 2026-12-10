"use client";

import Link from "next/link";
import { CalendarX2, School, TimerOff } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatPrice } from "@/lib/format";
import { bookingHref } from "@/lib/mock/booking";
import { getFacility } from "@/lib/mock/facilities";
import { S3_ALTERNATIVES, S3_CONFLICT, S3_RESERVATION } from "@/lib/mock/reservations";
import { warsaw } from "@/lib/mock/clock";
import { AlternativeSlots } from "../alternatives/AlternativeSlots";
import { AppBar } from "../app-bar/AppBar";
import { useBooking } from "../booking/use-booking";
import { BookingSummaryCard } from "../booking/BookingSummaryCard";
import { StickyCta } from "../sticky-cta/StickyCta";
import { CancelDrawer } from "../ticket/CancelDrawer";
import { CTA_CLASS } from "../ui";
import { screenHref, type ScreenProps } from "../variant";

function StateHero({ icon, tone, badge, title, children }: { icon: ReactNode; tone: string; badge: string; title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3">
      <span className={`flex size-16 items-center justify-center rounded-full ${tone}`}>{icon}</span>
      <Badge variant="outline" className="h-7 px-3">{badge}</Badge>
      <h1 className="mk-heading text-3xl">{title}</h1>
      <div className="text-muted-foreground">{children}</div>
    </div>
  );
}

export function ExpiredScreen({ variant }: ScreenProps) {
  const { booking: r } = useBooking();
  const alternatives = [
    { start: warsaw("2026-12-15", "21:00"), end: warsaw("2026-12-15", "22:00"), price: 120 },
    { start: warsaw("2026-12-16", "18:00"), end: warsaw("2026-12-16", "19:00"), price: 120 },
    { start: warsaw("2026-12-17", "20:00"), end: warsaw("2026-12-17", "21:00"), price: 120 },
  ];
  return (
    <main className="flex min-h-full flex-col">
      <AppBar backHref={screenHref(variant, "start")} />
      <div className="flex flex-col gap-6 px-4 pb-8">
        <StateHero icon={<TimerOff className="size-8 text-muted-foreground" aria-hidden />} tone="bg-muted" badge="Wygasła" title="Termin wrócił do puli">
          Płatność nie dotarła w ciągu 15 minut, więc zwolniliśmy termin. Nic nie zostało pobrane.
        </StateHero>
        <BookingSummaryCard facility={getFacility(r.facilityId)} start={r.start} end={r.end} price={r.price} struck />
        <AlternativeSlots title="Wolne w tym samym miejscu" alternatives={alternatives} facilityId="orlik-husarska" href={screenHref(variant, "podsumowanie")} />
      </div>
    </main>
  );
}

export function ConflictScreen({ variant }: ScreenProps) {
  const r = S3_RESERVATION;
  return (
    <main className="flex min-h-full flex-col">
      <AppBar backHref={screenHref(variant, "moje-rezerwacje")} />
      <div className="flex flex-col gap-6 px-4 pb-6">
        <StateHero icon={<School className="size-8 text-state-conflict" aria-hidden />} tone="bg-state-conflict/12" badge="Konflikt ze szkołą" title={`${S3_CONFLICT.title} ${S3_CONFLICT.window}`}>
          {S3_CONFLICT.message}
        </StateHero>
        <BookingSummaryCard facility={getFacility(r.facilityId)} start={r.start} end={r.end} price={r.price} struck />
        <AlternativeSlots title="Wybierz inny termin bez dopłaty" alternatives={S3_ALTERNATIVES} facilityId={r.facilityId} href={screenHref(variant, "bilet")} />
      </div>
      <StickyCta hint="Albo oddamy całą kwotę">
        <Button asChild className={CTA_CLASS}>
          <Link href={bookingHref(screenHref(variant, "ogloszenie"), r.facilityId)}>
            <CalendarX2 className="size-5" aria-hidden /> Wybierz inny termin
          </Link>
        </Button>
        <CancelDrawer label={`Zwróć pieniądze · ${formatPrice(r.price)}`} what="rezerwację" refund={r.price} />
      </StickyCta>
    </main>
  );
}
