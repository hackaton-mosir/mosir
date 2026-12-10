import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Boundaries only: Next request cookies, the account lookup and the server-only marker.
const accountLookup = vi.hoisted(() => vi.fn());
vi.mock("@/src/core/db", () => ({ db: { select: () => ({ from: () => ({ where: accountLookup }) }) } }));
const cookieStore = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "session" && cookieStore.value !== undefined ? { value: cookieStore.value } : undefined) }),
}));

import { getSessionUser, requireSessionUser } from "./dal";
import { encodeSession } from "./session";

const operator = { sv: 1, userId: "00000000-0000-4000-8000-000000000001", role: "operator" as const, schoolId: null };
const director = { sv: 1, userId: "00000000-0000-4000-8000-000000000002", role: "school_admin" as const, schoolId: "00000000-0000-4000-8000-000000000003" };

beforeEach(() => {
  vi.stubEnv("DEV_MODULES", "1");
  cookieStore.value = undefined;
  accountLookup.mockResolvedValue([{ role: director.role, schoolId: director.schoolId, sessionVersion: 1, disabledAt: null }]);
});
afterEach(() => vi.unstubAllEnvs());

describe("getSessionUser", () => {
  it("returns the signed-in user from the session cookie", async () => {
    cookieStore.value = encodeSession(director);
    await expect(getSessionUser()).resolves.toMatchObject(director);
  });

  it("returns null when there is no session cookie", async () => {
    await expect(getSessionUser()).resolves.toBeNull();
  });

  it("returns null for a forged or garbage cookie", async () => {
    cookieStore.value = "forged.value";
    await expect(getSessionUser()).resolves.toBeNull();
  });
});

describe("requireSessionUser", () => {
  it("returns the user when signed in and no role is required", async () => {
    cookieStore.value = encodeSession(operator);
    accountLookup.mockResolvedValue([{ role: operator.role, schoolId: null, sessionVersion: 1, disabledAt: null }]);
    await expect(requireSessionUser()).resolves.toMatchObject(operator);
  });

  it("returns the user when their role is among the allowed ones", async () => {
    cookieStore.value = encodeSession(director);
    await expect(requireSessionUser(["operator", "school_admin"])).resolves.toMatchObject(director);
  });

  it("rejects an anonymous visitor as unauthorized", async () => {
    await expect(requireSessionUser(["operator"])).rejects.toMatchObject({ name: "DomainError", code: "unauthorized" });
  });

  it("rejects a signed-in user with the wrong role as forbidden", async () => {
    cookieStore.value = encodeSession(director);
    await expect(requireSessionUser(["operator"])).rejects.toMatchObject({ name: "DomainError", code: "forbidden" });
  });
  it("rejects a revoked account in the server component DAL too", async () => {
    cookieStore.value = encodeSession(director);
    accountLookup.mockResolvedValue([{ role: director.role, schoolId: director.schoolId, sessionVersion: 2, disabledAt: null }]);
    await expect(getSessionUser()).resolves.toBeNull();
    await expect(requireSessionUser()).rejects.toMatchObject({ code: "unauthorized" });
  });
});
