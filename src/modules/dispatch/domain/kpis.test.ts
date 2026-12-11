import { describe, expect, it } from "vitest";
import { aggregateDispatchKpis, dispatchDay, type KpiOccurrence } from "./kpis";
const now = new Date("2026-12-15T12:00:00Z");
const term = (id: string, start: string, end: string, amount = 12000): KpiOccurrence => ({ id, start: new Date(start), end: new Date(end), amount });
const aggregate = (occurrences: KpiOccurrence[], extra: Partial<Parameters<typeof aggregateDispatchKpis>[0]> = {}) => aggregateDispatchKpis({ now, occurrences, pinOpenedOccurrenceIds: [], damageReportedAt: [], openAlerts: 0, ...extra });
describe("daily dispatcher KPIs", () => {
  it("uses Warsaw midnight from engine time, including DST days", () => {
    expect(dispatchDay(new Date("2026-12-15T23:30:00Z"))).toEqual({ date: "2026-12-16", start: new Date("2026-12-15T23:00:00Z"), end: new Date("2026-12-16T23:00:00Z") });
    const spring = dispatchDay(new Date("2026-03-29T12:00:00Z"));
    const autumn = dispatchDay(new Date("2026-10-25T12:00:00Z"));
    expect(+spring.end - +spring.start).toBe(23 * 3_600_000);
    expect(+autumn.end - +autumn.start).toBe(25 * 3_600_000);
  });
  it("clips overnight hours and assigns full occurrence revenue to start day with exclusive end", () => {
    const result = aggregate([
      term("previous", "2026-12-14T22:00:00Z", "2026-12-15T00:00:00Z"),
      term("today", "2026-12-15T22:00:00Z", "2026-12-16T00:00:00Z", 12345),
      term("tomorrow", "2026-12-15T23:00:00Z", "2026-12-16T01:00:00Z"),
    ]);
    expect(result).toMatchObject({ bookedHours: 2, revenueGrosze: 12345, startedOccurrences: 0, attendedOccurrences: 0 });
  });
  it("counts each started paid term once regardless of duplicate opens and excludes future terms", () => {
    const result = aggregate([
      term("past", "2026-12-15T10:00:00Z", "2026-12-15T11:00:00Z"),
      term("now", "2026-12-15T12:00:00Z", "2026-12-15T13:00:00Z"),
      term("future", "2026-12-15T13:00:00Z", "2026-12-15T14:00:00Z"),
    ], { pinOpenedOccurrenceIds: ["past", "past", "future", "foreign"] });
    expect(result).toMatchObject({ startedOccurrences: 2, attendedOccurrences: 1, revenueGrosze: 36000 });
  });
  it("counts damage on today's half-open interval up to engine now and preserves unresolved alerts", () => {
    expect(aggregate([], { damageReportedAt: [new Date("2026-12-14T22:59:59Z"), new Date("2026-12-14T23:00:00Z"), now, new Date("2026-12-15T23:00:00Z"), new Date("2026-12-15T14:00:00Z")], openAlerts: 3 }))
      .toMatchObject({ damageReports: 2, openAlerts: 3, bookedHours: 0, revenueGrosze: 0 });
  });
});
