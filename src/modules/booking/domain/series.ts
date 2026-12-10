import {
  addMinutes, eachLocalDay, localToInstant, weekdayOf,
  type Instant, type LocalDate, type LocalTime,
} from "@/src/core/time";

export type SeriesInput = {
  weekdays: number[]; timeFrom: LocalTime; slotMinutes: number; slots: number;
  dateFrom: LocalDate; dateTo: LocalDate; zone: string;
};
export type SeriesPeriod = { start: Instant; end: Instant };

/** Both local date endpoints are included; duration is elapsed slots × slotMinutes. */
export function expandSeries(input: SeriesInput): SeriesPeriod[] {
  if (!Number.isInteger(input.slotMinutes) || input.slotMinutes <= 0 ||
    !Number.isInteger(input.slots) || input.slots <= 0 ||
    input.weekdays.some((day) => !Number.isInteger(day) || day < 1 || day > 7)) {
    throw new RangeError("Invalid series grid or weekdays");
  }
  return eachLocalDay(input.dateFrom, input.dateTo)
    .filter((date) => input.weekdays.includes(weekdayOf(date)))
    .map((date) => {
      const start = localToInstant(date, input.timeFrom, input.zone);
      return { start, end: addMinutes(start, input.slots * input.slotMinutes) };
    });
}
