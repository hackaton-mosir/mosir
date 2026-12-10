import { addDays, addMinutes, warsaw } from "./clock";
import type { SeriesOccurrence } from "./types";

export const SERIES_FACILITY_ID = "sala-husarska";
export const SERIES_FROM = "2026-12-15";
export const SERIES_TO = "2027-01-28";
export const SERIES_WEEKDAYS = ["wt", "czw"] as const;
export const SERIES_TIME = { start: "18:00", end: "19:30" } as const;
const SERIES_PRICE = 130;

const EXCEPTIONS: Readonly<Record<string, Pick<SeriesOccurrence, "state" | "reason">>> = {
  "2026-12-17": { state: "school", reason: "Zajęcia szkolne — jasełka" },
  "2027-01-07": { state: "taken", reason: "Inna rezerwacja" },
  "2027-01-14": { state: "school", reason: "Zajęcia szkolne — zebranie z rodzicami" },
};

const WEEKDAY_KEYS = ["nd", "pn", "wt", "śr", "czw", "pt", "sb"] as const;
export const SERIES_START_TIMES = ["16:30", "18:00", "19:30"] as const;
export const DEFAULT_SERIES = { from: SERIES_FROM, to: SERIES_TO, weekdays: SERIES_WEEKDAYS as readonly string[], time: SERIES_TIME.start as string };

export function getSeriesPreview({ from, to, weekdays, time } = DEFAULT_SERIES): readonly SeriesOccurrence[] {
  const validDate = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
  if (!validDate(from) || !validDate(to) || from < SERIES_FROM || to > SERIES_TO || from > to || !SERIES_START_TIMES.some((start) => start === time)) return [];

  const occurrences: SeriesOccurrence[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
    if (!weekdays.includes(WEEKDAY_KEYS[weekday])) continue;

    const start = warsaw(date, time);
    const exception = EXCEPTIONS[date];
    occurrences.push({ start, end: addMinutes(start, 90), price: SERIES_PRICE, state: exception?.state ?? "free", reason: exception?.reason });
  }
  return occurrences;
}

export function seriesSummary(occurrences: readonly SeriesOccurrence[]) {
  const free = occurrences.filter((o) => o.state === "free");
  return {
    freeCount: free.length,
    blockedCount: occurrences.length - free.length,
    total: free.reduce((sum, o) => sum + o.price, 0),
  };
}
