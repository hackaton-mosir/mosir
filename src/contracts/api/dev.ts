import { z } from "zod";
import { EmptyRequestSchema, IdSchema, ServerTimeShape, UtcInstantSchema } from "./common";
import { DeviceStateShape } from "./dispatch";

export const ClockResponseSchema = z.object({
  ...ServerTimeShape, now: UtcInstantSchema, offsetMinutes: z.number(),
});
export const SetClockRequestSchema = z.object({ set: UtcInstantSchema }).strict();
export const AdvanceClockRequestSchema = z.object({ minutes: z.number().int().positive() }).strict();
export const ClockChangeResponseSchema = z.object({
  ...ServerTimeShape, from: UtcInstantSchema, to: UtcInstantSchema,
  jobsRun: z.number().int().nonnegative(),
});
export const ResetRequestSchema = EmptyRequestSchema;
export const ResetResponseSchema = z.object({ ...ServerTimeShape, now: UtcInstantSchema });
export const SimDevicesQuerySchema = z.object({ facility: IdSchema.optional() }).strict();
export const SimDeviceSchema = z.object({
  ...DeviceStateShape, facilitySlug: IdSchema, kind: z.enum(["lock", "switch", "intercom"]),
  keypadLockedUntil: UtcInstantSchema.optional(), switchOn: z.boolean().optional(),
  codes: z.array(z.object({
    ref: IdSchema, from: UtcInstantSchema, to: UtcInstantSchema, label: z.string(),
  }).strict()).optional(),
});
export const SimDevicesResponseSchema = z.object({
  ...ServerTimeShape, devices: z.array(SimDeviceSchema),
});
// Accept malformed attempts too: the simulator must count them as rejected credentials.
export const KeypadRequestSchema = z.object({ pin: z.string().min(1).max(64) }).strict();
export const KeypadResponseSchema = z.object({
  ...ServerTimeShape, result: z.enum(["opened", "rejected"]),
  reason: z.enum(["unknown_code", "outside_window", "keypad_locked"]).optional(),
});
export const ConnectivityRequestSchema = z.object({ online: z.boolean() }).strict();
export const BatteryRequestSchema = z.object({ pct: z.number().min(0).max(100) }).strict();
export const IntercomRequestSchema = EmptyRequestSchema;
export const GatewayActionRequestSchema = EmptyRequestSchema;
// Actions without a documented JSON payload return HTTP 204.
export type ClockResponse = z.infer<typeof ClockResponseSchema>;
export type SetClockRequest = z.infer<typeof SetClockRequestSchema>;
export type AdvanceClockRequest = z.infer<typeof AdvanceClockRequestSchema>;
export type ClockChangeResponse = z.infer<typeof ClockChangeResponseSchema>;
export type ResetRequest = z.infer<typeof ResetRequestSchema>;
export type ResetResponse = z.infer<typeof ResetResponseSchema>;
export type SimDevicesQuery = z.infer<typeof SimDevicesQuerySchema>;
export type SimDevice = z.infer<typeof SimDeviceSchema>;
export type SimDevicesResponse = z.infer<typeof SimDevicesResponseSchema>;
export type KeypadRequest = z.infer<typeof KeypadRequestSchema>;
export type KeypadResponse = z.infer<typeof KeypadResponseSchema>;
export type ConnectivityRequest = z.infer<typeof ConnectivityRequestSchema>;
export type BatteryRequest = z.infer<typeof BatteryRequestSchema>;
export type IntercomRequest = z.infer<typeof IntercomRequestSchema>;
export type GatewayActionRequest = z.infer<typeof GatewayActionRequestSchema>;
