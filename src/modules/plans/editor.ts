import { z } from "zod";
import { parseDocument } from "yaml";
import { asc, eq } from "drizzle-orm";
import type { DbExecutor } from "@/src/core/db";
import type { PlanDictionary, PlanSummary, PlanVersionItem } from "@/src/contracts/api";
import { planVersion, staffUser } from "@/src/db/schema";
import { loadPlan } from "./loader";
import { planSections } from "./schema";
import { locate, parseSource, sameJson } from "./source";
import type { FacilityModel, PlanError } from "./types";

/** Name of the template a plan `extends`, or null. Tolerates broken YAML (editor input). */
export function templateOf(yaml: string): string | null {
  try {
    const value = parseDocument(yaml).get("extends");
    return typeof value === "string" ? value : null;
  } catch {
    return null;
  }
}

/** What the plan means, in the shape the panel renders next to the editor. */
export function summarizePlan(model: FacilityModel, template: string | null): PlanSummary {
  const devices = new Map(model.access.devices.map((device) => [device.name, device]));
  const points = new Map(model.access.points.map((point) => [point.name, point]));
  return {
    name: model.name, type: model.type, slug: model.slug, template,
    resources: model.resources,
    booking: model.booking,
    schoolWeekly: model.calendar.schoolWeekly,
    schoolSettingKeys: model.calendar.schoolSettingKeys,
    operatorHoursSettingKey: model.calendar.operatorHoursSettingKey,
    pricingSettingKey: model.pricing.settingKey,
    settings: Object.values(model.settings).map(({ key, label, type, owner }) => ({ key, label, type, owner })),
    devices: model.access.devices.map(({ name, driver, kind, battery }) => ({ name, driver, kind, ...(battery === undefined ? {} : { battery }) })),
    paths: model.access.paths.map((path) => ({
      name: path.name, label: path.label,
      points: path.points.map((name) => ({ name, device: devices.get(points.get(name)?.device ?? "")?.name ?? "?" })),
    })),
    activePath: model.access.path,
    valid: model.access.valid,
  };
}

const FACILITY_FIELDS = ["slug", "urlSlug", "name", "type", "school", "address", "description", "amenities", "disciplines", "photoHue"] as const;
/** DSL sections whose compiled meaning differs between two plans. Order follows the DSL. */
export function changedSections(previous: FacilityModel, next: FacilityModel): string[] {
  const same = sameJson;
  const changes: [string, boolean][] = [
    ["facility", !same(FACILITY_FIELDS.map((key) => previous[key]), FACILITY_FIELDS.map((key) => next[key]))],
    ["resources", !same(previous.resources, next.resources)],
    ["calendar", !same(previous.calendar, next.calendar)],
    ["booking", !same(previous.booking, next.booking)],
    ["pricing", !same(previous.pricing, next.pricing)],
    ["settings", !same(previous.settings, next.settings)],
    ["access", !same(previous.access, next.access)],
  ];
  return changes.filter(([, changed]) => changed).map(([name]) => name);
}

export type PlanDraftCheck =
  | { ok: true; model: FacilityModel; errors: []; changedSections: string[] }
  | { ok: false; errors: PlanError[]; changedSections: [] };

/**
 * Validates a plan typed in the panel. On top of the loader it keeps the facility identity fixed:
 * the slug is in portal links and tickets, the school owns the facility.
 */
export function checkPlanDraft(yaml: string, options: { templates: Record<string, string>; current: FacilityModel; settingKeys?: readonly string[] }): PlanDraftCheck {
  const result = loadPlan(yaml, { templates: options.templates, settingKeys: options.settingKeys });
  if (!result.ok) return { ok: false, errors: result.errors, changedSections: [] };
  const sources = [parseSource(yaml)];
  const errors: PlanError[] = [];
  if (result.model.slug !== options.current.slug) {
    errors.push({ code: "invalid_value", ...locate(sources, ["facility", "slug"]),
      message: `Slug obiektu nie może się zmienić (\`${options.current.slug}\`): jest w linkach portalu i na biletach` });
  }
  if (result.model.school !== options.current.school) {
    errors.push({ code: "invalid_value", ...locate(sources, ["facility", "school"]),
      message: `Obiekt należy do szkoły \`${options.current.school}\`. Przeniesienie do innej szkoły robi operator poza planem` });
  }
  if (errors.length) return { ok: false, errors, changedSections: [] };
  return { ok: true, model: result.model, errors: [], changedSections: changedSections(options.current, result.model) };
}

export async function planVersions(db: DbExecutor, facilityId: string): Promise<PlanVersionItem[]> {
  const rows = await db.select({ number: planVersion.number, status: planVersion.status, publishedAt: planVersion.publishedAt,
    yaml: planVersion.yaml, createdBy: staffUser.name })
    .from(planVersion).leftJoin(staffUser, eq(staffUser.id, planVersion.createdBy))
    .where(eq(planVersion.facilityId, facilityId)).orderBy(asc(planVersion.number));
  return rows.map((row) => ({ ...row, publishedAt: row.publishedAt?.toISOString() ?? null })).reverse();
}

const SECTION_HELP: Record<string, string> = {
  dsl: "Wersja języka planu. W MVP zawsze 1.",
  extends: "Szablon bazowy. Mapy scalają się rekurencyjnie, listy i wartości proste z planu zastępują szablon.",
  facility: "Tożsamość obiektu: nazwa, adres, szkoła, opis w portalu.",
  resources: "Co się wynajmuje. W MVP jeden zasób: cały obiekt.",
  booking: "Model rezerwacji: długość slotu, wyprzedzenie, horyzont, czas na płatność, cykliczne.",
  calendar: "Warstwy kalendarza: stały grafik szkoły, blokady, godziny operatora, przerwy.",
  pricing: "Cennik: wskazanie ustawienia typu price_table.",
  access: "Wejście: aktywna ścieżka, rodzaj poświadczenia, okno ważności kodu.",
  settings: "Dane zmieniane w panelu. Plan deklaruje typ, właściciela (szkoła/operator) i wartość startową.",
  devices: "Urządzenia na obiekcie i ich sterowniki. Reguły nigdy nie widzą producenta.",
  access_points: "Punkty wejścia przypięte do urządzeń, w kolejności przejścia.",
  paths: "Ścieżki wejścia: lista punktów i instrukcje na bilecie.",
};

type JsonSchema = { type?: string; enum?: unknown[]; pattern?: string; anyOf?: JsonSchema[]; items?: JsonSchema;
  properties?: Record<string, JsonSchema>; required?: string[]; additionalProperties?: JsonSchema | boolean; const?: unknown };
function typeLabel(schema: JsonSchema): string {
  if (schema.anyOf) return [...new Set(schema.anyOf.map(typeLabel))].join(" | ");
  if (schema.const !== undefined) return JSON.stringify(schema.const);
  if (schema.enum) return schema.enum.map(String).join(" | ");
  if (schema.pattern?.startsWith("^settings")) return "settings.<klucz>";
  if (schema.pattern?.includes("(m|h|d)")) return "czas (30m, 2h, 7d)";
  if (schema.type === "integer" || schema.type === "number") return "liczba";
  if (schema.type === "string") return "tekst";
  if (schema.type === "array") return `lista ${schema.items ? typeLabel(schema.items) : ""}`.trim();
  if (schema.type === "object") return "mapa";
  return "dowolna";
}

let dictionary: PlanDictionary | undefined;
/**
 * The DSL vocabulary, generated from the zod sections the modules registered. A new module adds
 * its section to `planSections` and shows up here without touching the editor.
 */
export function planDictionary(): PlanDictionary {
  if (dictionary) return dictionary;
  const required = new Set(["facility", "resources", "booking", "calendar", "pricing", "access", "settings", "devices", "access_points", "paths"]);
  dictionary = [
    { name: "dsl", description: SECTION_HELP.dsl, required: false, fields: [] },
    { name: "extends", description: SECTION_HELP.extends, required: false, fields: [] },
    ...planSections.map(({ name, schema }) => {
      const json = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }) as JsonSchema;
      const [shape, prefix] = json.type === "array" && json.items ? [json.items, "[]."]
        : typeof json.additionalProperties === "object" && !json.properties ? [json.additionalProperties, "<nazwa>."]
          : [json, ""];
      const fields = Object.entries(shape.properties ?? {}).map(([field, value]) => ({
        name: `${prefix}${field}`, type: typeLabel(value), required: (shape.required ?? []).includes(field),
      }));
      if (!shape.properties && shape.anyOf) fields.push({ name: `${prefix.slice(0, -1)}`, type: typeLabel(shape), required: true });
      return { name, description: SECTION_HELP[name] ?? "", required: required.has(name), fields };
    }),
  ];
  return dictionary;
}
