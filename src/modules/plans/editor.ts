import { asc, eq } from "drizzle-orm";
import type { DbExecutor } from "@/src/core/db";
import type { PlanDictionary, PlanSummary, PlanVersionItem } from "@/src/contracts/api";
import { planVersion, staffUser } from "@/src/db/schema";
import {
  ACTION, ASK_TYPES, BUILTINS, BUILTIN_SCHEDULES, CUSTOMER_GROUPS, DEVICE_KINDS, DRIVERS, EMBEDS, FIELD_TYPES, FILTERS,
  PAYMENTS, QUERY, SCHEDULE, SETTABLE, SPACE, SPACE_OPTIONS, WEBHOOK, WEBHOOK_FIELD_TYPES, type MethodSpec,
} from "@/src/modules/dsl";
import type { FacilityCard } from "./types";
import { loadPlan } from "./loader";
import { sameJson } from "./source";
import type { CompiledFacilityModel, FacilityModel, PlanError } from "./types";

const CARD_FIELDS = ["slug", "urlSlug", "name", "type", "school", "address", "description", "amenities", "disciplines", "photoHue"] as const;
/** The CMS part of a facility model: what the plan cannot change. */
export function cardOf(model: FacilityModel): FacilityCard {
  return Object.fromEntries(CARD_FIELDS.map((key) => [key, model[key]])) as FacilityCard;
}

/** What the plan means, in the shape the panel renders next to the editor. */
export function summarizePlan(model: FacilityModel): PlanSummary {
  const points = new Map(model.access.points.map((point) => [point.name, point]));
  const { dsl } = model;
  return {
    name: model.name, type: model.type, slug: model.slug, template: null,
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
      // Points on a path always exist: the bridge builds both from the same space devices.
      points: path.points.map((name) => ({ name, device: points.get(name)!.device })),
    })),
    activePath: model.access.path,
    valid: model.access.valid,
    rules: (dsl?.rules ?? []).map((rule) => ({ name: rule.name, when: rule.when })),
    actions: Object.entries(dsl?.actions ?? {}).map(([name, action]) => ({ name, label: action.label, who: action.who })),
    // Plans compiled before secrets were tracked have no list; they are read as using none.
    webhooks: Object.entries(dsl?.webhooks ?? {}).map(([name, hook]) => ({ name, dir: hook.dir, secrets: hook.dir === "out" ? hook.secrets ?? [] : [] })),
    extraSchedules: Object.entries(dsl?.schedules ?? {}).filter(([, s]) => !s.builtin).map(([name, s]) => ({ name, label: s.label })),
    messages: Object.keys(dsl?.messages ?? {}),
  };
}

/** Parts of the plan whose compiled meaning differs between two versions. Order follows the DSL. */
export function changedSections(previous: FacilityModel, next: FacilityModel): string[] {
  const a = previous.dsl; const b = next.dsl;
  const changes: [string, boolean][] = [
    ["spaces", !sameJson([previous.resources, previous.booking, a?.spaces], [next.resources, next.booking, b?.spaces])],
    ["devices", !sameJson([previous.access, a?.devices ?? {}], [next.access, b?.devices ?? {}])],
    ["payment", !sameJson(a?.payment, b?.payment)],
    ["extra_schedules", !sameJson(a?.schedules ?? {}, b?.schedules ?? {})],
    ["extra_fields", !sameJson(a?.fields ?? {}, b?.fields ?? {})],
    ["webhooks", !sameJson(a?.webhooks ?? {}, b?.webhooks ?? {})],
    ["actions", !sameJson(a?.actions ?? {}, b?.actions ?? {})],
    ["rules", !sameJson((a?.rules ?? []).map((rule) => ({ ...rule, line: 0 })), (b?.rules ?? []).map((rule) => ({ ...rule, line: 0 })))],
    ["messages", !sameJson(a?.messages ?? {}, b?.messages ?? {})],
  ];
  return changes.filter(([, changed]) => changed).map(([name]) => name);
}

export type PlanDraftCheck =
  | { ok: true; model: CompiledFacilityModel; errors: []; warnings: PlanError[]; changedSections: string[] }
  | { ok: false; errors: PlanError[]; warnings: PlanError[]; changedSections: [] };

/**
 * Validates a plan typed in the panel against the facility card it will be published for.
 * With `secrets` (names set in the CMS) every `secrets.x` without a value is a warning.
 */
export function checkPlanDraft(yaml: string, options: { current: FacilityModel; secrets?: readonly string[] }): PlanDraftCheck {
  // Telemetry and service notes of devices belong to the CMS; carry them over so a publish keeps them.
  const devices = Object.fromEntries(options.current.access.devices.map(({ name, battery, bring }) => [name, { battery, bring }]));
  const result = loadPlan(yaml, { card: cardOf(options.current), seed: { devices }, ...(options.secrets ? { secrets: options.secrets } : {}) });
  if (!result.ok) return { ok: false, errors: result.errors, warnings: result.warnings, changedSections: [] };
  return { ok: true, model: result.model, errors: [], warnings: result.warnings, changedSections: changedSections(options.current, result.model) };
}

export async function planVersions(db: DbExecutor, facilityId: string): Promise<PlanVersionItem[]> {
  const rows = await db.select({ number: planVersion.number, status: planVersion.status, publishedAt: planVersion.publishedAt,
    yaml: planVersion.yaml, createdBy: staffUser.name })
    .from(planVersion).leftJoin(staffUser, eq(staffUser.id, planVersion.createdBy))
    .where(eq(planVersion.facilityId, facilityId)).orderBy(asc(planVersion.number));
  return rows.map((row) => ({ ...row, publishedAt: row.publishedAt?.toISOString() ?? null })).reverse();
}

type Field = { name: string; type: string; required: boolean };
const methodFields = (methods: Record<string, MethodSpec>): Field[] => Object.entries(methods).map(([name, spec]) => ({
  name, type: [spec.label, ...Object.entries(spec.params).map(([p, param]) => `${p}${param.required ? "" : "?"}`)].join(" · "), required: false,
}));
const list = (items: readonly string[]) => items.join(" | ");

let dictionary: PlanDictionary | undefined;
/** The DSL vocabulary for the panel, generated from the catalog the validator uses. */
export function planDictionary(): PlanDictionary {
  if (dictionary) return dictionary;
  dictionary = [
    { name: "spaces", required: true, description: "Co się wynajmuje. Opcje można nadpisać dla grupy klientów w sell.", fields: [
      ...SPACE_OPTIONS.map((name) => ({ name: `<nazwa>.${name}`, type: name === "slot" ? "czas (60m, 90m)" : name.endsWith("during") ? "lista grafików" : "wartość", required: false })),
      { name: "<nazwa>.devices", type: "lista urządzeń (kolejność przejścia)", required: false },
      { name: "<nazwa>.sell", type: list(CUSTOMER_GROUPS), required: false },
    ] },
    { name: "devices", required: false, description: "Urządzenia jako fasady: rodzaj + sterownik. Klucze i adresy są w CMS-ie.", fields: [
      { name: "<nazwa>.type", type: list(Object.keys(DEVICE_KINDS)), required: true },
      { name: "<nazwa>.driver", type: list(Object.keys(DRIVERS)), required: true },
      { name: "<nazwa>.accepts", type: "pin | qr", required: false },
      { name: "<nazwa>.only", type: "dark (światło)", required: false },
    ] },
    { name: "payment", required: false, description: "Domyślna płatność obiektu.", fields: [{ name: "payment", type: list(Object.keys(PAYMENTS)), required: false }] },
    { name: "extra_schedules", required: false, description: `Dodatkowe grafiki do wypełnienia w CMS-ie. Wbudowane: ${Object.keys(BUILTIN_SCHEDULES).join(", ")}.`, fields: [
      { name: "<nazwa>.label", type: "tekst", required: true }, { name: "<nazwa>.owner", type: "school | operator", required: false },
    ] },
    { name: "extra_fields", required: false, description: "Wartości, które dyrektor zmienia w CMS-ie bez publikowania planu.", fields: [
      { name: "<nazwa>.type", type: list(FIELD_TYPES), required: true }, { name: "<nazwa>.label", type: "tekst", required: true },
      { name: "<nazwa>.default", type: "wartość", required: false }, { name: "<nazwa>.owner", type: "school | operator", required: false },
    ] },
    { name: "webhooks", required: false, description: "Przychodzące (receive) i wychodzące (request albo curl).", fields: [
      { name: "<nazwa>.receive", type: `pole → ${list(WEBHOOK_FIELD_TYPES)}`, required: false },
      { name: "<nazwa>.request", type: "METODA https://…", required: false }, { name: "<nazwa>.curl", type: "komenda curl", required: false },
      { name: "<nazwa>.headers / body", type: "mapa z {{ }}", required: false }, { name: "<nazwa>.response", type: "pole → typ", required: false },
      { name: "<nazwa>.timeout / retry / on_error", type: "czas / liczba / kroki", required: false },
    ] },
    { name: "actions", required: false, description: "Nazwane kroki: link dla klienta albo przycisk w panelu.", fields: [
      { name: "<nazwa>.label", type: "tekst", required: true }, { name: "<nazwa>.who", type: "customer | admin | staff", required: true },
      { name: "<nazwa>.ask", type: `pole → ${list(ASK_TYPES)}`, required: false }, { name: "<nazwa>.do", type: "kroki", required: true },
    ] },
    { name: "rules", required: false, description: "Automatyzacje: when / if / do.", fields: [
      { name: "[].name", type: "zdanie opisujące skutek", required: true },
      { name: "[].when", type: "obiekt.zdarzenie · 2h before booking · every day 06:30", required: true },
      { name: "[].if", type: "wyrażenie", required: false }, { name: "[].do", type: "kroki", required: true },
      { name: "set", type: Object.keys(SETTABLE).join(", "), required: false },
    ] },
    { name: "messages", required: false, description: `Treści wiadomości. Wstawki: ${Object.keys(EMBEDS).map((e) => `@${e}`).join(", ")}. Filtry: ${FILTERS.join(", ")}.`, fields: [
      { name: "<nazwa>.subject", type: "tekst z {{ }}", required: false }, { name: "<nazwa>.body", type: "tekst z {{ }}, {% if %}", required: true },
    ] },
    ...Object.entries(DEVICE_KINDS).map(([kind, spec]) => ({ name: `urządzenie: ${kind}`, required: false,
      description: `Metody ${spec.label}a. Zdarzenia: ${spec.events.join(", ")}.${spec.props.length ? ` Właściwości: ${spec.props.join(", ")}.` : ""}`,
      fields: methodFields(spec.methods) })),
    { name: "przestrzeń", required: false, description: `Właściwości: ${SPACE.props.join(", ")}.`, fields: methodFields(SPACE.methods) },
    { name: "grafik", required: false, description: `Właściwości: ${SCHEDULE.props.join(", ")}. Zdarzenia: ${SCHEDULE.events.join(", ")}.`, fields: [] },
    { name: "booking", required: false, description: `Właściwości: ${BUILTINS.booking.props.join(", ")}. Zdarzenia: ${BUILTINS.booking.events.join(", ")}.`, fields: methodFields(BUILTINS.booking.methods) },
    { name: "bookings.where(…)", required: false, description: `Filtry: ${QUERY.filters.join(", ")}. Wynik: ${QUERY.props.join(", ")}.`, fields: methodFields(QUERY.methods) },
    { name: "customer", required: false, description: `Właściwości: ${BUILTINS.customer.props.join(", ")}.`, fields: methodFields(BUILTINS.customer.methods) },
    { name: "ticket", required: false, description: `Właściwości: ${BUILTINS.ticket.props.join(", ")}.`, fields: methodFields(BUILTINS.ticket.methods) },
    { name: "admin, dispatcher", required: false, description: "Powiadomienia obsługi.", fields: methodFields(BUILTINS.dispatcher.methods) },
    { name: "webhook i akcja", required: false, description: "Webhook wychodzący wysyła się, akcję uruchamia.", fields: methodFields({ send: WEBHOOK.send, run: ACTION.run }) },
  ];
  return dictionary;
}
