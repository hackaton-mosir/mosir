import { describe, expect, it } from "vitest";
import { deriveSecretKey, maskSecrets, openSecret, sealSecret, secretHint, SecretKeyMismatch } from "./crypto";

const key = deriveSecretKey("test-material-that-is-long-enough-000000");
const facility = "00000000-0000-4000-8000-000000000001";

describe("facility secrets envelope", () => {
  it("round-trips a value and never stores it in plain text", () => {
    const sealed = sealSecret(key, facility, "token", "sk_live_abcdef123456");
    expect(sealed.ciphertext).not.toContain("sk_live");
    expect(Buffer.from(sealed.ciphertext, "base64").toString("utf8")).not.toContain("abcdef");
    expect(openSecret(key, facility, "token", sealed)).toBe("sk_live_abcdef123456");
  });

  it("uses a fresh IV, so the same value seals differently each time", () => {
    expect(sealSecret(key, facility, "token", "x").ciphertext).not.toBe(sealSecret(key, facility, "token", "x").ciphertext);
  });

  it("a ciphertext moved to another facility or name does not open", () => {
    const sealed = sealSecret(key, facility, "token", "wartosc");
    expect(() => openSecret(key, "00000000-0000-4000-8000-000000000002", "token", sealed)).toThrow();
    expect(() => openSecret(key, facility, "inny", sealed)).toThrow();
  });

  it("a changed key is reported as such, not as garbage", () => {
    const sealed = sealSecret(key, facility, "token", "wartosc");
    const other = deriveSecretKey("another-material-that-is-long-enough-0000");
    expect(other.id).not.toBe(key.id);
    expect(() => openSecret(other, facility, "token", sealed)).toThrow(SecretKeyMismatch);
  });

  it("shows at most the last 4 characters, and only of long values", () => {
    expect(secretHint("sk_live_abcdef123456")).toBe("3456");
    expect(secretHint("krotki")).toBeNull();
  });

  it("masks every value in a text, longest first", () => {
    expect(maskSecrets("Bearer abcd1234 i abcd1234XYZ, a też abc", ["abcd1234", "abcd1234XYZ", "abc"]))
      .toBe("Bearer [sekret] i [sekret], a też abc");
  });
});
