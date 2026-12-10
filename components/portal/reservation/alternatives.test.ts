import { describe, expect, it } from "vitest";
import type { DayAvailability, Slot } from "@/lib/portal/types";
import { reservationAlternatives } from "./alternatives";

const slot = (hour: number, state: Slot["state"] = "free", priceGrosze = 6000): Slot => ({
  id: String(hour), start: `2026-12-15T${hour}:00:00Z`, end: `2026-12-15T${hour + 1}:00:00Z`, state, price: priceGrosze / 100, priceGrosze,
});
const day = (...slots: Slot[]): readonly DayAvailability[] => [{ date: "2026-12-15", slots }];

describe("reservation alternatives", () => {
  it("preserves duration and sums actual prices for adjacent free slots", () => {
    expect(reservationAlternatives(day(slot(15), slot(16, "free", 7000)), "orlik", 2)).toEqual([
      { slug: "orlik", slots: 2, start: slot(15).start, end: slot(16).end, priceGrosze: 13000 },
    ]);
  });
  it("skips school, taken and non-adjacent slots", () => {
    expect(reservationAlternatives(day(slot(15), slot(16, "school"), slot(17, "taken"), slot(18), slot(20)), "orlik", 2)).toEqual([]);
  });
  it("returns up to three distinct proposals without mutating availability", () => {
    const days = day(slot(15), slot(16), slot(17), slot(18), slot(19), slot(20), slot(21));
    const before = structuredClone(days);
    expect(reservationAlternatives(days, "orlik", 2)).toHaveLength(3);
    expect(days).toEqual(before);
  });
  it("does not span days or invent missing slots", () => {
    expect(reservationAlternatives([{ date: "a", slots: [slot(15)] }, { date: "b", slots: [slot(16)] }], "orlik", 2)).toEqual([]);
    expect(reservationAlternatives(day(slot(15)), "orlik", 0)).toEqual([]);
  });
});
