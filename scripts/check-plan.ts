/**
 * Sprawdza plan obiektu tak jak edytor w panelu: `npx tsx scripts/check-plan.ts plans/demo/orlik-husarska.yaml`.
 * Kod wyjścia 1, gdy plan ma błędy. Dane obiektu (nazwa, adres) normalnie daje CMS; tu są przykładowe.
 */
import { readFileSync } from "node:fs";
import { loadPlan, summarizePlan, type FacilityCard } from "@/src/modules/plans";

const file = process.argv[2];
if (!file) {
  process.stderr.write("Użycie: npx tsx scripts/check-plan.ts <plan.yaml>\n");
  process.exit(2);
}
const card: FacilityCard = { slug: "obiekt", urlSlug: "obiekt", name: "Obiekt", type: "sala", school: "szkola", address: "", description: "", amenities: [], disciplines: [], photoHue: 0 };
const result = loadPlan(readFileSync(file, "utf8"), { card });
for (const w of result.warnings) process.stdout.write(`${file}:${w.line}:${w.column} uwaga: ${w.message}\n`);
if (!result.ok) {
  for (const error of result.errors) process.stdout.write(`${file}:${error.line}:${error.column} ${error.message}\n`);
  process.exit(1);
}
const s = summarizePlan(result.model);
const b = s.booking;
process.stdout.write([
  `OK: ${s.resources.map((r) => r.capacityLabel).join(", ")}`,
  `rezerwacje: ${b.types.join(", ") || "wyłączone"}; slot ${b.slotMinutes} min, maks. ${b.maxSlots} pod rząd`,
  `wejście: ${s.paths[0]?.points.map((p) => p.name).join(" -> ") || "brak zamków"}`,
  `reguły: ${s.rules.map((r) => `${r.name} (${r.when})`).join("; ") || "brak"}`,
  `akcje: ${s.actions.map((a) => `${a.name} [${a.who}]`).join(", ") || "brak"}`,
  `webhooki: ${s.webhooks.map((w) => `${w.name} (${w.dir === "in" ? "przychodzący" : "wychodzący"})`).join(", ") || "brak"}`,
].join("\n") + "\n");
