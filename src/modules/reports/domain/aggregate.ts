import { costMetrics, monthlyOperatingCost, type demoMonthlyCosts } from "./costs";
import { addLocalDays, localToInstant, weekdayOf } from "@/src/core/time";

export type Period = { start: Date; end: Date };
type WeeklyRule = { days: number[]; from: string; to: string };
export type CapacityCalendar = {
  zone: string; operator: WeeklyRule[]; school: WeeklyRule[]; schoolDaysOff: string[];
  blocks: { from: string; to: string }[];
};
export const incidentTypes = ["BRUTE_FORCE", "LOW_BATTERY", "OFFLINE", "TAMPER"] as const;
export type IncidentType = typeof incidentTypes[number];
export type Incidents = Record<IncidentType, number>;
export type Metrics = {
  bookedHours: number; sellableHours: number; utilisationPct: number; revenueGrosze: number;
  incidents: Incidents; incidentCount: number;
};
export type Baseline = Omit<Metrics, "utilisationPct" | "incidentCount">;
export type ReportFacility = { id: string; slug: string; name: string; type: keyof typeof demoMonthlyCosts; calendar: CapacityCalendar; resourceCount: number };
export type CompletedTerm = Period & { id: string; facilityId: string; revenueGrosze: number };
export type Incident = { id: string; facilityId: string; type: string; at: Date };

/** Local calendar boundaries, including months containing a DST transition. */
export function monthPeriod(month: string, zone = "Europe/Warsaw"): Period & { firstDate: string; nextDate: string } {
  if (!/^(20\d{2})-(0[1-9]|1[0-2])$/.test(month)) throw new RangeError("Invalid report month");
  const [year, value] = month.split("-").map(Number);
  const firstDate = `${month}-01`;
  const nextDate = `${value === 12 ? year + 1 : year}-${String(value === 12 ? 1 : value + 1).padStart(2, "0")}-01`;
  return { firstDate, nextDate, start: localToInstant(firstDate, "00:00", zone), end: localToInstant(nextDate, "00:00", zone) };
}

export function intersect(a: Period, b: Period): Period | null {
  const start = new Date(Math.max(+a.start, +b.start));
  const end = new Date(Math.min(+a.end, +b.end));
  return start < end ? { start, end } : null;
}
export function hours(period: Period): number { return Math.max(0, +period.end - +period.start) / 3_600_000; }
function union(periods: Period[]): Period[] {
  const result: Period[] = [];
  for (const period of periods.filter(p => p.start < p.end).sort((a, b) => +a.start - +b.start)) {
    const last = result.at(-1);
    if (last && last.end >= period.start) last.end = new Date(Math.max(+last.end, +period.end));
    else result.push({ ...period });
  }
  return result;
}

/** Union overlapping windows before subtracting blocks; touching endpoints do not remove time. */
export function sellablePeriods(month: string, calendar: CapacityCalendar): Period[] {
  const range = monthPeriod(month, calendar.zone);
  const windows: Period[] = [];
  const blocked: Period[] = calendar.blocks.map(block => ({
    start: localToInstant(block.from.slice(0, 10), block.from.slice(11), calendar.zone),
    end: localToInstant(block.to.slice(0, 10), block.to.slice(11), calendar.zone),
  }));
  for (let date = range.firstDate; date < range.nextDate; date = addLocalDays(date, 1)) {
    const expand = (rules: WeeklyRule[]) => rules.filter(rule => rule.days.includes(weekdayOf(date))).map(rule => ({
      start: localToInstant(date, rule.from, calendar.zone), end: localToInstant(date, rule.to, calendar.zone),
    }));
    windows.push(...expand(calendar.operator));
    if (!calendar.schoolDaysOff.includes(date)) blocked.push(...expand(calendar.school));
  }
  const exclusions = union(blocked);
  return union(windows).flatMap(window => {
    let parts = [window];
    for (const block of exclusions) parts = parts.flatMap(part => {
      const overlap = intersect(part, block);
      if (!overlap) return [part];
      return [
        ...(part.start < overlap.start ? [{ start: part.start, end: overlap.start }] : []),
        ...(overlap.end < part.end ? [{ start: overlap.end, end: part.end }] : []),
      ];
    });
    return parts;
  });
}

export function metrics(input: Baseline): Metrics {
  return { ...input, utilisationPct: input.sellableHours ? input.bookedHours / input.sellableHours * 100 : 0,
    incidentCount: incidentTypes.reduce((sum, type) => sum + input.incidents[type], 0) };
}
const empty = (): Baseline => ({ bookedHours: 0, sellableHours: 0, revenueGrosze: 0,
  incidents: { TAMPER: 0, BRUTE_FORCE: 0, LOW_BATTERY: 0, OFFLINE: 0 } });
export function totalMetrics(rows: Metrics[]): Metrics {
  return metrics(rows.reduce((sum, row) => ({ bookedHours: sum.bookedHours + row.bookedHours,
    sellableHours: sum.sellableHours + row.sellableHours, revenueGrosze: sum.revenueGrosze + row.revenueGrosze,
    incidents: { TAMPER: sum.incidents.TAMPER + row.incidents.TAMPER, BRUTE_FORCE: sum.incidents.BRUTE_FORCE + row.incidents.BRUTE_FORCE,
      LOW_BATTERY: sum.incidents.LOW_BATTERY + row.incidents.LOW_BATTERY, OFFLINE: sum.incidents.OFFLINE + row.incidents.OFFLINE } }), empty()));
}

export function aggregateReport(input: {
  month: string; facilities: ReportFacility[]; terms: CompletedTerm[]; incidents: Incident[];
  baselines: Readonly<Record<string, Baseline>>;
}) {
  const range = monthPeriod(input.month);
  const uniqueTerms = [...new Map(input.terms.map(term => [term.id, term])).values()];
  const uniqueIncidents = [...new Map(input.incidents.map(incident => [incident.id, incident])).values()];
  const facilities = input.facilities.map(facility => {
    const value = empty();
    value.sellableHours = sellablePeriods(input.month, facility.calendar).reduce((sum, period) => sum + hours(period), 0) * facility.resourceCount;
    for (const term of uniqueTerms.filter(term => term.facilityId === facility.id)) {
      const clipped = intersect(term, range);
      if (!clipped) continue;
      value.bookedHours += hours(clipped);
      // Revenue belongs to delivered time, not the month of an advance payment.
      value.revenueGrosze += Math.round(term.revenueGrosze * hours(clipped) / hours(term));
    }
    for (const incident of uniqueIncidents) {
      if (incident.facilityId === facility.id && incident.at >= range.start && incident.at < range.end &&
        incidentTypes.includes(incident.type as IncidentType)) value.incidents[incident.type as IncidentType]++;
    }
    const baseline = input.baselines[facility.slug];
    return { id: facility.id, slug: facility.slug, name: facility.name, ...metrics(value),
      ...costMetrics(monthlyOperatingCost(facility.type, value.revenueGrosze), value.revenueGrosze, value.sellableHours, value.bookedHours), baseline: baseline ? metrics(baseline) : null };
  });
  const total = totalMetrics(facilities);
  const totals = { ...total, ...costMetrics(facilities.reduce((sum, row) => sum + row.operatingCostGrosze, 0),
    total.revenueGrosze, total.sellableHours, total.bookedHours) };
  const knownBaselines = facilities.flatMap(f => f.baseline ? [f.baseline] : []);
  const baseline = facilities.length && knownBaselines.length === facilities.length ? totalMetrics(knownBaselines) : null;
  return { month: input.month, timezone: "Europe/Warsaw" as const, facilities, totals, baseline,
    utilisationChangePp: baseline ? totals.utilisationPct - baseline.utilisationPct : null,
    bookedHoursChangePct: baseline?.bookedHours ? (totals.bookedHours / baseline.bookedHours - 1) * 100 : null };
}
