import { describe, expect, it } from "vitest";
import { instantToLocal } from "@/src/core/time";
import { expandSeries, type SeriesInput } from "./series";

const input: SeriesInput = {
  weekdays: [2, 4], timeFrom: "18:00", slotMinutes: 90, slots: 1,
  dateFrom: "2026-12-15", dateTo: "2027-01-28", zone: "Europe/Warsaw",
};

describe("local series expansion", () => {
  it("U-R1 expands inclusive Tue+Thu 15 Dec–28 Jan into 14 occurrences", () => {
    const periods = expandSeries(input);
    expect(periods).toHaveLength(14);
    expect(instantToLocal(periods[0].start, input.zone).date).toBe("2026-12-15");
    expect(instantToLocal(periods[13].start, input.zone).date).toBe("2027-01-28");
    expect(periods.every((period) => period.end.getTime() - period.start.getTime() === 90 * 60_000)).toBe(true);
  });
  it("U-R2 preserves 18:00 local across 28 March DST", () => {
    const periods = expandSeries({ ...input, dateFrom: "2027-03-23", dateTo: "2027-04-01" });
    expect(periods).toHaveLength(4);
    expect(periods.map((period) => instantToLocal(period.start, input.zone).time))
      .toEqual(["18:00", "18:00", "18:00", "18:00"]);
    expect(periods[0].start.toISOString()).toBe("2027-03-23T17:00:00.000Z");
    expect(periods[2].start.toISOString()).toBe("2027-03-30T16:00:00.000Z");
  });
  it("preserves local time through autumn DST and multiplies slots", () => {
    const periods = expandSeries({ ...input, weekdays: [7], slots: 2,
      dateFrom: "2027-10-24", dateTo: "2027-11-07" });
    expect(periods.map((period) => instantToLocal(period.start, input.zone).time)).toEqual(["18:00", "18:00", "18:00"]);
    expect(periods.every((period) => period.end.getTime() - period.start.getTime() === 180 * 60_000)).toBe(true);
  });
  it("does not duplicate repeated weekdays or mutate input", () => {
    expect(expandSeries({ ...input, weekdays: [4, 2, 2] })).toEqual(expandSeries(input));
    expect(input.weekdays).toEqual([2, 4]);
  });
  it("returns empty for no matching days or reversed date range", () => {
    expect(expandSeries({ ...input, weekdays: [] })).toEqual([]);
    expect(expandSeries({ ...input, dateFrom: "2028-01-01" })).toEqual([]);
  });
  it.each([{ slots: 0 }, { slotMinutes: -1 }, { slots: 1.5 }, { weekdays: [0] }, { weekdays: [8] }])(
    "rejects malformed grid/weekday values %j", (change) => {
      expect(() => expandSeries({ ...input, ...change })).toThrow(RangeError);
    },
  );
});
