import { describe, expect, it } from "vitest";
import type { DayAvailability, Slot } from "./types";
import { rescheduleOptions } from "./reschedule";

function slot(date: string, hour: number, state: Slot["state"] = "free", priceGrosze = 6000): Slot {
  const h = String(hour).padStart(2, "0"); const n = String(hour + 1).padStart(2, "0");
  return { id: `${date}-${h}`, start: `${date}T${h}:00:00.000Z`, end: `${date}T${n}:00:00.000Z`, state, priceGrosze, price: priceGrosze / 100 };
}
const current = { start: "2026-12-15T15:00:00.000Z", end: "2026-12-15T17:00:00.000Z", amount: 12000 };

describe("reschedule options", () => {
  it("groups free same-length starts by day and skips the current start", () => {
    const days: DayAvailability[] = [
      { date: "2026-12-15", slots: [slot("2026-12-15", 13), slot("2026-12-15", 14), slot("2026-12-15", 15, "taken"), slot("2026-12-15", 16, "taken"), slot("2026-12-15", 17)] },
      { date: "2026-12-16", slots: [slot("2026-12-16", 10), slot("2026-12-16", 11)] },
    ];
    const result = rescheduleOptions(days, current);
    expect(result.map((day) => [day.date, day.options.map((o) => o.start.slice(11, 13))])).toEqual([
      ["2026-12-15", ["13", "14", "16"]],
      ["2026-12-16", ["10"]],
    ]);
  });
  it("treats the reservation's own slots as free so it can shift by one slot", () => {
    const days: DayAvailability[] = [{ date: "2026-12-15", slots: [slot("2026-12-15", 15, "taken"), slot("2026-12-15", 16, "taken"), slot("2026-12-15", 17)] }];
    expect(rescheduleOptions(days, current)[0].options).toEqual([{ start: "2026-12-15T16:00:00.000Z", end: "2026-12-15T18:00:00.000Z" }]);
  });
  it("offers only terms with the same price and drops empty days", () => {
    const days: DayAvailability[] = [
      { date: "2026-12-15", slots: [slot("2026-12-15", 10, "free", 9000), slot("2026-12-15", 11)] },
      { date: "2026-12-16", slots: [slot("2026-12-16", 10, "school"), slot("2026-12-16", 11)] },
    ];
    expect(rescheduleOptions(days, current)).toEqual([]);
  });
  it("returns nothing for an invalid current term", () => {
    expect(rescheduleOptions([{ date: "2026-12-15", slots: [slot("2026-12-15", 10)] }], { ...current, end: current.start })).toEqual([]);
  });
});
