"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { CalendarClock, MapPin, SearchX } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { bookingHref } from "@/lib/mock/booking";
import { findListings, readFilters, searchHref, SEARCH_DATES, type SearchFilters } from "@/lib/mock/search";
import { formatDay } from "@/lib/format";
import { warsaw } from "@/lib/mock/clock";
import { AppBar } from "../app-bar/AppBar";
import { BottomNav } from "../bottom-nav/BottomNav";
import { FiltersDrawer } from "../filters/FiltersDrawer";
import { ListingCard } from "../listing-card/ListingCard";
import { CTA_SECONDARY_CLASS } from "../ui";
import { screenHref, type ScreenProps } from "../variant";

function QuerySummary({ text, href }: { text: string; href: string }) {
  return (
    <Link href={href} aria-label={`Zmień wyszukiwanie: ${text}`} className="mx-4 flex min-h-12 items-center gap-2 rounded-full bg-secondary px-4 text-sm font-medium">
      <CalendarClock className="size-4" aria-hidden /> {text}
    </Link>
  );
}

function Toolbar({ filters, onApply, order, onSort }: { filters: SearchFilters; onApply: (value: SearchFilters) => void; order: string; onSort: (value: string) => void }) {
  return (
    <div className="flex items-center gap-2 px-4">
      <FiltersDrawer filters={filters} onApply={onApply} />
      <Select value={order} onValueChange={onSort}>
        <SelectTrigger className="h-11! flex-1 rounded-full" aria-label="Sortowanie">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="najblizej">Najbliżej z wolnym</SelectItem>
          <SelectItem value="najtaniej">Najtaniej</SelectItem>
          <SelectItem value="najwczesniej">Najwcześniej</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}

export function ResultsScreen({ variant }: ScreenProps) {
  const params = useSearchParams();
  const router = useRouter();
  const [order, setOrder] = useState("najblizej");
  const filters = readFilters(params);
  const listings = findListings(filters, order);
  const href = screenHref(variant, "wyniki");
  const when = filters.date === SEARCH_DATES[0] ? "Od dziś" : filters.date === "weekend" ? "Weekend"
    : SEARCH_DATES.includes(filters.date) ? `Od ${formatDay(warsaw(filters.date, "12:00"))}` : "Dowolny dzień";
  const summary = [when, filters.time && `od ${filters.time}`, filters.query || filters.type || "W pobliżu"].filter(Boolean).join(" · ");
  return (
    <main className="flex min-h-full flex-col">
      <AppBar title="Wyniki" backHref={screenHref(variant, "start")} />
      <div className="flex flex-col gap-3 pb-2">
        <QuerySummary text={summary} href={screenHref(variant, "start")} />
        <Toolbar filters={filters} onApply={(next) => router.push(searchHref(href, next))} order={order} onSort={setOrder} />
        <p className="px-4 text-sm text-muted-foreground" aria-live="polite">
          <strong className="text-foreground">{listings.length}</strong> · wyniki z wolnym terminem
        </p>
      </div>
      <ul className="flex flex-col gap-4 px-4 pt-2 pb-6">
        {listings.map((l) => (
          <li key={l.facilityId}>
            <ListingCard variant={variant} listing={l} />
          </li>
        ))}
      </ul>
      {listings.length === 0 && <div className="flex flex-1 flex-col items-center gap-3 px-6 py-10 text-center">
        <SearchX className="size-10 text-muted-foreground" aria-hidden />
        <h2 className="mk-heading text-2xl">Brak wolnych terminów</h2>
        <Button asChild variant="outline" className={CTA_SECONDARY_CLASS}><Link href={href}>Poluzuj filtry</Link></Button>
      </div>}
      <BottomNav variant={variant} active="wyniki" />
    </main>
  );
}

export function ResultsEmptyScreen({ variant }: ScreenProps) {
  const router = useRouter();
  const href = screenHref(variant, "wyniki");
  const filters = { ...readFilters(new URLSearchParams()), date: SEARCH_DATES[1], type: "Orlik" };
  return (
    <main className="flex min-h-full flex-col">
      <AppBar title="Wyniki" backHref={screenHref(variant, "start")} />
      <div className="flex flex-col gap-3">
        <QuerySummary text="Jutro, po 18:00 · Orlik" href={screenHref(variant, "start")} />
        <div className="px-4"><FiltersDrawer filters={filters} onApply={(next) => router.push(searchHref(href, next))} /></div>
      </div>
      <section className="flex flex-1 flex-col items-center gap-4 px-6 pt-12 text-center" aria-live="polite">
        <span className="flex size-20 items-center justify-center rounded-full bg-secondary">
          <SearchX className="size-9 text-muted-foreground" aria-hidden />
        </span>
        <h2 className="mk-heading text-2xl">Jutro po 18:00 brak wolnych Orlików</h2>
        <p className="text-muted-foreground">Wszystkie boiska są zajęte albo mają zajęcia szkolne.</p>
        <Card className="mk-surface w-full gap-1 p-4 text-left">
          <span className="text-xs font-semibold tracking-wide text-slot-free uppercase">Najbliższy wolny</span>
          <span className="text-lg font-bold">czwartek 19:00 · Orlik Kraśnicka</span>
          <span className="flex items-center gap-1 text-sm text-muted-foreground">
            <MapPin className="size-4" aria-hidden /> 1,2 km · 90 zł
          </span>
          <Button asChild className="mt-3 h-12 rounded-[var(--radius)] text-base font-semibold">
            <Link href={bookingHref(screenHref(variant, "podsumowanie"), "orlik-krasnicka", warsaw(SEARCH_DATES[2], "19:00"))}>Zobacz termin</Link>
          </Button>
        </Card>
        <Button asChild variant="outline" className={CTA_SECONDARY_CLASS}>
          <Link href={screenHref(variant, "wyniki")}>Poluzuj filtry</Link>
        </Button>
      </section>
      <div className="h-8" />
      <BottomNav variant={variant} active="wyniki" />
    </main>
  );
}
