/**
 * Sprawdza plan obiektu tak jak edytor w panelu: `npx tsx scripts/check-plan.ts plans/demo/orlik-husarska.yaml`.
 * Kod wyjścia 1, gdy plan ma błędy. Szablony z `plans/templates` (albo PLANS_DIR).
 */
import { readFileSync } from "node:fs";
import { loadPlan, readPlanTemplates, summarizePlan, templateOf } from "@/src/modules/plans";

const file = process.argv[2];
if (!file) {
  process.stderr.write("Użycie: npx tsx scripts/check-plan.ts <plan.yaml>\n");
  process.exit(2);
}
const yaml = readFileSync(file, "utf8");
const result = loadPlan(yaml, { templates: readPlanTemplates() });
if (!result.ok) {
  for (const error of result.errors) process.stdout.write(`${error.file ?? file}:${error.line}:${error.column} ${error.code} ${error.message}\n`);
  process.exit(1);
}
const summary = summarizePlan(result.model, templateOf(yaml));
const b = summary.booking;
process.stdout.write([
  `OK ${summary.slug} (${summary.type})${summary.template ? `, extends ${summary.template}` : ""}`,
  `rezerwacje: ${b.types.join(", ") || "wyłączone"}; slot ${b.slotMinutes} min, maks. ${b.maxSlots} pod rząd; wyprzedzenie ${b.leadMinutes} min; horyzont ${b.horizonDays} dni; płatność ${b.holdMinutes} min`,
  `szkoła: ${summary.schoolWeekly.map((rule) => `[${rule.days.join(",")}] ${rule.from}-${rule.to}`).join("; ") || "brak stałego grafiku"} + ${summary.schoolSettingKeys.join(", ")}`,
  `wejście (${summary.activePath}): ${summary.paths.find((path) => path.name === summary.activePath)?.points.map((point) => `${point.name}/${point.device}`).join(" -> ")}`,
  `ustawienia: ${summary.settings.map((setting) => `${setting.key}(${setting.owner})`).join(", ")}`,
].join("\n") + "\n");
