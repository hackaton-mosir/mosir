import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { route, json, rateLimit, isSameOrigin } from "./http";
import { DomainError } from "@/src/core/errors";
import { logger } from "@/src/core/logger";
import { encodeSession } from "./session";
import * as clock from "@/src/core/clock";

vi.mock("@/src/core/db", () => ({ db: { select: () => ({ from: () => ({ where: async () => [{ role: "school_admin", schoolId: null, sessionVersion: 1, disabledAt: null }] }) }) } }));
vi.mock("@/src/core/clock", async (original) => ({
  ...await original<typeof import("@/src/core/clock")>(), now: vi.fn(async () => new Date("2026-12-15T16:00:00Z")),
}));
beforeEach(() => vi.stubEnv("DEV_MODULES", "1"));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
const request = (body: string, url = "http://localhost/api/test") => new Request(url, { method: "POST", body });
it("returns flattened field validation errors, invalid JSON and domain errors without calling the handler", async () => {
  const handler = vi.fn();
  const post = route({ auth: "public", transaction: false, body: z.object({ email: z.email() }), handler });
  const invalid = await post(request('{"email":"bad"}'));
  expect(invalid.status).toBe(400);
  expect(await invalid.json()).toMatchObject({ error: "validation_failed", details: { fieldErrors: { email: expect.any(Array) } }, serverNow: "2026-12-15T16:00:00.000Z" });
  expect((await post(request("{"))).status).toBe(400);
  expect(handler).not.toHaveBeenCalled();
  const domain = route({ auth: "public", transaction: false, handler: () => { throw new DomainError("maintenance", { note: "remont" }); } });
  const response = await domain(new Request("http://localhost/api"));
  expect(response.status).toBe(422);
  expect(await response.json()).toMatchObject({ error: "maintenance", message: "Obiekt jest wtedy zamknięty: remont.", details: { note: "remont" } });
});
it("returns a logged errorId for unknown failures and propagates correlation IDs", async () => {
  const log = vi.spyOn(logger, "error").mockImplementation(() => {});
  const get = route({ auth: "public", transaction: false, handler: () => { throw new Error("private SQL details"); } });
  const response = await get(new Request("http://localhost/api", { headers: { "x-correlation-id": "test-correlation" } }));
  expect(response.status).toBe(500);
  const body = await response.json();
  expect(body).toMatchObject({ error: "internal_error", errorId: expect.any(String) });
  expect(body.message).toContain(body.errorId);
  expect(JSON.stringify(body)).not.toContain("SQL");
  expect(response.headers.get("x-correlation-id")).toBe("test-correlation");
  expect(log).toHaveBeenCalledWith("HTTP request failed", expect.objectContaining({ errorId: body.errorId, correlationId: "test-correlation" }));
});
it("404s dev routes before parsing bodies or calling handlers when disabled", async () => {
  // Keep production env valid, so the error response can still read the wall clock.
  vi.stubEnv("DEV_MODULES", "0");
  const handler = vi.fn();
  const post = route({ auth: "dev", transaction: false, body: z.object({ n: z.number() }), handler });
  const response = await post(request("bad"));
  expect(response.status).toBe(404);
  expect(handler).not.toHaveBeenCalled();
});
it("awaits Next RouteContext params, validates queries and preserves exact webhook raw bytes", async () => {
  const handler = vi.fn((_input, env) => ({ id: env.params.id, query: env.query, raw: env.rawBody }));
  const post = route({ auth: "public", transaction: false, rawBody: true, query: z.object({ n: z.coerce.number().int() }), handler });
  const raw = '{ "event": "paid" }\n';
  const response = await post(request(raw, "http://localhost/api?id=x&n=2"), { params: Promise.resolve({ id: "route-id" }) });
  expect(await response.json()).toMatchObject({ id: "route-id", query: { n: 2 }, raw });
  expect(handler).toHaveBeenCalledWith(raw, expect.any(Object));
});
it("checks staff/operator authorization and origin before executing mutations", async () => {
  const handler = vi.fn(() => ({}));
  const get = route({ auth: "operator", transaction: false, handler });
  expect((await get(new Request("http://localhost/api"))).status).toBe(401);
  const session = encodeSession({ userId: "00000000-0000-4000-8000-000000000001", sv: 1 });
  expect((await get(new Request("http://localhost/api", { headers: { cookie: `session=${session}` } }))).status).toBe(403);
  const post = route({ auth: "staff", transaction: false, handler });
  expect((await post(new Request("http://localhost/api", { method: "POST", headers: { cookie: `session=${session}`, origin: "https://evil.example" } }))).status).toBe(403);
  expect(handler).not.toHaveBeenCalled();
});
it("accepts the public APP_URL origin behind a port mapping, but no other origin", () => {
  vi.stubEnv("APP_URL", "http://localhost:3100");
  vi.stubEnv("NODE_ENV", "production");
  const from = (origin?: string) => new Request("http://localhost:3000/api", { method: "POST", headers: origin ? { origin } : {} });
  expect(isSameOrigin(from("http://localhost:3000"))).toBe(true);
  expect(isSameOrigin(from("http://localhost:3100"))).toBe(true);
  expect(isSameOrigin(from("https://evil.example"))).toBe(false);
  expect(isSameOrigin(from())).toBe(false);
});
it("validates parsed webhook JSON while retaining the signed original bytes", async () => {
  const post = route({ auth: "public", transaction: false, rawBody: true, body: z.object({ amount: z.number().int() }),
    handler: (input, env) => ({ amount: input.amount, raw: env.rawBody }),
  });
  const raw = '{ "amount" : 12000 }\n';
  expect(await (await post(request(raw))).json()).toMatchObject({ amount: 12000, raw });
  expect((await post(request('{"amount":"bad"}'))).status).toBe(400);
});
it("accepts an empty body for an empty request schema and rejects unrecognised keys", async () => {
  const post = route({ auth: "public", transaction: false, body: z.object({}).strict(), handler: (input) => ({ input }) });
  expect(await (await post(request(""))).json()).toMatchObject({ input: {} });
  expect((await post(request('{"unexpected":true}'))).status).toBe(400);
});
it("uses wall time for fixed rate-limit windows and preserves serverNow in json", async () => {
  const wall = vi.spyOn(clock, "wallNowMs").mockReturnValue(1000);
  rateLimit("unit-limiter", 2, 1000); rateLimit("unit-limiter", 2, 1000);
  expect(() => rateLimit("unit-limiter", 2, 1000)).toThrowError(expect.objectContaining({ code: "rate_limited" }));
  rateLimit("different-ip", 2, 1000);
  wall.mockReturnValue(2000);
  expect(() => rateLimit("unit-limiter", 2, 1000)).not.toThrow();
  expect(await (await json({ serverNow: "wrong", value: true }, 201)).json()).toEqual({ value: true, serverNow: "2026-12-15T16:00:00.000Z" });
  expect(await (await json({}, 204)).text()).toBe("");
});
