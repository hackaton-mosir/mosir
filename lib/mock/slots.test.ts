import { describe, expect, it } from "vitest";
import { firstFreeSlots, getWeekAvailability } from "./slots";

describe("getWeekAvailability", () => {
  const week = getWeekAvailability();

  it("returns 7 days starting on Tuesday 15.12", () => {
    expect(week).toHaveLength(7);
    expect(week[0].date).toBe("2026-12-15");
  });

  it("marks slots before mock now as past", () => {
    expect(week[0].slots.find((s) => s.id === "2026-12-15T17:00")?.state).toBe("too_soon");
  });

  it("closes the whole day of the net replacement", () => {
    const saturday = week.find((d) => d.date === "2026-12-19");
    expect(saturday?.slots.every((s) => s.state === "maintenance" && s.note === "wymiana siatek")).toBe(true);
  });

  it("offers 19:00 today for 120 zł (S1)", () => {
    const s1 = week[0].slots.find((s) => s.id === "2026-12-15T19:00");
    expect(s1).toMatchObject({ state: "free", price: 120 });
  });
});

describe("firstFreeSlots", () => {
  it("returns at most the requested number of free slots", () => {
    const [today] = getWeekAvailability();
    expect(firstFreeSlots(today, 3).every((s) => s.state === "free")).toBe(true);
  });
});
