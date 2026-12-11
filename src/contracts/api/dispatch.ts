import { PIN_PATTERN } from "../access";
import { z } from "zod";
import { IdSchema, IntervalShape, ServerTimeShape, UtcInstantSchema } from "./common";

export const DeviceStateShape = {
  id: IdSchema, name: z.string(), online: z.boolean(), locked: z.boolean().optional(),
  passageUntil: UtcInstantSchema.optional(), kind: z.enum(["lock", "switch", "intercom"]).optional(),
  batteryPct: z.number().min(0).max(100).optional(),
};
const DispatchReservationSchema = z.object({ shortCode: z.string(), ...IntervalShape });
export const DispatchKpisSchema = z.object({
  date: z.string(), bookedHours: z.number().nonnegative(), revenueGrosze: z.number().int().nonnegative(),
  startedOccurrences: z.number().int().nonnegative(), attendedOccurrences: z.number().int().nonnegative(),
  damageReports: z.number().int().nonnegative(), openAlerts: z.number().int().nonnegative(),
});
export const DispatchOverviewSchema = z.object({
  ...ServerTimeShape,
  kpis: DispatchKpisSchema,
  facilities: z.array(z.object({
    slug: IdSchema, name: z.string(), light: z.enum(["on", "off"]).nullable(),
    current: DispatchReservationSchema.optional(), next: DispatchReservationSchema.optional(),
    devices: z.array(z.object(DeviceStateShape)),
    accessPoints: z.array(z.object({ id: z.uuid(), deviceName: z.string(), online: z.boolean() })),
  })),
  alerts: z.array(z.object({
    id: IdSchema, type: z.enum(["BRUTE_FORCE", "LOW_BATTERY", "OFFLINE", "DAMAGE", "TAMPER"]),
    severity: z.enum(["warning", "error"]), facilitySlug: IdSchema, deviceName: z.string(),
    openedAt: UtcInstantSchema, status: z.enum(["open", "acknowledged"]),
  })),
  intercomCalls: z.array(z.object({ id: IdSchema, facilitySlug: IdSchema, at: UtcInstantSchema })),
});
export const DispatchFeedQuerySchema = z.object({ since: UtcInstantSchema.optional() }).strict();
export const FeedEventSchema = z.object({
  id: IdSchema, at: UtcInstantSchema, type: z.string(),
  severity: z.enum(["info", "success", "warning", "error"]), text: z.string(),
});
export const DispatchFeedResponseSchema = z.object({
  ...ServerTimeShape, events: z.array(FeedEventSchema),
});
export const UnlockRequestSchema = z.object({ reason: z.string().trim().min(1) }).strict();
export const ServiceCodeRequestSchema = z.object({ accessPointId: z.uuid(), reason: z.string().trim().min(1).max(1000) }).strict();
export const ServiceCodeResponseSchema = z.object({
  ...ServerTimeShape, grantId: z.uuid(), accessPointId: z.uuid(), pin: z.string().regex(PIN_PATTERN), expiresAt: UtcInstantSchema,
});
export type ServiceCodeRequest = z.infer<typeof ServiceCodeRequestSchema>;
export type ServiceCodeResponse = z.infer<typeof ServiceCodeResponseSchema>;
// Unlock returns HTTP 204 and therefore has no JSON response schema.
export type DispatchOverview = z.infer<typeof DispatchOverviewSchema>;
export type DispatchFeedQuery = z.infer<typeof DispatchFeedQuerySchema>;
export type FeedEvent = z.infer<typeof FeedEventSchema>;
export type DispatchFeedResponse = z.infer<typeof DispatchFeedResponseSchema>;
export type UnlockRequest = z.infer<typeof UnlockRequestSchema>;

export const ServiceTaskStatusSchema = z.enum(["open", "in_progress", "done", "cancelled"]);
export const ServiceTasksQuerySchema = z.object({
  status: ServiceTaskStatusSchema.optional(), facilitySlug: IdSchema.optional(),
}).strict();
export const CompleteServiceTaskRequestSchema = z.object({ note: z.string().trim().min(1).max(2000) }).strict();
export const CancelServiceTaskRequestSchema = z.object({ reason: z.string().trim().min(1).max(2000) }).strict();
export const ServiceTasksResponseSchema = z.object({
  ...ServerTimeShape,
  tasks: z.array(z.object({
    id: z.uuid(), alertId: z.uuid().nullable(), alertType: z.string().nullable(),
    facilitySlug: IdSchema, facilityName: z.string(), deviceName: z.string().nullable(),
    description: z.string(), bring: z.array(z.string()), status: ServiceTaskStatusSchema,
    createdAt: UtcInstantSchema, assignedTo: z.uuid().nullable(), assigneeName: z.string().nullable(),
    completionNote: z.string().nullable(), cancellationReason: z.string().nullable(),
  })),
});
export type ServiceTaskStatus = z.infer<typeof ServiceTaskStatusSchema>;
export type ServiceTasksQuery = z.infer<typeof ServiceTasksQuerySchema>;
export type ServiceTasksResponse = z.infer<typeof ServiceTasksResponseSchema>;
export type ServiceTask = ServiceTasksResponse["tasks"][number];

export const PassageRequestSchema = z.object({ reason: z.string().trim().min(1).max(1000), until: UtcInstantSchema.nullable() }).strict();
export type PassageRequest = z.infer<typeof PassageRequestSchema>;
