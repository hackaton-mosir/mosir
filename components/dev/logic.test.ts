import { describe, expect, it } from "vitest";
import {
  DEMO_TIMES, findGateLock, fromWarsawInput, keypadMessage,
  linkifyMessage, remainingSeconds, safeReturnPath, toWarsawInput,
} from "./logic";

describe("Warsaw demo clock input (process zone UTC+14)", () => {
  it("converts winter and summer wall times independently of browser timezone", () => {
    expect(fromWarsawInput("2026-12-15T18:55")).toBe(DEMO_TIMES.entry);
    expect(fromWarsawInput("2027-04-06T18:00")).toBe("2027-04-06T16:00:00.000Z");
    expect(toWarsawInput(DEMO_TIMES.afterLightsOff)).toBe("2026-12-15T21:06");
  });
  it.each(["", "2026-02-31T12:00", "2027-03-28T02:30", "2026-15-01T10:00"])("rejects invalid/nonexistent local time %s", (value) => {
    expect(() => fromWarsawInput(value)).toThrow();
  });
  it("rejects the ambiguous autumn DST hour", () => {
    expect(() => fromWarsawInput("2027-10-31T02:30")).toThrow("dwa razy");
  });
});

describe("payment countdown", () => {
  it("uses server time, elapsed browser time and resynchronizes after a clock jump", () => {
    const expires = "2026-12-15T16:15:00Z";
    expect(remainingSeconds(expires, "2026-12-15T16:00:00Z", 100, 1100)).toBe(899);
    expect(remainingSeconds(expires, "2026-12-15T16:14:59Z", 1100, 1100)).toBe(1);
    expect(remainingSeconds(expires, "2026-12-15T16:16:00Z", 1100, 1200)).toBe(0);
  });
});

describe("device feedback", () => {
  it("selects the gate rather than a sanitary lock", () => {
    expect(findGateLock([
      { id: "wc", name: "Zaplecze", kind: "lock", facilitySlug: "orlik-krasnicka", online: true },
      { id: "gate", name: "Brama", kind: "lock", facilitySlug: "orlik-krasnicka", online: true },
    ]).id).toBe("gate");
    expect(() => findGateLock([])).toThrow("bramy");
  });
  it("explains lockout in Warsaw time", () => {
    expect(keypadMessage({ serverNow: DEMO_TIMES.entry, result: "rejected", reason: "keypad_locked" }, "2026-12-15T18:00:00Z")).toBe("Klawiatura zablokowana do 19:00:00");
  });
});

describe("safe payment return and mailbox text", () => {
  it("accepts same-origin manage paths and rejects external/active redirects", () => {
    expect(safeReturnPath("/r/demo?payment=done", "https://demo.test")).toBe("/r/demo?payment=done");
    expect(safeReturnPath("https://demo.test/r/demo", "https://demo.test")).toBe("/r/demo");
    for (const path of ["javascript:alert(1)", "//evil.test", "https://evil.test/r/demo"]) {
      expect(() => safeReturnPath(path, "https://demo.test")).toThrow();
    }
  });
  it("links manage tokens and http URLs while preserving HTML as plain text", () => {
    const body = '<script>alert(1)</script> Bilet: /r/abc_123. https://demo.test/r/ticket!';
    const parts = linkifyMessage(body);
    expect(parts.map((part) => part.text).join("")).toBe(body);
    expect(parts.filter((part) => part.href).map((part) => part.href)).toEqual(["/r/abc_123", "https://demo.test/r/ticket"]);
    expect(linkifyMessage("javascript:alert(1)")).toEqual([{ text: "javascript:alert(1)" }]);
  });
});
