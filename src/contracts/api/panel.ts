import { z } from "zod";
import { IdSchema, IntervalShape, LocalDateSchema, ServerTimeShape, UtcInstantSchema } from "./common";

export const SettingItemSchema = z.object({
  key: IdSchema,
  type: z.enum(["weekly_schedule", "date_blocks", "date_list", "price_table", "duration", "number"]),
  label: z.string(), help: z.string().optional(), owner: z.enum(["school", "operator"]),
  editable: z.boolean(), value: z.unknown(), version: z.number().int().nonnegative(),
  limits: z.object({ min: z.number().optional(), max: z.number().optional() }).optional(),
});
const LocalTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$|^24:00$/);
/** Facility calendar plan: fixed weekly school time and which settings feed each calendar layer. */
export const CalendarConfigSchema = z.object({
  timezone: z.string(),
  schoolWeekly: z.array(z.object({ days: z.array(z.number().int().min(1).max(7)), from: LocalTimeSchema, to: LocalTimeSchema })),
  keys: z.object({
    schoolBlocks: z.array(IdSchema), maintenance: IdSchema.nullable(),
    schoolDaysOff: IdSchema.nullable(), operatorHours: IdSchema,
  }),
});
export const SettingsResponseSchema = z.object({
  ...ServerTimeShape, items: z.array(SettingItemSchema), calendar: CalendarConfigSchema,
});
export const UpdateSettingRequestSchema = z.object({
  value: z.unknown().refine((value) => value !== undefined, "Wartość jest wymagana."),
  expectedVersion: z.number().int().nonnegative(),
}).strict();
export const UpdateSettingResponseSchema = z.object({
  ...ServerTimeShape, version: z.number().int().nonnegative(),
  conflicts: z.number().int().nonnegative(),
});
export const WeekViewQuerySchema = z.object({ from: LocalDateSchema, to: LocalDateSchema }).strict();
export const StaffCancelRequestSchema = z.object({
  reason: z.string().trim().min(1, "Podaj powód anulowania.").max(1000),
  occurrenceIds: z.array(z.uuid()).min(1).optional(),
}).strict();
export type StaffCancelRequest = z.infer<typeof StaffCancelRequestSchema>;
export const WeekViewSchema = z.object({
  ...ServerTimeShape,
  blocks: z.array(z.object({
    ...IntervalShape, kind: z.enum(["school", "maintenance"]), note: z.string().optional(),
  })),
  occurrences: z.array(z.object({
    id: IdSchema, reservationId: IdSchema, reservationShortCode: z.string(), cancellable: z.boolean(), ...IntervalShape,
    status: z.string(), paymentStatus: z.string(), holdExpiresAt: UtcInstantSchema.optional(),
  })),
});
export type SettingItem = z.infer<typeof SettingItemSchema>;
export type SettingsResponse = z.infer<typeof SettingsResponseSchema>;
export type CalendarConfig = z.infer<typeof CalendarConfigSchema>;
export type UpdateSettingRequest = z.infer<typeof UpdateSettingRequestSchema>;
export type UpdateSettingResponse = z.infer<typeof UpdateSettingResponseSchema>;
export type WeekViewQuery = z.infer<typeof WeekViewQuerySchema>;
export type WeekView = z.infer<typeof WeekViewSchema>;

export const ReportMonthSchema = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/, "Wybierz prawidłowy miesiąc.");
export const ReportQuerySchema = z.object({
  month: ReportMonthSchema.default("2026-11"), format: z.enum(["json", "csv"]).default("json"),
}).strict();
const ReportMetricsShape = {
  bookedHours: z.number().nonnegative(), sellableHours: z.number().nonnegative(),
  utilisationPct: z.number().nonnegative(), revenueGrosze: z.number().int().nonnegative(),
  incidents: z.object({ TAMPER: z.number().int().nonnegative(), BRUTE_FORCE: z.number().int().nonnegative(), LOW_BATTERY: z.number().int().nonnegative(), OFFLINE: z.number().int().nonnegative() }),
  incidentCount: z.number().int().nonnegative(),
};
const ReportCostShape = {
  operatingCostGrosze: z.number().int().nonnegative(), resultGrosze: z.number().int(),
  costPerSellableHourGrosze: z.number().nonnegative().nullable(),
  costPerBookedHourGrosze: z.number().nonnegative().nullable(),
};
const ReportMetricsSchema = z.object(ReportMetricsShape);
export const MonthlyReportResponseSchema = z.object({
  ...ServerTimeShape, month: ReportMonthSchema, timezone: z.literal("Europe/Warsaw"),
  facilities: z.array(z.object({ id: IdSchema, slug: IdSchema, name: z.string(), ...ReportMetricsShape, ...ReportCostShape,
    baseline: ReportMetricsSchema.nullable() })),
  totals: z.object({ ...ReportMetricsShape, ...ReportCostShape }), baseline: ReportMetricsSchema.nullable(),
  utilisationChangePp: z.number().nullable(), bookedHoursChangePct: z.number().nullable(),
});
export type MonthlyReport = z.infer<typeof MonthlyReportResponseSchema>;

// Plan obiektu (DSL): edytor w panelu. Błędy i ostrzeżenia niosą linię i kolumnę w YAML-u planu.
export const PlanErrorSchema = z.object({
  code: z.string(), line: z.number().int().positive(), column: z.number().int().positive(),
  message: z.string(),
});
const WeekRuleSchema = z.object({ days: z.array(z.number().int()), from: z.string(), to: z.string() });
export const PlanSummarySchema = z.object({
  name: z.string(), type: z.enum(["orlik", "sala", "basen"]), slug: z.string(), template: z.string().nullable(),
  resources: z.array(z.object({ name: z.string(), capacityLabel: z.string() })),
  booking: z.object({
    types: z.array(z.enum(["single", "recurring"])), slotMinutes: z.number(), granularityMinutes: z.number(),
    maxSlots: z.number(), leadMinutes: z.number(), horizonDays: z.number(), holdMinutes: z.number(),
    holdSettingKey: z.string().optional(), cancelUntilHours: z.number(), maxActiveHoldsPerEmail: z.number(),
    recurring: z.object({ horizonDays: z.number(), minOccurrences: z.number() }),
  }),
  schoolWeekly: z.array(WeekRuleSchema), schoolSettingKeys: z.array(z.string()),
  operatorHoursSettingKey: z.string(), pricingSettingKey: z.string(),
  settings: z.array(z.object({ key: z.string(), label: z.string(), type: z.string(), owner: z.enum(["school", "operator"]) })),
  devices: z.array(z.object({ name: z.string(), driver: z.string(), kind: z.string(), battery: z.number().optional() })),
  paths: z.array(z.object({ name: z.string(), points: z.array(z.object({ name: z.string(), device: z.string() })), label: z.array(z.string()) })),
  activePath: z.string(), valid: z.object({ beforeMinutes: z.number(), afterMinutes: z.number() }),
  rules: z.array(z.object({ name: z.string(), when: z.string() })),
  actions: z.array(z.object({ name: z.string(), label: z.string(), who: z.enum(["customer", "admin", "staff"]) })),
  /** Outgoing webhooks list the `secrets.*` names their request reads. */
  webhooks: z.array(z.object({ name: z.string(), dir: z.enum(["in", "out"]), secrets: z.array(z.string()) })),
  extraSchedules: z.array(z.object({ name: z.string(), label: z.string() })),
  messages: z.array(z.string()),
});
export const PlanVersionItemSchema = z.object({
  number: z.number().int().positive(), status: z.enum(["draft", "published", "archived"]),
  publishedAt: UtcInstantSchema.nullable(), createdBy: z.string().nullable(), yaml: z.string(),
});
export const PlanDictionarySchema = z.array(z.object({
  name: z.string(), description: z.string(), required: z.boolean(),
  fields: z.array(z.object({ name: z.string(), type: z.string(), required: z.boolean() })),
}));
export const PlanResponseSchema = z.object({
  ...ServerTimeShape, facilityId: IdSchema, canPublish: z.boolean(),
  current: PlanVersionItemSchema, versions: z.array(PlanVersionItemSchema),
  template: z.object({ name: z.string(), yaml: z.string() }).nullable(),
  legacyFormat: z.boolean().optional(),
  summary: PlanSummarySchema, dictionary: PlanDictionarySchema,
});
export const PlanCheckRequestSchema = z.object({ yaml: z.string().max(100_000) }).strict();
export const PlanCheckResponseSchema = z.object({
  ...ServerTimeShape, ok: z.boolean(), errors: z.array(PlanErrorSchema), warnings: z.array(PlanErrorSchema),
  summary: PlanSummarySchema.nullable(), changedSections: z.array(z.string()),
});
export const PlanPublishRequestSchema = z.object({
  yaml: z.string().max(100_000), expectedVersion: z.number().int().positive(),
}).strict();
export const PlanPublishResponseSchema = z.object({
  ...ServerTimeShape, number: z.number().int().positive(), changedSections: z.array(z.string()),
});
// Sekrety obiektu (`secrets.*` w planie). Wartość tylko wchodzi do serwera; z powrotem wraca najwyżej `hint`.
export const SecretNameSchema = z.string().regex(/^[a-z][a-z0-9_]{0,63}$/, "Nazwa: małe litery, cyfry i _, zaczyna się od litery.");
export const SecretItemSchema = z.object({
  name: z.string(), hint: z.string().nullable(), updatedAt: UtcInstantSchema, updatedBy: z.string().nullable(),
  /** False when the value was encrypted with a key the server no longer has: set it again. */
  readable: z.boolean(),
});
export const SecretsResponseSchema = z.object({ ...ServerTimeShape, items: z.array(SecretItemSchema), canEdit: z.boolean() });
export const PutSecretRequestSchema = z.object({ value: z.string().min(1).max(4096) }).strict();
export const PutSecretResponseSchema = z.object({ ...ServerTimeShape, name: z.string(), hint: z.string().nullable() });
export const WebhookTestRequestSchema = z.object({ yaml: z.string().max(100_000) }).strict();
export const WebhookTestResponseSchema = z.object({
  ...ServerTimeShape, ok: z.boolean(),
  /** What was (or would be) sent, with every secret value replaced by [sekret]. */
  request: z.object({ method: z.string(), url: z.string(), headers: z.record(z.string(), z.string()), body: z.string().optional() }).nullable(),
  response: z.object({ status: z.number().int(), attempts: z.number().int(), durationMs: z.number(), fields: z.record(z.string(), z.unknown()), excerpt: z.string() }).nullable(),
  error: z.object({ code: z.string(), message: z.string(), status: z.number().int().optional() }).nullable(),
});
export type SecretItem = z.infer<typeof SecretItemSchema>;
export type SecretsResponse = z.infer<typeof SecretsResponseSchema>;
export type WebhookTestResponse = z.infer<typeof WebhookTestResponseSchema>;
export type PlanError = z.infer<typeof PlanErrorSchema>;
export type PlanSummary = z.infer<typeof PlanSummarySchema>;
export type PlanVersionItem = z.infer<typeof PlanVersionItemSchema>;
export type PlanDictionary = z.infer<typeof PlanDictionarySchema>;
export type PlanResponse = z.infer<typeof PlanResponseSchema>;
export type PlanCheckResponse = z.infer<typeof PlanCheckResponseSchema>;
