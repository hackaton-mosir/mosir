import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { planDictionary } from "./editor";
import { plansDirectory } from "./demo";

/** Downloadable plan DSL documents. Prose lives in the repo; the reference part is generated from code. */
export const PLAN_HANDBOOKS = {
  docs: { sources: ["docs/dsl/jezyk.md", "docs/dsl/jak-pisac.md", "docs/dsl/jak-dziala.md", "docs/dsl/wtyczki.md"], filename: "dsl-obiektu-dokumentacja.md" },
  skill: { sources: [".agents/skills/mosir-plan-dsl/SKILL.md"], filename: "SKILL.md" },
} as const;
export type PlanHandbook = keyof typeof PLAN_HANDBOOKS;

/** Dictionary and demo plans as Markdown, so a downloaded copy never disagrees with the loader. */
export function planReference(examples: Record<string, string> = readDemoPlanTexts()): string {
  const escape = (text: string) => text.replaceAll("|", "\\|");
  const sections = planDictionary().map((section) => [
    `### \`${section.name}\`${section.required ? " (wymagana)" : ""}`,
    "",
    section.description,
    ...(section.fields.length ? ["", "| Pole | Typ | Wymagane |", "| --- | --- | --- |",
      ...section.fields.map((field) => `| \`${field.name}\` | ${escape(field.type)} | ${field.required ? "tak" : "nie"} |`)] : []),
  ].join("\n"));
  const bases = Object.entries(examples).map(([name, yaml]) => `### \`${name}\`\n\n\`\`\`yaml\n${yaml.trimEnd()}\n\`\`\``);
  return [
    "## Dodatek A: słownik DSL (wygenerowany z kodu)",
    "",
    "Generowany z katalogu, którego używa walidator (`src/modules/dsl/catalog.ts`).",
    "",
    sections.join("\n\n"),
    "",
    "## Dodatek B: plany obiektów demo (`plans/demo`)",
    "",
    bases.join("\n\n"),
    "",
  ].join("\n");
}

/** Node-only. Reads the prose from the repo root (cwd, like plans) and appends the generated reference. */
export function readPlanHandbook(kind: PlanHandbook, root = process.cwd()): { filename: string; markdown: string } {
  const { sources, filename } = PLAN_HANDBOOKS[kind];
  const prose = sources.map((source) => readFileSync(resolve(root, source), "utf8").trimEnd()).join("\n\n---\n\n");
  return { filename, markdown: `${prose}\n\n${planReference()}` };
}

/** Plan texts of the demo facilities, used as worked examples in the handbook. */
export function readDemoPlanTexts(directory = plansDirectory()): Record<string, string> {
  const demo = resolve(directory, "demo");
  return Object.fromEntries(readdirSync(demo).filter((f) => f.endsWith(".yaml") && f !== "cms.yaml").sort()
    .map((f) => [f.slice(0, -5), readFileSync(resolve(demo, f), "utf8")]));
}
