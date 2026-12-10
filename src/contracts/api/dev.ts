import { z } from "zod";
import { PIN_PATTERN } from "../access";
import { Iso, Slug } from "./common";

// Endpointy /api/v1/dev/* działają tylko przy DEV_MODULES=1 (inaczej 404).

// GET /api/v1/dev/clock → { now, offsetMinutes }
export const ClockResponse = z.object({ now: Iso, offsetMinutes: z.number() });
export type ClockResponse = z.infer<typeof ClockResponse>;

// POST /api/v1/dev/clock { set: ISO }
export const SetClockRequest = z.strictObject({ set: Iso });
export type SetClockRequest = z.infer<typeof SetClockRequest>;

// POST /api/v1/dev/clock/advance { minutes }
export const AdvanceClockRequest = z.strictObject({
  minutes: z.int().positive().max(60 * 24 * 60),
});
export type AdvanceClockRequest = z.infer<typeof AdvanceClockRequest>;

/** Odpowiedź obu zmian zegara. */
export const ClockChangeResponse = z.object({ from: Iso, to: Iso, jobsRun: z.int().nonnegative() });
export type ClockChangeResponse = z.infer<typeof ClockChangeResponse>;

// POST /api/v1/dev/reset → { now }
export const ResetResponse = z.object({ now: Iso });
export type ResetResponse = z.infer<typeof ResetResponse>;

// GET /api/v1/dev/sim/devices?facility=slug
export const SimDevicesQuery = z.strictObject({ facility: Slug.optional() });
export type SimDevicesQuery = z.infer<typeof SimDevicesQuery>;

export const SimDevice = z.object({
  id: z.uuid(),
  name: z.string(),
  facilitySlug: Slug,
  kind: z.enum(["lock", "switch", "intercom"]),
  online: z.boolean(),
  locked: z.boolean().optional(),
  batteryPct: z.int().min(0).max(100).optional(),
  keypadLockedUntil: Iso.optional(),
  switchOn: z.boolean().optional(),
  /** Kody wgrane na zamek. Bez PIN-ów: PIN sprawdza tylko serwer. */
  codes: z.array(z.object({ ref: z.string(), from: Iso, to: Iso, label: z.string() })).optional(),
});
export type SimDevice = z.infer<typeof SimDevice>;

export const SimDevicesResponse = z.object({ serverNow: Iso, devices: z.array(SimDevice) });
export type SimDevicesResponse = z.infer<typeof SimDevicesResponse>;

// POST /api/v1/dev/sim/devices/[id]/keypad { pin }
export const KeypadRequest = z.strictObject({ pin: z.string().regex(PIN_PATTERN) });
export type KeypadRequest = z.infer<typeof KeypadRequest>;

export const KeypadResponse = z.object({
  result: z.enum(["opened", "rejected"]),
  reason: z.enum(["unknown_code", "outside_window", "keypad_locked"]).optional(),
});
export type KeypadResponse = z.infer<typeof KeypadResponse>;

// POST …/connectivity { online } · …/battery { pct } · …/intercom {}
export const ConnectivityRequest = z.strictObject({ online: z.boolean() });
export type ConnectivityRequest = z.infer<typeof ConnectivityRequest>;
export const BatteryRequest = z.strictObject({ pct: z.int().min(0).max(100) });
export type BatteryRequest = z.infer<typeof BatteryRequest>;

// POST /api/v1/dev/gateway/[sessionId]/pay | fail | resend-webhook → 204
