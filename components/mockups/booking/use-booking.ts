"use client";

import { useSearchParams } from "next/navigation";

import { getBooking } from "@/lib/mock/booking";
import { addMinutes } from "@/lib/mock/clock";
import { SERIES_RESERVATION } from "@/lib/mock/reservations";
import { getSeriesPreview, seriesSummary } from "@/lib/mock/series";

export function useBooking() {
  const params = useSearchParams();
  const query = params.toString();
  const expiresAt = Number(params.get("wygasa"));
  const deadline = Number.isSafeInteger(expiresAt) && expiresAt > 0 ? expiresAt : undefined;
  const series = params.has("seria") ? getSeriesPreview({
    from: params.get("od") ?? "",
    to: params.get("do") ?? "",
    weekdays: params.get("dni")?.split(",") ?? [],
    time: params.get("godzina") ?? "",
  }) : [];
  const occurrences = series.filter((slot) => slot.state === "free");
  const single = getBooking(params.get("obiekt"), params.get("start"), params.get("sloty"));
  const first = occurrences[0];
  const booking = first ? {
    ...single,
    ...SERIES_RESERVATION,
    start: first.start,
    end: first.end,
    price: seriesSummary(series).total,
    validFrom: addMinutes(first.start, -10),
    validTo: addMinutes(first.end, 5),
  } : single;

  return { booking, occurrences, deadline, forward: (href: string) => query ? `${href}?${query}` : href };
}
