import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { planDictionary } from "./editor";
import { readPlanTemplates } from "./templates";

/** Downloadable plan DSL documents. Prose lives in the repo; the reference part is generated from code. */
export const PLAN_HANDBOOKS = {
  docs: { source: "docs/dsl-planu.md", filename: "dsl-planu-dokumentacja.md" },
  skill: { source: ".agents/skills/mosir-plan-dsl/SKILL.md", filename: "SKILL.md" },
} as const;
export type PlanHandbook = keyof typeof PLAN_HANDBOOKS;

/** Dictionary and templates as Markdown, so a downloaded copy never disagrees with the loader. */
export function planReference(templates: Record<string, string> = readPlanTemplates()): string {
  const escape = (text: string) => text.replaceAll("|", "\|");
  const sections = planDictionary().map((section) => [
    `### \`${section.name}\`${section.required ? " (wymagana)" : ""}`,
    "",
    section.description,
    ...(section.fields.length ? ["", "| Pole | Typ | Wymagane |", "| --- | --- | --- |",
      ...section.fields.map((field) => `| \`${field.name}\` | ${escape(field.type)} | ${field.required ? "tak" : "nie"} |`)] : []),
  ].join("\n"));
  const bases = Object.entries(templates).map(([name, yaml]) => `### \`${name}\`\n\n\`\`\`yaml\n${yaml.trimEnd()}\n\`\`\``);
  return [
    "## Dodatek A: słownik DSL (wygenerowany z kodu)",
    "",
    "Generowany ze schematów sekcji zarejestrowanych przez moduły (`planSections`). Pola bez „tak” mają wartości domyślne.",
    "",
    sections.join("\n\n"),
    "",
    "## Dodatek B: szablony (`plans/templates`)",
    "",
    bases.join("\n\n"),
    "",
  ].join("\n");
}

/** Node-only. Reads the prose from the repo root (cwd, like plans) and appends the generated reference. */
export function readPlanHandbook(kind: PlanHandbook, root = process.cwd()): { filename: string; markdown: string } {
  const { source, filename } = PLAN_HANDBOOKS[kind];
  const prose = readFileSync(resolve(root, source), "utf8").trimEnd();
  return { filename, markdown: `${prose}\n\n${planReference()}` };
}
