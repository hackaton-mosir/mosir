import { scryptSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { DUMMY_HASH, hashPassword, passwordPolicy, verifyPassword } from "./password";

describe("staff passwords", () => {
  it("round-trips with the required cost and independently random 16-byte salts", async () => {
    const first = await hashPassword("sport-po-dzwonku-demo"), second = await hashPassword("sport-po-dzwonku-demo");
    expect(first).toMatch(/^scrypt\$32768\$8\$1\$[a-f0-9]{32}\$[a-f0-9]{128}$/);
    expect(first).not.toBe(second);
    expect(await verifyPassword("sport-po-dzwonku-demo", first)).toBe(true);
    expect(await verifyPassword("incorrect", first)).toBe(false);
    expect(await verifyPassword("incorrect", DUMMY_HASH)).toBe(false);
    expect(await verifyPassword("dummy-password-not-an-account", DUMMY_HASH)).toBe(true);
  });
  it("reads stored cost parameters rather than assuming today's defaults", async () => {
    const salt = Buffer.alloc(16, 1);
    const digest = scryptSync("password-for-old-cost", salt, 64, { N: 16384, r: 4, p: 2 }).toString("hex");
    expect(await verifyPassword("password-for-old-cost", `scrypt$16384$4$2$${salt.toString("hex")}$${digest}`)).toBe(true);
  });
  it.each(["", "garbage", DUMMY_HASH.replace("scrypt", "argon"), DUMMY_HASH.replace("32768", "999999999"),
    DUMMY_HASH.replace("32768", "32769"), DUMMY_HASH + "$extra", DUMMY_HASH.slice(0, -1), DUMMY_HASH.replace("$8$", "$0$")])("rejects malformed or unbounded hashes: %s", async (hash) => {
    expect(await verifyPassword("password", hash)).toBe(false);
  });
  it("enforces length and a short common-password deny list without composition rules", () => {
    for (const password of ["short", "123456789012", "Password1234", "aaaaaaaaaaaa", "x".repeat(257)]) expect(passwordPolicy(password)).toEqual(expect.any(String));
    expect(passwordPolicy("twelve words" + " about sport")).toBeNull();
    expect(passwordPolicy("sport-po-dzwonku-demo")).toBeNull();
  });
});
