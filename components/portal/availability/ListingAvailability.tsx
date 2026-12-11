"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useEffect, useState, type ReactNode } from "react";

import { SeriesBooking } from "@/components/portal/booking/SeriesBooking";
import { AppBar } from "@/components/portal/app-bar/AppBar";
import { DayStrip } from "@/components/portal/day-strip/DayStrip";
import { SlotLegend } from "@/components/portal/listing/SlotLegend";
import { NearbyProbePanel } from "@/components/portal/nearby/NearbyProbePanel";
import { useNearbyProbe } from "@/components/portal/nearby/useNearbyProbe";
import { PortalShell } from "@/components/portal/portal-shell/PortalShell";
import { SlotGrid } from "@/components/portal/slot-grid/SlotGrid";
import { StickyCta } from "@/components/portal/sticky-cta/StickyCta";
import { CTA_CLASS } from "@/components/portal/ui";
import { Button } from "@/components/ui/button";
import { formatDateRange, formatPrice } from "@/lib/format";
import { selectionTotal, toggleSlot } from "@/lib/portal/selection";
import type { DayAvailability, Listing } from "@/lib/portal/types";

interface Props {
  readonly listing: Listing;
  readonly days: readonly DayAvailability[];
  readonly introduction: ReactNode;
  readonly children: ReactNode;
  readonly idempotencyKey: string;
}

export function ListingAvailability({ listing, days, introduction, children, idempotencyKey }: Props) {
  const router = useRouter();
  const [mode, setMode] = useState<"single" | "recurring">("single");
  const [date, setDate] = useState(days[0]?.date ?? "");
  const [selected, setSelected] = useState<readonly string[]>([]);
  const nearby = useNearbyProbe(listing.slug);
  const day = days.find((item) => item.date === date) ?? days[0];
  const stillFree = day?.slots.filter((slot) => selected.includes(slot.id) && slot.state === "free") ?? [];
  // A refresh may take a selected slot away. Require a fresh choice of the whole range.
  const chosen = stillFree.length === selected.length ? stillFree : [];
  const validIds = chosen.map((slot) => slot.id);
  const total = selectionTotal(validIds, day?.slots ?? []);
  const { facility } = listing;

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") startTransition(() => router.refresh());
    };
    refresh();
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [router]);

  const hint = <span aria-live="polite">{chosen.length ? formatDateRange(chosen[0].start, chosen[chosen.length - 1].end) : "Zaznacz godzinę, możesz dobrać sąsiednią"}</span>;
  const cta = chosen.length ? (
    <Button asChild className={CTA_CLASS}>
      <Link prefetch={false} href={`/o/${encodeURIComponent(listing.slug)}/rezerwuj?${new URLSearchParams({ start: chosen[0].start, slots: String(chosen.length) })}`}>Rezerwuj · {formatPrice(total)}</Link>
    </Button>
  ) : <Button disabled className={CTA_CLASS}>Rezerwuj</Button>;

  // Phones: one column, display:contents wrappers keep the original flow. Desktop (lg+): details left, sticky booking card right.
  return (
    <PortalShell tabPage className="lg:grid lg:max-w-6xl lg:grid-cols-[minmax(0,1fr)_27rem] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-12 lg:gap-y-10 lg:px-6 lg:py-6"
      header={<AppBar title="Obiekt" backHref="/szukaj" wide />} footer={
      mode === "single" ? <StickyCta className="bottom-(--portal-nav-height) pb-3 lg:hidden" hint={hint}>{cta}</StickyCta> : undefined
    }>
      <div className="contents lg:col-start-1 lg:row-start-1 lg:flex lg:min-w-0 lg:flex-col lg:gap-6">{introduction}</div>
      <div className="contents lg:sticky lg:top-[calc(var(--portal-header-height)+1.5rem)] lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:flex lg:min-w-0 lg:flex-col lg:gap-5 lg:rounded-2xl lg:border lg:border-border lg:bg-card lg:p-6 lg:shadow-[0_12px_40px_-20px_oklch(0_0_0/0.25)]">
      {listing.bookingTypes.includes("recurring") && <div role="group" aria-label="Rodzaj rezerwacji" className="flex gap-2">
        <Button type="button" variant={mode === "single" ? "default" : "outline"} aria-pressed={mode === "single"} onClick={() => setMode("single")} className="min-h-12 flex-1">Jeden termin</Button>
        <Button type="button" variant={mode === "recurring" ? "default" : "outline"} aria-pressed={mode === "recurring"} onClick={() => setMode("recurring")} className="min-h-12 flex-1">Co tydzień</Button>
      </div>}
      {mode === "recurring" ? <SeriesBooking listing={listing} idempotencyKey={idempotencyKey} /> : <section aria-labelledby="dostepnosc" className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="dostepnosc" className="mk-heading text-xl">Wybierz termin</h2>
          <span className="text-sm text-muted-foreground">maks. {facility.maxSlots * facility.slotMinutes} min</span>
        </div>
        {day ? <>
          <DayStrip dates={days.map((item) => item.date)} value={day.date} onChange={(next) => { setDate(next); setSelected([]); nearby.clear(); }} />
          <p className="text-sm text-muted-foreground">Cena za {facility.slotMinutes} min. Łącz sąsiednie wolne godziny. Zajęta godzina? Stuknij ją, a pokażemy wolne obiekty w pobliżu.</p>
          <div className="[&_li]:min-w-0 [&_li>div>span:last-child]:flex-wrap [&_li>div>span:last-child]:justify-center [&_button]:motion-reduce:transform-none [&_button]:motion-reduce:transition-none">
            <SlotGrid slots={day.slots} selected={validIds} probed={nearby.probe.status === "idle" ? undefined : nearby.probe.slotId}
              onToggle={(id) => { nearby.clear(); setSelected(toggleSlot(validIds, id, day.slots, facility.maxSlots)); }}
              onBlockedSelect={(id) => {
                const slot = day.slots.find((item) => item.id === id);
                if (slot) nearby.select(id, slot.start);
              }} />
          </div>
          <NearbyProbePanel probe={nearby.probe} onClose={nearby.clear} />
          {!day.slots.some((slot) => slot.state === "free") && <p role="status" className="rounded-xl bg-muted p-4 text-sm">Brak wolnych godzin tego dnia. Wybierz inny dzień w kalendarzu.</p>}
          {selected.length > 0 && chosen.length === 0 && <p role="status" className="text-sm text-state-conflict">Wybrany termin nie jest już dostępny. Wybierz ponownie wolną godzinę.</p>}
          <SlotLegend />
        </> : <p>Nie ma jeszcze dostępnych terminów dla tego obiektu.</p>}
        <div className="hidden flex-col gap-2 border-t border-border pt-4 text-center text-sm text-muted-foreground lg:flex">{hint}{cta}</div>
      </section>}
      </div>
      <div className="contents lg:col-start-1 lg:row-start-2 lg:block lg:min-w-0">{children}</div>
    </PortalShell>
  );
}
