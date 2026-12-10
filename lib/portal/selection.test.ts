import { expect, test } from "vitest";
import { toggleSlot } from "./selection";
import type { Slot } from "./types";
const slot = (hour: number, state: Slot["state"] = "free"): Slot => ({ id: String(hour), start: `2026-12-15T${hour}:00:00Z`, end: `2026-12-15T${hour + 1}:00:00Z`, state, price: 120, priceGrosze: 12000 });
test("calendar selection joins only adjacent free periods, respects maximum and ignores technical closures", () => {
  const slots = [slot(17), slot(18), slot(20), slot(21, "maintenance"), slot(22, "too_soon")];
  expect(toggleSlot(["17"], "18", slots, 2)).toEqual(["17", "18"]);
  expect(toggleSlot(["18"], "20", slots, 2)).toEqual(["20"]);
  expect(toggleSlot(["17"], "18", slots, 1)).toEqual(["18"]);
  expect(toggleSlot(["20"], "21", slots, 2)).toEqual(["20"]);
  expect(toggleSlot([], "22", slots, 2)).toEqual([]);
});
