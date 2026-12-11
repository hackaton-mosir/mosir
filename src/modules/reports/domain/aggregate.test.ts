import { describe, expect, test } from "vitest";
import { aggregateReport, hours, intersect, metrics, monthPeriod, sellablePeriods, totalMetrics, type CapacityCalendar } from "./aggregate";
import { beforePilot } from "./baseline";
import { loadDemoPlans } from "@/src/modules/plans";

const calendar: CapacityCalendar = { zone: "Europe/Warsaw", operator: [{ days: [1, 2, 3, 4, 5, 6, 7], from: "14:00", to: "18:00" }],
  school: [{ days: [1, 2, 3, 4, 5], from: "08:00", to: "15:00" }], schoolDaysOff: [], blocks: [] };
const period = (start: string, end: string) => ({ start: new Date(start), end: new Date(end) });
const baseline = { bookedHours: 20, sellableHours: 100, revenueGrosze: 10000, incidents: { TAMPER: 0, BRUTE_FORCE: 1, LOW_BATTERY: 2, OFFLINE: 3 } };

test("before-pilot reference covers exactly the facilities enabled for sales", () => {
  const slugs = Object.values(loadDemoPlans()).filter(model => model.booking.types.length > 0).map(model => model.slug);
  expect(Object.keys(beforePilot).sort()).toEqual(slugs.sort());
  expect(totalMetrics(Object.values(beforePilot).map(metrics))).toMatchObject({
    bookedHours: 247, sellableHours: 1062, revenueGrosze: 2493000, incidentCount: 25,
  });
});

describe("monthly capacity", () => {
  test("subtracts school and overlapping explicit closures once, allows a day off and unions operator windows", () => {
    const base = sellablePeriods("2026-11", calendar).reduce((sum, p) => sum + hours(p), 0);
    expect(base).toBe(99); // 21 weekdays × 3h + 9 weekend days × 4h
    const changed = sellablePeriods("2026-11", { ...calendar,
      operator: [...calendar.operator, { days: [1], from: "15:00", to: "17:00" }], schoolDaysOff: ["2026-11-02"],
      blocks: [{ from: "2026-11-02T15:00", to: "2026-11-02T17:00" }, { from: "2026-11-02T16:00", to: "2026-11-02T18:00" },
        { from: "2026-11-03T18:00", to: "2026-11-03T19:00" }],
    }).reduce((sum, p) => sum + hours(p), 0);
    expect(changed).toBe(97);
  });
  test("uses actual elapsed hours across both DST transitions, independent of process timezone", () => {
    expect(hours(monthPeriod("2026-03"))).toBe(31 * 24 - 1);
    expect(hours(monthPeriod("2026-10"))).toBe(31 * 24 + 1);
    const allDay = { ...calendar, school: [], operator: [{ days: [1, 2, 3, 4, 5, 6, 7], from: "00:00", to: "24:00" }] };
    expect(sellablePeriods("2026-03", allDay).reduce((sum, p) => sum + hours(p), 0)).toBe(743);
    expect(sellablePeriods("2026-10", allDay).reduce((sum, p) => sum + hours(p), 0)).toBe(745);
    expect(monthPeriod("2026-11").start.toISOString()).toBe("2026-10-31T23:00:00.000Z");
    expect(monthPeriod("2026-12").nextDate).toBe("2027-01-01");
  });
  test("rejects malformed/unbounded months", () => {
    for (const month of ["2026-00", "2026-13", "2026-1", "0026-11", "2026-11-01"]) expect(() => monthPeriod(month)).toThrow();
  });
});

test("half-open intervals exclude touching endpoints and clip terms and revenue to the local month", () => {
  const range = monthPeriod("2026-11");
  expect(intersect(range, period("2026-10-31T22:00Z", "2026-10-31T23:00Z"))).toBeNull();
  const term = { ...period("2026-10-31T22:00Z", "2026-11-01T00:00Z"), id: "a", facilityId: "f", revenueGrosze: 10000 };
  const report = aggregateReport({ month: "2026-11", facilities: [{ id: "f", slug: "f", name: "Orlik", type: "orlik", resourceCount: 1, calendar }],
    terms: [term, term, { ...term, id: "b", ...period("2026-11-30T23:00Z", "2026-12-01T00:00Z") }],
    incidents: [
      { id: "1", facilityId: "f", type: "OFFLINE", at: range.start },
      { id: "1", facilityId: "f", type: "OFFLINE", at: range.start },
      { id: "2", facilityId: "f", type: "BRUTE_FORCE", at: range.end },
      { id: "3", facilityId: "other", type: "OFFLINE", at: range.start },
    ], baselines: { f: baseline } });
  expect(report.totals).toMatchObject({ bookedHours: 1, sellableHours: 99, revenueGrosze: 5000, incidentCount: 1 });
  expect(report.totals.utilisationPct).toBeCloseTo(100 / 99);
  expect(report.bookedHoursChangePct).toBe(-95);
});

test("totals weight utilisation by sellable capacity and handle zero capacity and missing reference", () => {
  const totals = totalMetrics([metrics(baseline), metrics({ ...baseline, bookedHours: 180, sellableHours: 300 })]);
  expect(totals.utilisationPct).toBe(50);
  expect(totals.incidentCount).toBe(12);
  expect(metrics({ ...baseline, bookedHours: 0, sellableHours: 0 }).utilisationPct).toBe(0);
  expect(aggregateReport({ month: "2026-11", facilities: [], terms: [], incidents: [], baselines: {} }))
    .toMatchObject({ baseline: null, bookedHoursChangePct: null, utilisationChangePp: null });
});

test("tamper incidents contribute to monthly metrics and totals", () => {
  const row = metrics({ ...baseline, incidents: { ...baseline.incidents, TAMPER: 2 } });
  expect(row.incidentCount).toBe(8);
  expect(totalMetrics([row, row]).incidents.TAMPER).toBe(4);
});
