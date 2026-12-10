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
  incidents: z.object({ BRUTE_FORCE: z.number().int().nonnegative(), LOW_BATTERY: z.number().int().nonnegative(), OFFLINE: z.number().int().nonnegative() }),
  incidentCount: z.number().int().nonnegative(),
};
const ReportMetricsSchema = z.object(ReportMetricsShape);
export const MonthlyReportResponseSchema = z.object({
  ...ServerTimeShape, month: ReportMonthSchema, timezone: z.literal("Europe/Warsaw"),
  facilities: z.array(z.object({ id: IdSchema, slug: IdSchema, name: z.string(), ...ReportMetricsShape,
    baseline: ReportMetricsSchema.nullable() })),
  totals: ReportMetricsSchema, baseline: ReportMetricsSchema.nullable(),
  utilisationChangePp: z.number().nullable(), bookedHoursChangePct: z.number().nullable(),
});
export type MonthlyReport = z.infer<typeof MonthlyReportResponseSchema>;
