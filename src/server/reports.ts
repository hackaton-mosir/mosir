import type { Ctx } from "@/src/core/ctx";
import { DomainError } from "@/src/core/errors";
import type { MonthlyReport } from "@/src/contracts/api/panel";
import { monthlyReport } from "@/src/modules/reports";
import { staffActor } from "./panel";
import type { Session } from "./session";

export async function panelReport(ctx: Ctx, month: string, session: Session | null) {
  const actor = staffActor(session);
  if (actor.role === "school_admin" && !actor.schoolId) throw new DomainError("forbidden");
  return monthlyReport(ctx.tx, month, actor.role === "school_admin" ? { schoolId: actor.schoolId! } : {});
}

/** Semicolon separated UTF-8 for Polish spreadsheets. Neutralise formulas in text cells. */
export function reportCsv(report: Omit<MonthlyReport, "serverNow">): string {
  const cell = (value: string | number) => {
    const text = String(value);
    const safe = typeof value === "string" && /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  const header = ["Miesiąc", "Obiekt", "Godziny rezerwacji", "Godziny dostępne", "Wykorzystanie (%)", "Przychód (PLN)",
    "Próby włamania", "Niska bateria", "Offline", "Incydenty razem", "Przed pilotażem: godziny", "Przed pilotażem: dostępne godziny",
    "Przed pilotażem: wykorzystanie (%)", "Przed pilotażem: przychód (PLN)", "Przed pilotażem: incydenty"];
  const rows = [...report.facilities, { name: "RAZEM", ...report.totals, baseline: report.baseline }];
  const decimal = (n: number) => n.toFixed(2).replace(".", ",");
  return "\uFEFF" + [header, ...rows.map(row => [report.month, row.name, decimal(row.bookedHours), decimal(row.sellableHours),
    decimal(row.utilisationPct), decimal(row.revenueGrosze / 100), row.incidents.BRUTE_FORCE, row.incidents.LOW_BATTERY,
    row.incidents.OFFLINE, row.incidentCount, row.baseline ? decimal(row.baseline.bookedHours) : "",
    row.baseline ? decimal(row.baseline.sellableHours) : "", row.baseline ? decimal(row.baseline.utilisationPct) : "",
    row.baseline ? decimal(row.baseline.revenueGrosze / 100) : "", row.baseline?.incidentCount ?? ""])]
    .map(row => row.map(cell).join(";")).join("\r\n") + "\r\n";
}
