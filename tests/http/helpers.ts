import { beforeAll, beforeEach, expect } from "vitest";
import { bootstrap } from "@/src/composition";
import { newId } from "@/src/core/ids";
import { withCtx } from "@/src/core/ctx";
import { setClock } from "@/src/core/clock";
import { ensureSimDevices, simDevices, simKeypad } from "@/src/modules/access";
import { createMockProvider, gatewayPay, processWebhook } from "@/src/modules/payments";
import { CreateReservationResponseSchema, ManageViewSchema, type CreateReservationRequest } from "@/src/contracts/api";
import { POST as reserve } from "@/app/api/v1/reservations/route";
import { GET as manage } from "@/app/api/v1/manage/[token]/route";
import { POST as login } from "@/app/api/v1/panel/session/route";
import { setupTestDb, truncateAll } from "../integration/helpers/db";
import { demoNow, seedDemoStructure } from "../integration/helpers/demo";

export { demoNow };
export const params = (value: Record<string, string>) => ({ params: Promise.resolve(value) });
export function request(path: string, method = "GET", body?: unknown, extraHeaders: Record<string, string> = {}) {
  return new Request(`http://localhost:3000/api/v1/${path}`, {
    method, headers: { "content-type": "application/json", "x-forwarded-for": newId(), ...extraHeaders },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
export async function responseBody(response: Response, status = 200) {
  const body: unknown = await response.json();
  expect(response.status, JSON.stringify(body)).toBe(status);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("x-correlation-id")).toBeTruthy();
  return body;
}
export function httpSetup() {
  const db = setupTestDb();
  let seed: Awaited<ReturnType<typeof seedDemoStructure>>;
  beforeAll(() => bootstrap());
  beforeEach(async () => {
    await truncateAll(db);
    seed = await seedDemoStructure(db);
    await db.transaction(async (tx) => {
      for (const id of Object.values(seed.facilities)) await ensureSimDevices(tx, id);
    });
    await setClock(demoNow, db);
  });
  return { db, get seed() { return seed; } };
}
export const singleInput = (overrides: Partial<CreateReservationRequest> = {}): CreateReservationRequest => ({
  type: "single", facilitySlug: "orlik-husarska", start: "2026-12-15T18:00:00Z", slots: 1,
  email: "resident@example.test", termsAccepted: true, ...overrides,
} as CreateReservationRequest);
export async function reserveHttp(input = singleInput(), key = newId(), headers: Record<string, string> = {}) {
  const response = await reserve(request("reservations", "POST", input, { "Idempotency-Key": key, ...headers }));
  return CreateReservationResponseSchema.parse(await responseBody(response, 201));
}
export const tokenOf = (held: { manageUrl: string }) => held.manageUrl.split("/").at(-1)!;
export async function manageHttp(token: string) {
  return ManageViewSchema.parse(await responseBody(await manage(request(`manage/${token}`), params({ token }))));
}
export async function payHttp(db: ReturnType<typeof setupTestDb>, paymentUrl: string | null) {
  expect(paymentUrl).toContain("/dev/bramka/");
  const id = paymentUrl!.split("/").at(-1)!;
  const provider = createMockProvider(db);
  let delivered = false;
  await gatewayPay(id, db, async (_url, rawBody, headers) => {
    expect(headers.get("X-Mock-Signature")).toMatch(/^t=\d+,v1=[a-f0-9]+$/);
    await processWebhook(db, provider, rawBody, headers);
    delivered = true;
  });
  expect(delivered).toBe(true);
}
export async function loginHttp(userId: string) {
  const response = await login(request("panel/session", "POST", { userId }));
  await responseBody(response);
  const cookie = response.headers.get("set-cookie");
  expect(cookie).toContain("HttpOnly");
  return cookie!.split(";")[0];
}
export async function keypad(db: ReturnType<typeof setupTestDb>, deviceId: string, pin: string) {
  return withCtx({ db }, (ctx) => simKeypad(ctx, deviceId, pin));
}
export async function locks(db: ReturnType<typeof setupTestDb>, slug: string) {
  return (await simDevices(db, slug)).filter((device) => device.kind === "lock");
}
