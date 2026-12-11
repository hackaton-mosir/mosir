import { expect, test } from "vitest";
import { eventLogCutoff } from "./event-retention";

test("default cutoff is 400 elapsed days of the engine clock, including DST and leap years", () => {
  const now = new Date("2026-12-11T12:00:00Z");
  expect(+now - +eventLogCutoff(now)).toBe(400 * 86400000);
  expect(eventLogCutoff(new Date("2024-03-01T12:00Z"), 1).toISOString()).toBe("2024-02-29T12:00:00.000Z");
  expect(eventLogCutoff(new Date("2026-10-25T12:00Z"), 1).toISOString()).toBe("2026-10-24T12:00:00.000Z");
});
test("retention must be a positive whole number of days", () => {
  for (const days of [0, -1, 0.5, NaN, Infinity]) expect(() => eventLogCutoff(new Date(), days)).toThrow(RangeError);
});
