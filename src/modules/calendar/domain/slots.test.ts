import { describe, expect, it } from "vitest";
import { instantToLocal, localToInstant } from "@/src/core/time";
import { buildSlotGrid, checkPeriods, type SlotGridInput, type CalendarEntry } from "./slots";

const zone = "Europe/Warsaw";
const date = "2026-12-15";
const at = (time: string) => localToInstant(date, time, zone);
const input: SlotGridInput = {
  days: [date], zone, operatorHours: [{ days: [2], from: "15:30", to: "22:00" }],
  slotMinutes: 90, entries: [], now: at("14:00"), leadMinutes: 30, horizonDays: 30,
  price: () => 12000,
};
const entry = (overrides: Partial<CalendarEntry> = {}): CalendarEntry => ({
  start: at("17:00"), end: at("18:30"), layer: 1, kind: "booking", ...overrides,
});

describe("slot grid", () => {
  it("U-S2 aligns to the operator opening and discards a partial final slot", () => {
    const [day] = buildSlotGrid(input);
    expect(day.date).toBe(date);
    expect(day.slots.map((slot) => instantToLocal(slot.start, zone).time))
      .toEqual(["15:30", "17:00", "18:30", "20:00"]);
    expect(day.slots.every((slot) => slot.state === "free" && slot.amount === 12000)).toBe(true);
  });
  it("U-S3 returns a school block and only the public note", () => {
    const [day] = buildSlotGrid({ ...input, entries: [entry({
      layer: 0, kind: "school", publicNote: "Dzień otwarty",
    })] });
    expect(day.slots[1]).toMatchObject({ state: "school", note: "Dzień otwarty" });
    expect(day.slots[0].state).toBe("free");
    expect(day.slots[2].state).toBe("free");
  });
  it.each(["13:59", "14:00"])("U-S4 ignores hold expiring at %s <= now", (expires) => {
    expect(buildSlotGrid({ ...input, entries: [entry({ expiresAt: at(expires) })] })[0].slots[1].state)
      .toBe("free");
  });
  it.each([undefined, null, at("14:01")])("keeps confirmed and unexpired occupancy", (expiresAt) => {
    expect(buildSlotGrid({ ...input, entries: [entry({ expiresAt })] })[0].slots[1].state).toBe("taken");
  });
  it("U-S5 lead time excludes strictly earlier starts and accepts equality", () => {
    expect(buildSlotGrid({ ...input, now: at("15:01") })[0].slots[0].state).toBe("too_soon");
    expect(buildSlotGrid({ ...input, now: at("15:00") })[0].slots[0].state).toBe("free");
  });
  it("closes slots without a price and beyond the inclusive local-date horizon", () => {
    expect(buildSlotGrid({ ...input, price: () => null })[0].slots[0].state).toBe("closed");
    const now = localToInstant("2026-12-14", "14:00", zone);
    expect(buildSlotGrid({ ...input, now, horizonDays: 0 })[0].slots[0].state).toBe("closed");
    expect(buildSlotGrid({ ...input, now, horizonDays: 1 })[0].slots[0].state).toBe("free");
  });
  it("classifies school before maintenance before booking, independent of input order", () => {
    const maintenance = entry({ layer: 0, kind: "maintenance", publicNote: "Serwis" });
    const periods = [{ start: at("17:00"), end: at("18:30") }];
    expect(checkPeriods({ periods, now: input.now, entries: [entry(), maintenance] }))
      .toEqual([{ state: "maintenance", note: "Serwis" }]);
    expect(checkPeriods({ periods, now: input.now, entries: [entry(), maintenance,
      entry({ layer: 0, kind: "school" })] })).toEqual([{ state: "school" }]);
  });
  it("returns empty closed days, orders windows, and rejects invalid slot durations", () => {
    expect(buildSlotGrid({ ...input, days: ["2026-12-16"] })[0].slots).toEqual([]);
    expect(() => buildSlotGrid({ ...input, slotMinutes: 0 })).toThrow(RangeError);
    expect(() => buildSlotGrid({ ...input, slotMinutes: -1 })).toThrow(RangeError);
    const hours = [{ days: [2], from: "20:00", to: "21:30" }, input.operatorHours[0]];
    const slots = buildSlotGrid({ ...input, operatorHours: hours })[0].slots;
    expect(slots[0].start).toEqual(at("15:30"));
  });
});
