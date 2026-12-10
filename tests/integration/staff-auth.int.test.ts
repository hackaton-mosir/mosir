import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import { POST as login } from "@/app/api/v1/panel/login/route";
import { POST as revoke } from "@/app/api/v1/panel/session/revoke-all/route";
import { POST as demoLogin } from "@/app/api/v1/panel/session/route";
import { advance, now } from "@/src/core/clock";
import { getEnv } from "@/src/core/env";
import { newId } from "@/src/core/ids";
import { eventLog, school, staffUser } from "@/src/db/schema";
import { encodeSession, readSession } from "@/src/server/session";
import { hashPassword } from "@/src/server/password";
import { route } from "@/src/server/http";
import { setupTestDb, truncateAll } from "./helpers/db";

const db = setupTestDb();
const password = "haslo-do-testow-auth-123";
let hash: string, userId: string, email: string, schoolId: string;
beforeAll(async () => { hash = await hashPassword(password); });
beforeEach(async () => {
  await truncateAll(db);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-15T16:00:00Z"));
  userId = newId(); email = `${newId()}@example.test`; schoolId = newId();
  await db.insert(school).values({ id: schoolId, slug: schoolId, name: "School", address: "Lublin" });
  await db.insert(staffUser).values({ id: userId, email, name: "Operator", role: "operator", passwordHash: hash });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });
const request = (path: string, body?: unknown, cookie?: string, origin = "http://localhost:3000") => new Request(`http://localhost:3000/api/v1/${path}`, {
  method: body === undefined ? "GET" : "POST", headers: { origin, "content-type": "application/json", "x-forwarded-for": newId(), ...(cookie ? { cookie } : {}) },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});
const attempt = (input: Record<string, unknown> = {}) => login(request("panel/login", { email, password, ...input }));
const staffRoute = route({ auth: "staff", handler: (_input, ctx) => ({ role: ctx.session!.role, schoolId: ctx.session!.schoolId }) });
const operatorRoute = route({ auth: "operator", handler: () => ({}) });
const failure = { error: "unauthorized", message: "Nieprawidłowy e-mail lub hasło.", serverNow: "2026-12-15T16:00:00.000Z" };
async function cookieForLogin() {
  const response = await attempt();
  expect(response.status).toBe(303);
  return response.headers.get("set-cookie")!.split(";")[0];
}

describe("database-backed staff login", () => {
  it("logs in in production, normalizes email, redirects safely, resets failures and audits only the user ID", async () => {
    const env = getEnv();
    for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
    vi.stubEnv("DEV_MODULES", "0");
    await db.update(staffUser).set({ failedLogins: 3 }).where(eq(staffUser.id, userId));
    const response = await attempt({ email: `  ${email.toUpperCase()}  `, next: "/dyspozytor?status=open" });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/dyspozytor?status=open");
    const cookie = response.headers.get("set-cookie")!;
    expect(readSession(request("panel/facilities", undefined, cookie))).toEqual({ userId, sv: 1, exp: expect.any(Number) });
    expect(await (await staffRoute(request("test", undefined, cookie))).json()).toMatchObject({ role: "operator", schoolId: null });
    expect((await db.select().from(staffUser))[0]).toMatchObject({ failedLogins: 0, lockedUntil: null, lastLoginAt: await now(db) });
    const events = await db.select().from(eventLog);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: "staff.logged_in", subjectId: userId, payload: { staffUserId: userId } });
    expect(JSON.stringify(events)).not.toContain(email);
    expect(JSON.stringify(events)).not.toContain(password);
  });
  it("returns byte-identical failures for wrong password, missing, disabled and invited accounts", async () => {
    const responses = [await attempt({ password: "wrong" }), await attempt({ email: `${newId()}@example.test` })];
    await db.update(staffUser).set({ disabledAt: await now(db) }).where(eq(staffUser.id, userId));
    responses.push(await attempt());
    await db.update(staffUser).set({ disabledAt: null, passwordHash: null }).where(eq(staffUser.id, userId));
    responses.push(await attempt());
    const bodies = [];
    for (const response of responses) {
      expect(response.status).toBe(401);
      expect(response.headers.get("set-cookie")).toBeNull();
      bodies.push(await response.text());
    }
    expect(new Set(bodies).size).toBe(1);
    expect(JSON.parse(bodies[0])).toEqual(failure);
    expect(await db.select().from(eventLog)).toHaveLength(0);
  });
  it("locks on failure five across concurrent requests, denies correct attempt six, and unlocks after fifteen engine minutes", async () => {
    const attempts = await Promise.all(Array.from({ length: 5 }, () => attempt({ password: "wrong" })));
    expect(attempts.map((r) => r.status)).toEqual([401, 401, 401, 401, 401]);
    const [locked] = await db.select().from(staffUser);
    expect(locked).toMatchObject({ failedLogins: 5, lockedUntil: new Date("2026-12-15T16:15:00Z") });
    const sixth = await attempt();
    expect(sixth.status).toBe(401);
    expect(await sixth.json()).toEqual(failure);
    expect(await db.select().from(eventLog)).toMatchObject([{ type: "staff.login_locked", payload: { staffUserId: userId } }]);
    await advance(14, db);
    expect((await attempt()).status).toBe(401);
    await advance(1, db);
    expect((await attempt()).status).toBe(303);
    expect((await db.select().from(staffUser))[0]).toMatchObject({ failedLogins: 0, lockedUntil: null });
  });
  it("starts a new failure window after an expired lock", async () => {
    await db.update(staffUser).set({ failedLogins: 5, lockedUntil: new Date("2026-12-15T15:59:59Z") });
    expect((await attempt({ password: "wrong" })).status).toBe(401);
    expect((await db.select().from(staffUser))[0]).toMatchObject({ failedLogins: 1, lockedUntil: null });
  });
  it("limits both the IP and normalized email even when accounts do not exist", async () => {
    const missing = `${newId()}@example.test`;
    for (let i = 0; i < 15; i++) expect((await attempt({ email: missing, password: "wrong" })).status).toBe(401);
    expect((await attempt({ email: missing.toUpperCase(), password: "wrong" })).status).toBe(429);
    const ip = newId();
    for (let i = 0; i < 16; i++) {
      const req = request("panel/login", { email: `${newId()}@example.test`, password: "wrong" });
      req.headers.set("x-forwarded-for", ip);
      expect((await login(req)).status).toBe(i < 15 ? 401 : 429);
    }
  });
  it("rejects unsafe next destinations and login CSRF", async () => {
    const response = await attempt({ next: "//evil.example/panel" });
    expect(response.headers.get("location")).toBe("/panel");
    expect((await login(request("panel/login", { email, password }, undefined, "https://evil.example"))).status).toBe(403);
  });
});

describe("session revocation and live privileges", () => {
  it("rejects cookies immediately after disabling or deleting the account", async () => {
    const cookie = await cookieForLogin();
    expect((await staffRoute(request("test", undefined, cookie))).status).toBe(200);
    await db.update(staffUser).set({ disabledAt: await now(db) }).where(eq(staffUser.id, userId));
    expect((await staffRoute(request("test", undefined, cookie))).status).toBe(401);
    await db.delete(staffUser).where(eq(staffUser.id, userId));
    expect((await staffRoute(request("test", undefined, cookie))).status).toBe(401);
  });
  it("takes role and school from the row and rejects a cookie when role changes also bump its version", async () => {
    const cookie = await cookieForLogin();
    await db.update(staffUser).set({ role: "school_admin", schoolId }).where(eq(staffUser.id, userId));
    const response = await staffRoute(request("test", undefined, cookie));
    expect(await response.json()).toMatchObject({ role: "school_admin", schoolId });
    expect((await operatorRoute(request("test", undefined, cookie))).status).toBe(403);
    await db.update(staffUser).set({ sessionVersion: sql`${staffUser.sessionVersion} + 1` }).where(eq(staffUser.id, userId));
    expect((await staffRoute(request("test", undefined, cookie))).status).toBe(401);
  });
  it("revokes every device and clears the local cookie while allowing a fresh password login", async () => {
    const first = await cookieForLogin(), second = `session=${encodeSession({ userId, sv: 1 })}`;
    const response = await revoke(request("panel/session/revoke-all", {}, first));
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
    for (const cookie of [first, second]) expect((await staffRoute(request("test", undefined, cookie))).status).toBe(401);
    expect((await db.select().from(staffUser))[0].sessionVersion).toBe(2);
    const fresh = await cookieForLogin();
    expect((await staffRoute(request("test", undefined, fresh))).status).toBe(200);
    expect((await revoke(request("panel/session/revoke-all", {}))).status).toBe(401);
  });
  it("enforces object permissions and production Origin on cookie-authenticated mutations", async () => {
    const cookie = await cookieForLogin();
    const schoolSettings = route({ auth: { permission: "facility.settings.write" }, handler: () => ({}) });
    expect((await schoolSettings(request("settings", undefined, cookie))).status).toBe(403);
    const staffManage = route({ auth: { permission: "staff.manage" }, handler: () => ({}) });
    expect((await staffManage(request("accounts", undefined, cookie))).status).toBe(200);
    const req = request("panel/session/revoke-all", {}, cookie);
    req.headers.delete("origin");
    vi.stubEnv("NODE_ENV", "production");
    expect((await revoke(req)).status).toBe(403);
    expect((await revoke(request("panel/session/revoke-all", {}, cookie, "https://evil.example"))).status).toBe(403);
  });
  it("the demo picker also issues versioned cookies and cannot select a disabled account", async () => {
    const response = await demoLogin(request("panel/session", { userId }));
    expect(response.status).toBe(200);
    const cookie = response.headers.get("set-cookie")!;
    expect(readSession(request("test", undefined, cookie))).toMatchObject({ userId, sv: 1 });
    await db.update(staffUser).set({ disabledAt: await now(db) }).where(eq(staffUser.id, userId));
    expect((await demoLogin(request("panel/session", { userId }))).status).toBe(404);
  });
});
