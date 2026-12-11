import { expect, test } from "vitest";
import { reportCsv } from "./reports";

const metrics = { bookedHours: 1.5, sellableHours: 10, utilisationPct: 15, revenueGrosze: 16500,
  incidents: { TAMPER: 0, BRUTE_FORCE: 0, LOW_BATTERY: 1, OFFLINE: 0 }, incidentCount: 1 };

test("CSV preserves Polish decimals and quotes and prevents formulas in facility names", () => {
  const csv = reportCsv({ month: "2026-11", timezone: "Europe/Warsaw", totals: metrics, baseline: null,
    utilisationChangePp: null, bookedHoursChangePct: null,
    facilities: [{ id: "f", slug: "f", name: '=HYPERLINK("bad")', ...metrics, baseline: null }] });
  expect(csv.startsWith("\uFEFF")).toBe(true);
  expect(csv).toContain('"\'=HYPERLINK(""bad"")"');
  expect(csv).toContain('"1,50";"10,00";"15,00";"165,00"');
  expect(csv.endsWith("\r\n")).toBe(true);
});
