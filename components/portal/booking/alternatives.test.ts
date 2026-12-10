import { describe, expect, it } from "vitest";
import type { DayAvailability, Slot } from "../../../lib/portal/types";
import { findAlternativeQuotes } from "./alternatives";

function slot(hour: number, state: Slot["state"] = "free", priceGrosze = 6000): Slot {
  return { id: String(hour), start: `2026-12-15T${hour}:00:00.000Z`, end: `2026-12-15T${hour + 1}:00:00.000Z`, state, priceGrosze, price: priceGrosze / 100 };
}
const day = (slots: readonly Slot[]): DayAvailability => ({ date: "2026-12-15", slots });

describe("alternative booking quotes", () => {
  it("keeps duration, sums exact prices and excludes the requested start", () => {
    const result = findAlternativeQuotes("orlik", [day([slot(15), slot(16), slot(17, "free", 8000), slot(18)])], 2, slot(15).start);
    expect(result).toEqual([
      { slug: "orlik", start: slot(16).start, end: slot(17).end, slots: 2, priceGrosze: 14000 },
      { slug: "orlik", start: slot(17).start, end: slot(18).end, slots: 2, priceGrosze: 14000 },
    ]);
  });
  it.each(["taken", "school", "closed", "past"] as const)("never proposes a %s slot", (state) => {
    expect(findAlternativeQuotes("orlik", [day([slot(15), slot(16, state), slot(17)])], 2, "")).toEqual([]);
  });
  it("does not cross missing slots or day boundaries", () => {
    expect(findAlternativeQuotes("orlik", [day([slot(15), slot(17)]), day([slot(18)])], 2, "")).toEqual([]);
  });
  it("limits proposals to three", () => {
    expect(findAlternativeQuotes("orlik", [day([slot(15), slot(16), slot(17), slot(18)])], 1, "")).toHaveLength(3);
  });
  it.each([0, -1, 1.5, NaN, Infinity])("handles invalid count %s", (count) => {
    expect(findAlternativeQuotes("orlik", [day([slot(15)])], count, "")).toEqual([]);
  });
});
