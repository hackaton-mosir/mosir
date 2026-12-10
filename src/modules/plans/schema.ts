import { z } from "zod";
import { isLocalTime, timeToMinutes } from "@/src/core/time";

const positive = z.number().int().positive();
const nonnegative = z.number().int().nonnegative();
export const duration = z.union([nonnegative, z.string().regex(/^\d+(m|h|d)$/)]).transform((v) => {
  if (typeof v === "number") return v;
  return parseInt(v, 10) * ({ m: 1, h: 60, d: 1440 }[v.slice(-1)] ?? 1);
});
const time = z.string().refine((v) => isLocalTime(v) || v === "24:00", "Nieprawidłowa godzina");
export const weekRuleSchema = z.object({
  days: z.array(z.number().int().min(1).max(7)).min(1), from: time, to: time,
}).strict().refine((v) => !(isLocalTime(v.from) || v.from === "24:00") || !(isLocalTime(v.to) || v.to === "24:00") || timeToMinutes(v.from) < timeToMinutes(v.to), "Koniec musi być po początku");
const reference = z.string().regex(/^settings\.[\w-]+$/);
const settingSchema = z.object({
  type: z.enum(["weekly_schedule", "date_blocks", "date_list", "price_table", "duration", "number"]),
  owner: z.enum(["school", "operator"]), label: z.string().min(1), help: z.string().default(""),
  default: z.unknown(), min: nonnegative.optional(), max: nonnegative.optional(),
  limits: z.object({ min: nonnegative.optional(), max: nonnegative.optional(), granularity: positive.optional() }).strict().default({}),
}).strict();

export const facilitySection = { name: "facility", schema: z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/), urlSlug: z.string().optional(), name: z.string().min(1),
  type: z.enum(["orlik", "sala", "basen"]), school: z.string().min(1), address: z.string().min(1),
  description: z.string().default(""), amenities: z.array(z.string()).default([]),
  disciplines: z.array(z.string()).default([]), photoHue: z.number().min(0).max(360).default(142),
}).strict() } as const;
export const resourcesSection = { name: "resources", schema: z.array(z.object({
  name: z.string().min(1), capacity_label: z.string().default("Cały obiekt"),
}).strict()).min(1) } as const;
export const bookingSection = { name: "booking", schema: z.object({
  types: z.array(z.enum(["single", "recurring"])), slot: duration.pipe(z.number().min(30).max(240)),
  max_slots: positive.max(8).default(1), lead_time: duration.default(30), horizon: duration.default(43200),
  hold: z.union([reference, duration]).default(15), cancel_until: duration.default(1440),
  max_active_holds_per_email: positive.default(3),
  recurring: z.object({ horizon: duration.default(259200), min_occurrences: positive.min(2).default(2) }).strict().default({ horizon: 259200, min_occurrences: 2 }),
}).strict() } as const;
export const calendarSection = { name: "calendar", schema: z.object({
  timezone: z.literal("Europe/Warsaw").default("Europe/Warsaw"), granularity: duration.pipe(positive).default(15),
  school: z.array(z.union([weekRuleSchema, reference])), operator: reference,
  maintenance: reference.optional(), school_days_off: reference.optional(),
}).strict() } as const;
export const pricingSection = { name: "pricing", schema: z.object({
  table: reference.optional(), currency: z.literal("PLN").default("PLN"),
}).strict() } as const;
export const accessSection = { name: "access", schema: z.object({
  path: z.string().min(1), credential: z.array(z.literal("pin")).min(1).default(["pin"]),
  valid: z.object({ before_minutes: nonnegative.default(10), after_minutes: nonnegative.default(5) }).strict().default({ before_minutes: 10, after_minutes: 5 }),
}).strict() } as const;
export const settingsSection = { name: "settings", schema: z.record(z.string(), settingSchema) } as const;
export const devicesSection = { name: "devices", schema: z.record(z.string(), z.object({
  driver: z.string(), kind: z.enum(["lock", "switch", "intercom"]),
  bring: z.string().optional(), battery: nonnegative.max(100).optional(),
}).strict()) } as const;
export const pointsSection = { name: "access_points", schema: z.record(z.string(), z.object({
  device: z.string(), position: nonnegative.optional(),
}).strict()) } as const;
export const pathsSection = { name: "paths", schema: z.record(z.string(), z.union([
  z.array(z.string()).min(1), z.object({ points: z.array(z.string()).min(1), label: z.array(z.string()).default([]) }).strict(),
])) } as const;

/** The registry is deliberately closed: dispatch/lighting is not installed in the MVP loader. */
export const planSections = [facilitySection, resourcesSection, bookingSection, calendarSection, pricingSection,
  accessSection, settingsSection, devicesSection, pointsSection, pathsSection] as const;
export const planSchema = z.object({
  dsl: z.literal(1).default(1),
  ...Object.fromEntries(planSections.map(({ name, schema }) => [name, schema])),
  facility: facilitySection.schema, resources: resourcesSection.schema, booking: bookingSection.schema,
  calendar: calendarSection.schema, pricing: pricingSection.schema, access: accessSection.schema,
  settings: settingsSection.schema, devices: devicesSection.schema, access_points: pointsSection.schema,
  paths: pathsSection.schema,
}).strict();
export type ParsedPlan = z.infer<typeof planSchema>;
