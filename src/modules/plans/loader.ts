import { settingTypes } from "@/src/modules/settings";
import { planSchema, planSections } from "./schema";
import { compilePlan } from "./semantic";
import { isMap, locate, mergeMaps, parseSource, type Path, type Source } from "./source";
import type { LoadPlanOptions, LoadPlanResult, PlanError } from "./types";

export function loadPlan(yamlSource: string, { templates, settingKeys }: LoadPlanOptions): LoadPlanResult {
  const errors: PlanError[] = [];
  const sources: Source[] = [];
  const report = (code: PlanError["code"], path: Path, message: string) => errors.push({ code, ...locate(sources, path), message });
  function read(source: string, file?: string, stack: string[] = []): Record<string, unknown> {
    const parsed = parseSource(source, file);
    sources.push(parsed);
    errors.push(...parsed.errors);
    if (parsed.errors.length) return {};
    let value: unknown;
    try { value = parsed.doc.toJS({ maxAliasCount: 100 }); }
    catch { report("yaml_syntax", [], "Nie można rozwinąć aliasów YAML"); return {}; }
    if (!isMap(value)) { report("invalid_value", [], "Plan musi być mapą YAML"); return {}; }
    const { extends: parent, ...own } = value;
    if (parent === undefined) return own;
    if (typeof parent !== "string") { report("invalid_value", ["extends"], "Nazwa szablonu musi być tekstem"); return own; }
    if (stack.includes(parent)) { report("unknown_template", ["extends"], `Cykliczne dziedziczenie szablonu \`${parent}\``); return own; }
    if (!Object.hasOwn(templates, parent)) { report("unknown_template", ["extends"], `Szablon \`${parent}\` nie istnieje`); return own; }
    return mergeMaps(read(templates[parent], parent, [...stack, parent]), own);
  }
  const raw = read(yamlSource);
  if (errors.length) return { ok: false, errors };
  const names: Set<string> = new Set(["dsl", ...planSections.map((section) => section.name)]);
  for (const name of Object.keys(raw)) {
    if (!names.has(name)) report("unknown_section", [name], name === "lighting"
      ? "Sekcja `lighting` wymaga modułu Dyspozytor, który nie jest włączony"
      : `Sekcja \`${name}\` wymaga modułu, który nie jest włączony`);
  }
  if (isMap(raw.settings)) {
    for (const [key, value] of Object.entries(raw.settings)) {
      if (isMap(value) && typeof value.type === "string" && !["weekly_schedule", "date_blocks", "date_list", "price_table", "duration", "number"].includes(value.type)) {
        report("unknown_setting_type", ["settings", key, "type"], `Typ ustawienia \`${value.type}\` nie istnieje`);
      }
    }
  }
  if (errors.length) return { ok: false, errors };
  const parsed = planSchema.safeParse(raw);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const path = issue.path.filter((v): v is string | number => typeof v === "string" || typeof v === "number");
      if (issue.code === "unrecognized_keys") {
        for (const key of issue.keys) report("unknown_field", [...path, key], `Nieznane pole \`${key}\``);
      } else report("invalid_value", path, `Nieprawidłowa wartość \`${path.join(".")}\`: ${issue.message}`);
    }
    return { ok: false, errors };
  }
  for (const [key, declaration] of Object.entries(parsed.data.settings)) {
    const limits = { granularity: parsed.data.calendar.granularity, ...declaration.limits,
      ...(declaration.min === undefined ? {} : { min: declaration.min }),
      ...(declaration.max === undefined ? {} : { max: declaration.max }) };
    const checked = settingTypes[declaration.type].validate(declaration.default, limits);
    if (!checked.success) for (const issue of checked.error.issues) {
      report("invalid_value", ["settings", key, "default", ...issue.path.filter((v): v is string | number => typeof v === "string" || typeof v === "number")],
        `Nieprawidłowa wartość ustawienia \`${key}\`: ${issue.message}`);
    }
  }
  if (errors.length) return { ok: false, errors };
  const model = compilePlan(parsed.data, report, settingKeys);
  return errors.length ? { ok: false, errors } : { ok: true, model };
}
