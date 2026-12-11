import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { encodeSession, decodeSession, readSession, requireStaff, sessionCookie, SESSION_MAX_AGE } from "./session";
import * as clock from "@/src/core/clock";

const accountLookup = vi.hoisted(() => vi.fn());
vi.mock("@/src/core/db", () => ({ db: { select: () => ({ from: () => ({ where: accountLookup }) }) } }));
const user = { sv: 1, userId: "00000000-0000-4000-8000-000000000001", role: "school_admin" as const, schoolId: "00000000-0000-4000-8000-000000000002" };
beforeEach(() => { vi.stubEnv("DEV_MODULES", "1"); accountLookup.mockResolvedValue([{ role: user.role, schoolId: user.schoolId, sessionVersion: 1, disabledAt: null }]); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
describe("staff session", () => {
  it("round-trips an authenticated cookie using native Request and NextRequest cookies", async () => {
    const token = encodeSession(user);
    for (const Req of [Request, NextRequest]) {
      const request = new Req("http://localhost/api", { headers: { cookie: `other=1; session=${token}` } });
      expect(readSession(request)).toEqual({ userId: user.userId, sv: 1, exp: expect.any(Number) });
      await expect(requireStaff(request, ["school_admin"])).resolves.toMatchObject(user);
      await expect(requireStaff(request, ["operator"])).rejects.toThrowError(expect.objectContaining({ code: "forbidden" }));
    }
  });
  it("rejects tampered payloads, signatures, malformed and absent cookies", async () => {
    const token = encodeSession(user);
    const [payload, signature] = token.split(".");
    const changed = Buffer.from(JSON.stringify({ ...user, role: "operator", exp: 9999999999 })).toString("base64url");
    expect(decodeSession(`${changed}.${signature}`)).toBeNull();
    expect(decodeSession(`${payload}.${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`)).toBeNull();
    for (const invalid of [undefined, "", "bad", "a.b.c", "a.$", "a.b", "x".repeat(3000)]) expect(decodeSession(invalid)).toBeNull();
    await expect(requireStaff(new Request("http://localhost"))).rejects.toThrowError(expect.objectContaining({ code: "unauthorized" }));
  });
  it("expires after exactly twelve hours of wall time, independent of the business clock", () => {
    const wall = vi.spyOn(clock, "wallNowMs").mockReturnValue(1_800_000_000_000);
    const token = encodeSession(user);
    expect(decodeSession(token)?.exp).toBe(1_800_000_000 + SESSION_MAX_AGE);
    wall.mockReturnValue(1_800_000_000_000 + SESSION_MAX_AGE * 1000 - 1);
    expect(decodeSession(token)).not.toBeNull();
    wall.mockReturnValue(1_800_000_000_000 + SESSION_MAX_AGE * 1000);
    expect(decodeSession(token)).toBeNull();
  });
  it("sets HttpOnly, SameSite=Lax, twelve-hour lifetime, and Secure outside localhost", () => {
    expect(sessionCookie(new Request("http://localhost"), "token")).toBe("session=token; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200");
    expect(sessionCookie(new Request("https://sport.example"), "token")).toContain("; Secure");
    expect(sessionCookie(new Request("http://127.0.0.1"), "", 0)).toContain("Max-Age=0");
  });
  it("rejects missing, disabled and version-revoked accounts and loads current privileges", async () => {
    const request = new Request("http://localhost", { headers: { cookie: `session=${encodeSession(user)}` } });
    for (const rows of [[], [{ role: user.role, sessionVersion: 1, disabledAt: new Date() }], [{ role: user.role, sessionVersion: 2, disabledAt: null }]]) {
      accountLookup.mockResolvedValueOnce(rows);
      await expect(requireStaff(request)).rejects.toMatchObject({ code: "unauthorized" });
    }
    accountLookup.mockResolvedValueOnce([{ role: "operator", schoolId: null, sessionVersion: 1, disabledAt: null }]);
    await expect(requireStaff(request, ["operator"])).resolves.toMatchObject({ role: "operator", schoolId: null });
  });
  it("accepts the previous secret only for verification and signs with the current one", () => {
    vi.stubEnv("SESSION_SECRET", "old-session-secret-at-least-32-characters");
    const old = encodeSession(user);
    vi.stubEnv("SESSION_SECRET_PREVIOUS", "old-session-secret-at-least-32-characters");
    vi.stubEnv("SESSION_SECRET", "new-session-secret-at-least-32-characters");
    expect(decodeSession(old)).not.toBeNull();
    const fresh = encodeSession(user);
    vi.stubEnv("SESSION_SECRET_PREVIOUS", undefined);
    expect(decodeSession(old)).toBeNull();
    expect(decodeSession(fresh)).not.toBeNull();
  });

});
