import { createHash } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { newStaffToken, staffTokenHash, STAFF_TOKEN_TTL } from "./staff-tokens";
import { getEnv } from "@/src/core/env";
afterEach(() => vi.unstubAllEnvs());
it("uses 32 random bytes, URL-safe encoding and a peppered SHA-256 digest", () => {
  vi.stubEnv("DEV_MODULES", "1");
  const tokens = Array.from({ length: 100 }, newStaffToken);
  expect(new Set(tokens).size).toBe(100);
  for (const token of tokens) {
    expect(token).toMatch(/^[\w-]{43}$/);
    expect(Buffer.from(token, "base64url")).toHaveLength(32);
  }
  const token = tokens[0], digest = staffTokenHash(token);
  expect(digest).toEqual(createHash("sha256").update(token + getEnv().TOKEN_PEPPER).digest());
  expect(digest).toHaveLength(32);
  vi.stubEnv("TOKEN_PEPPER", "a-different-pepper-with-at-least-32-characters");
  expect(staffTokenHash(token)).not.toEqual(digest);
  expect(STAFF_TOKEN_TTL).toEqual({ invite: 259200000, reset: 3600000 });
});
