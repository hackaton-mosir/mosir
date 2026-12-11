import { expect, test } from "vitest";
import { costMetrics, monthlyOperatingCost } from "./costs";

test("full monthly fixed assumptions plus 1.5% fees rounded per facility", () => {
  expect(monthlyOperatingCost("orlik", 1_256_000)).toBe(300_840);
  expect(monthlyOperatingCost("sala", 1_501_500)).toBe(375_523);
  expect(monthlyOperatingCost("basen", 0)).toBe(1_610_000);
  expect(monthlyOperatingCost("orlik", 100)).toBe(282_002);
});
test("hour costs use their respective denominator, missing hours are undefined and loss is allowed", () => {
  expect(costMetrics(10000, 8000, 100, 25)).toEqual({ operatingCostGrosze: 10000,
    costPerSellableHourGrosze: 100, costPerBookedHourGrosze: 400, resultGrosze: -2000 });
  expect(costMetrics(10000, 0, 0, 0)).toMatchObject({ costPerSellableHourGrosze: null, costPerBookedHourGrosze: null });
});
