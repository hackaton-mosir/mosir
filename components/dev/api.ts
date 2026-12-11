import { z } from "zod";

import {
  AdvanceClockRequestSchema, AmountSchema, BatteryRequestSchema,
  ClockChangeResponseSchema, ClockResponseSchema, ConnectivityRequestSchema,
  FacilitiesResponseSchema, GatewayActionRequestSchema, IdSchema,
  IntercomRequestSchema, KeypadRequestSchema, KeypadResponseSchema,
  ResetRequestSchema, ResetResponseSchema, ServerTimeShape, SetClockRequestSchema,
  SimDevicesResponseSchema, UtcInstantSchema,
} from "@/src/contracts/api";
import { ERROR_CODES, formatErrorMessage, type ErrorCode } from "@/src/contracts/errors";

// Supplemental read endpoints agreed with the dev backend; shared writes use frozen contracts.
export const GatewaySessionResponseSchema = z.object({
  ...ServerTimeShape,
  session: z.object({
    id: IdSchema, amount: AmountSchema,
    status: z.enum(["pending", "paid", "failed", "expired"]),
    expiresAt: UtcInstantSchema, returnUrl: z.string().min(1), description: z.string(),
  }),
});
export const MailboxResponseSchema = z.object({
  ...ServerTimeShape,
  messages: z.array(z.object({
    id: IdSchema, to: z.string(), subject: z.string(), body: z.string(), sentAt: UtcInstantSchema,
  })),
});
export const EngineStateResponseSchema = z.object({
  ...ServerTimeShape,
  pendingJobs: z.array(z.object({
    id: IdSchema, type: z.string(), runAt: UtcInstantSchema, attempts: z.number().int().nonnegative(),
  })),
  activeHolds: z.array(z.object({
    shortCode: z.string(), facilitySlug: IdSchema, holdExpiresAt: UtcInstantSchema,
  })),
  assignmentsToInstall: z.number().int().nonnegative(), failedJobs: z.number().int().nonnegative(),
});
export type GatewaySession = z.infer<typeof GatewaySessionResponseSchema>["session"];

export class DevApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
    this.name = "DevApiError";
  }
}

const ErrorSchema = z.object({ error: z.string(), message: z.string().optional() });
const base = "/api/v1";

async function request<T>(path: string, schema: z.ZodType<T>, init?: RequestInit): Promise<T>;
async function request(path: string, schema: null, init: RequestInit): Promise<void>;
async function request<T>(path: string, schema: z.ZodType<T> | null, init: RequestInit = {}) {
  let response: Response;
  try {
    response = await fetch(`${base}${path}`, {
      ...init, cache: "no-store", credentials: "same-origin",
      headers: { Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}) },
    });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new DevApiError("Nie udało się połączyć z API. Sprawdź połączenie i spróbuj ponownie.", 0);
  }
  if (!response.ok) {
    const parsed = ErrorSchema.safeParse(await response.json().catch(() => null));
    const code = parsed.success ? parsed.data.error : undefined;
    // The server message carries parameters such as the error id of internal_error.
    const message = code && ERROR_CODES.includes(code as ErrorCode)
      ? parsed.data?.message ?? formatErrorMessage(code as ErrorCode)
      : `API jest niedostępne (HTTP ${response.status}). Sprawdź, czy moduły demo są włączone.`;
    throw new DevApiError(message, response.status, code);
  }
  if (!schema && response.status === 204) return;
  if (!schema) throw new DevApiError("API zwróciło nieprawidłową odpowiedź: oczekiwano HTTP 204.", response.status);
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new DevApiError("Odpowiedź API nie pasuje do kontraktu. Odśwież stronę lub sprawdź serwer.", response.status);
  return parsed.data;
}

const post = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body) });
const devicePath = (id: string, action: string) => `/dev/sim/devices/${encodeURIComponent(id)}/${action}`;

const gatewayPath = (id: string) => `${id.includes(".") ? "/bramka" : "/dev/gateway"}/${encodeURIComponent(id)}`;

export const devApi = {
  clock: (signal?: AbortSignal) => request("/dev/clock", ClockResponseSchema, { signal }),
  setClock: (set: string) => request("/dev/clock", ClockChangeResponseSchema, post(SetClockRequestSchema.parse({ set }))),
  advanceClock: (minutes: number) => request("/dev/clock/advance", ClockChangeResponseSchema, post(AdvanceClockRequestSchema.parse({ minutes }))),
  reset: () => request("/dev/reset", ResetResponseSchema, post(ResetRequestSchema.parse({}))),
  facilities: (signal?: AbortSignal) => request("/facilities", FacilitiesResponseSchema, { signal }),
  devices: (facility?: string, signal?: AbortSignal) => request(
    `/dev/sim/devices${facility ? `?${new URLSearchParams({ facility })}` : ""}`, SimDevicesResponseSchema, { signal },
  ),
  keypad: (id: string, pin: string) => request(devicePath(id, "keypad"), KeypadResponseSchema, post(KeypadRequestSchema.parse({ pin }))),
  connectivity: (id: string, online: boolean) => request(devicePath(id, "connectivity"), null, post(ConnectivityRequestSchema.parse({ online }))),
  battery: (id: string, pct: number) => request(devicePath(id, "battery"), null, post(BatteryRequestSchema.parse({ pct }))),
  tamper: (id: string) => request(devicePath(id, "tamper"), null, post(IntercomRequestSchema.parse({}))),
  intercom: (id: string) => request(devicePath(id, "intercom"), null, post(IntercomRequestSchema.parse({}))),
  gatewaySession: (id: string, signal?: AbortSignal) => request(gatewayPath(id), GatewaySessionResponseSchema, { signal }),
  gatewayAction: (id: string, action: "pay" | "fail" | "resend-webhook") => request(
    `${gatewayPath(id)}/${action}`, null, post(GatewayActionRequestSchema.parse({})),
  ),
  mailbox: (signal?: AbortSignal) => request("/dev/mailbox", MailboxResponseSchema, { signal }),
  state: (signal?: AbortSignal) => request("/dev/state", EngineStateResponseSchema, { signal }),
};
