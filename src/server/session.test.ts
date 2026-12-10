import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { encodeSession, decodeSession, readSession, requireStaff, sessionCookie, SESSION_MAX_AGE } from "./session";
import * as clock from "@/src/core/clock";

const user = { userId: "00000000-0000-4000-8000-000000000001", role: "school_admin" as const, schoolId: "00000000-0000-4000-8000-000000000002" };
beforeEach(() => vi.stubEnv("DEV_MODULES", "1"));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
describe("staff session", () => {
  it("round-trips an authenticated cookie using native Request and NextRequest cookies", () => {
    const token = encodeSession(user);
    for (const Req of [Request, NextRequest]) {
      const request = new Req("http://localhost/api", { headers: { cookie: `other=1; session=${token}` } });
      expect(readSession(request)).toMatchObject(user);
      expect(requireStaff(request, ["school_admin"])).toMatchObject(user);
      expect(() => requireStaff(request, ["operator"])).toThrowError(expect.objectContaining({ code: "forbidden" }));
    }
  });
  it("rejects tampered payloads, signatures, malformed and absent cookies", () => {
    const token = encodeSession(user);
    const [payload, signature] = token.split(".");
    const changed = Buffer.from(JSON.stringify({ ...user, role: "operator", exp: 9999999999 })).toString("base64url");
    expect(decodeSession(`${changed}.${signature}`)).toBeNull();
    expect(decodeSession(`${payload}.${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`)).toBeNull();
    for (const invalid of [undefined, "", "bad", "a.b.c", "a.$", "a.b", "x".repeat(3000)]) expect(decodeSession(invalid)).toBeNull();
    expect(() => requireStaff(new Request("http://localhost"))).toThrowError(expect.objectContaining({ code: "unauthorized" }));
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
});
