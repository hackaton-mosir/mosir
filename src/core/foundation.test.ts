import { describe, expect, it } from "vitest";
import { parseEnv } from "./env";
import { DomainError, mapPgError, pgCode } from "./errors";
import { maskEmails, redact } from "./logger";

describe("foundation", () => {
  it("only permits demo defaults with DEV_MODULES=1", () => {
    expect(() => parseEnv({})).toThrow();
    expect(parseEnv({ DEV_MODULES: "1" }).APP_URL).toBe("http://localhost:3000");
    expect(() => parseEnv({ DEV_MODULES: "1", PIN_SECRET_V1: "short" })).toThrow();
    expect(() => parseEnv({ DEV_MODULES: "1", LOCK_CHANNEL_SECRET: "short" })).toThrow();
    const demo = parseEnv({ DEV_MODULES: "1" });
    expect(demo.LOCK_CHANNEL_SECRET.length).toBeGreaterThanOrEqual(32);
    expect(() => parseEnv({ ...demo, DEV_MODULES: "0", LOCK_CHANNEL_SECRET: undefined })).toThrow();
    expect(parseEnv({ ...demo, DEV_MODULES: "0" }).DEV_MODULES).toBe("0");
  });
  it("finds wrapped Postgres errors and handles cyclic causes", () => {
    expect(pgCode({ cause: { code: "23P01", constraint: "cal_no_double_booking" } })).toEqual({ code: "23P01", constraint: "cal_no_double_booking" });
    const circular: { cause?: unknown } = {};
    circular.cause = circular;
    expect(pgCode(circular)).toBeUndefined();
    expect(mapPgError({ cause: { code: "23P01" } })).toMatchObject({ code: "slot_taken", status: 409 });
    expect(new DomainError("clock_backwards").status).toBe(422);
  });
  it("masks email addresses and sensitive fields recursively", () => {
    expect(redact({ SESSION_SECRET: "secret", PIN_SECRET_V1: "secret", DATABASE_URL: "secret" })).toEqual({ SESSION_SECRET: "[redacted]", PIN_SECRET_V1: "[redacted]", DATABASE_URL: "[redacted]" });
    expect(maskEmails("failed for a+test@example.pl")).toBe("failed for [email]");
    expect(redact({ child: { email: "hello@example.org", pin: "123456", token: "abc" } })).toEqual({ child: { email: "[email]", pin: "[redacted]", token: "[redacted]" } });
  });
});
