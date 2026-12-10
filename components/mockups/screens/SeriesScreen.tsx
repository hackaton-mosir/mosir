"use client";

import { useState } from "react";
import type { DateRange } from "react-day-picker";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { formatPrice, warsawParts } from "@/lib/format";
import { getFacility } from "@/lib/mock/facilities";
import { DEFAULT_SERIES, SERIES_FACILITY_ID, getSeriesPreview, seriesSummary } from "@/lib/mock/series";
import { AppBar } from "../app-bar/AppBar";
import { ModeSwitch } from "../listing-detail/ModeSwitch";
import { SeriesForm } from "../series-preview/SeriesForm";
import { SeriesPreview } from "../series-preview/SeriesPreview";
import { StickyCta } from "../sticky-cta/StickyCta";
import { CTA_CLASS } from "../ui";
import { screenHref, type ScreenProps } from "../variant";

function dateKey(date: Date | undefined): string {
  if (!date) return "";
  const { year, month, day } = warsawParts(date.toISOString());
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function SeriesScreen({ variant }: ScreenProps) {
  const facility = getFacility(SERIES_FACILITY_ID);
  const [weekdays, setWeekdays] = useState([...DEFAULT_SERIES.weekdays]);
  const [time, setTime] = useState(DEFAULT_SERIES.time);
  const [range, setRange] = useState<DateRange | undefined>({
    from: new Date(`${DEFAULT_SERIES.from}T12:00:00Z`),
    to: new Date(`${DEFAULT_SERIES.to}T12:00:00Z`),
  });
  const from = dateKey(range?.from);
  const to = dateKey(range?.to);
  const occurrences = getSeriesPreview({ from, to, weekdays, time });
  const query = new URLSearchParams({ seria: "1", od: from, do: to, dni: weekdays.join(","), godzina: time });
  const { freeCount, blockedCount, total } = seriesSummary(occurrences);

  return (
    <main className="flex min-h-full flex-col">
      <AppBar title={facility.name} backHref={screenHref(variant, "ogloszenie")} />
      <ModeSwitch mode="weekly" onceHref={screenHref(variant, "ogloszenie")} weeklyHref={screenHref(variant, "seria")} />
      <div className="h-5" />
      <SeriesForm weekdays={weekdays} onWeekdaysChange={setWeekdays} time={time} onTimeChange={setTime} range={range} onRangeChange={setRange} />
      <section aria-labelledby="podglad" className="flex flex-col gap-3 px-4 pt-7 pb-6">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="podglad" className="mk-heading text-xl">Podgląd serii</h2>
          <span className="text-sm text-muted-foreground">{freeCount} wolnych · {blockedCount} zajęte</span>
        </div>
        <p className="text-sm text-muted-foreground">Płacisz tylko za wolne terminy. Zajęte pomijamy automatycznie.</p>
        <SeriesPreview occurrences={occurrences} />
      </section>
      <StickyCta hint={freeCount ? `${freeCount} terminów · ${formatPrice(total)}` : "Wybierz dni z wolnymi terminami"}>
        {freeCount ? (
          <Button asChild className={CTA_CLASS}>
            <Link href={`${screenHref(variant, "podsumowanie")}?${query}`}>Rezerwuj serię · {formatPrice(total)}</Link>
          </Button>
        ) : <Button disabled className={CTA_CLASS}>Rezerwuj serię</Button>}
      </StickyCta>
    </main>
  );
}
