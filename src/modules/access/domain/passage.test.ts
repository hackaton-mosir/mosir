import { describe, expect, it } from "vitest";
import { passageActive, validatePassage } from "./passage";
const now = new Date("2026-12-15T10:00:00Z");
describe("passage mode", () => {
  it("uses a half-open interval and expires exactly at the deadline", () => {
    expect(passageActive(new Date(+now + 1), now)).toBe(true);
    expect(passageActive(now, now)).toBe(false);
    expect(passageActive(null, now)).toBe(false);
  });
  it("requires a reason and a future end within twelve hours", () => {
    expect(() => validatePassage(new Date(+now + 43_200_000), now, "Turniej")).not.toThrow();
    for (const until of [now, new Date(+now - 1), new Date(+now + 43_200_001), new Date("invalid")]) {
      expect(() => validatePassage(until, now, "Turniej")).toThrow();
    }
    expect(() => validatePassage(null, now, " ")).toThrow();
    expect(() => validatePassage(null, now, "Koniec lekcji")).not.toThrow();
  });
});
