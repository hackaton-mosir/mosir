import { addLocalDays, instantToLocal, localToInstant } from "@/src/core/time";

export type KpiOccurrence = { id: string; start: Date; end: Date; amount: number };
export function dispatchDay(now: Date) {
  const date = instantToLocal(now).date;
  return { date, start: localToInstant(date, "00:00"), end: localToInstant(addLocalDays(date, 1), "00:00") };
}

/** Paid active/completed occurrences only. Revenue belongs to the start day;
 * hours are clipped to today's half-open interval, including overnight bookings. */
export function aggregateDispatchKpis(input: {
  now: Date; occurrences: KpiOccurrence[]; pinOpenedOccurrenceIds: string[];
  damageReportedAt: Date[]; openAlerts: number;
}) {
  const { date, start, end } = dispatchDay(input.now);
  const today = input.occurrences.filter(item => item.start >= start && item.start < end);
  const started = today.filter(item => item.start <= input.now);
  const attended = new Set(input.pinOpenedOccurrenceIds);
  return {
    date,
    bookedHours: input.occurrences.reduce((sum, item) => sum + Math.max(0, Math.min(+item.end, +end) - Math.max(+item.start, +start)) / 3_600_000, 0),
    revenueGrosze: today.reduce((sum, item) => sum + item.amount, 0),
    startedOccurrences: started.length,
    attendedOccurrences: started.filter(item => attended.has(item.id)).length,
    damageReports: input.damageReportedAt.filter(at => at >= start && at < end && at <= input.now).length,
    openAlerts: input.openAlerts,
  };
}
