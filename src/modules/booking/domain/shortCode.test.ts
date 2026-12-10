import { describe, expect, it } from "vitest";
import { shortCode } from "./shortCode";

describe("reservation display code", () => {
  const id = "00000000-0000-4000-8000-00000000abcd";
  it("produces six deterministic Crockford base32 characters, independent of UUID casing", () => {
    expect(shortCode(id)).toMatch(/^[0-9A-HJKMNP-TV-Z]{6}$/);
    expect(shortCode(id)).toBe(shortCode(id));
    expect(shortCode(id.toUpperCase())).toBe(shortCode(id));
  });
  it("distinguishes known ids and rejects non-UUID input", () => {
    expect(shortCode(id)).not.toBe(shortCode("00000000-0000-4000-8000-00000000abce"));
    expect(() => shortCode("not-an-id")).toThrow(RangeError);
  });
});
