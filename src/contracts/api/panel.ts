import { z } from "zod";
import { IdSchema, IntervalShape, LocalDateSchema, ServerTimeShape, UtcInstantSchema } from "./common";

export const SettingItemSchema = z.object({
  key: IdSchema,
  type: z.enum(["weekly_schedule", "date_blocks", "date_list", "price_table", "duration"]),
  label: z.string(), help: z.string().optional(), owner: z.enum(["school", "operator"]),
  editable: z.boolean(), value: z.unknown(), version: z.number().int().nonnegative(),
  limits: z.object({ min: z.number().optional(), max: z.number().optional() }).optional(),
});
export const SettingsResponseSchema = z.object({
  ...ServerTimeShape, items: z.array(SettingItemSchema),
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
export type UpdateSettingRequest = z.infer<typeof UpdateSettingRequestSchema>;
export type UpdateSettingResponse = z.infer<typeof UpdateSettingResponseSchema>;
export type WeekViewQuery = z.infer<typeof WeekViewQuerySchema>;
export type WeekView = z.infer<typeof WeekViewSchema>;
