import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { choosePin, derivePin, isWeakPin, pinLookup } from "./pin";

const input = {
  secret: "test-secret", grantId: "grant-1", startVersion: 1,
  taken: new Set<string>(), lookupSecret: "test-lookup-secret",
};

describe("deterministic access PIN", () => {
  it("U-A1 is six digits and follows HMAC-SHA256 uint32 BE modulo 1e6", () => {
    const pin = derivePin(input.secret, input.grantId, 1);
    expect(pin).toMatch(/^\d{6}$/);
    expect(pin).toBe(derivePin(input.secret, input.grantId, 1));
    const expected = createHmac("sha256", input.secret).update("grant-1:1").digest().readUInt32BE(0) % 1_000_000;
    expect(pin).toBe(String(expected).padStart(6, "0"));
    expect(derivePin(input.secret, input.grantId, 2)).not.toBe(pin);
  });
  it.each(["000000", "111111", "999999", "123456", "012345", "456789", "987654", "543210", "789012", "210987"])(
    "recognizes weak %s", (pin) => expect(isWeakPin(pin)).toBe(true),
  );
  it.each(["482903", "013947", "882094"])("accepts nonsequential %s", (pin) => {
    expect(isWeakPin(pin)).toBe(false);
  });
  it.each(["1234567", "12345", "abcdef", ""])("treats malformed PIN %s as weak", (pin) => {
    expect(isWeakPin(pin)).toBe(true);
  });
  it.each([["grant-1045265", "123456"], ["grant-1637657", "111111"]])(
    "U-A2 increments version when %s yields %s", (grantId, weak) => {
      expect(derivePin(input.secret, grantId, 1)).toBe(weak);
      const selected = choosePin({ ...input, grantId });
      expect(selected.pinVersion).toBeGreaterThan(1);
      expect(isWeakPin(selected.pin)).toBe(false);
      expect(selected.pin).toBe(derivePin(input.secret, grantId, selected.pinVersion));
    },
  );
  it("skips collisions and leaves the supplied lookup set untouched", () => {
    const first = choosePin(input);
    const taken = new Set([first.lookup]);
    const next = choosePin({ ...input, taken });
    expect(next.pinVersion).toBeGreaterThan(first.pinVersion);
    expect(next.lookup).not.toBe(first.lookup);
    expect(next.lookup).toBe(pinLookup(input.lookupSecret, next.pin));
    expect(taken.size).toBe(1);
  });
  it("stops after exactly ten candidates", () => {
    const taken = new Set(Array.from({ length: 10 }, (_, index) =>
      pinLookup(input.lookupSecret, derivePin(input.secret, input.grantId, index + 1)),
    ));
    expect(() => choosePin({ ...input, taken })).toThrow("10 attempts");
    const tenth = derivePin(input.secret, input.grantId, 10);
    expect(isWeakPin(tenth)).toBe(false);
    taken.delete(pinLookup(input.lookupSecret, tenth));
    expect(choosePin({ ...input, taken }).pinVersion).toBe(10);
  });
  it("U-A4 keeps existing grant PIN when a new secret version is introduced", () => {
    const secrets = new Map([[1, "old-test-secret"]]);
    const existing = { id: "old-grant", keyVersion: 1, pinVersion: 1 };
    const oldPin = derivePin(secrets.get(existing.keyVersion)!, existing.id, existing.pinVersion);
    secrets.set(2, "new-test-secret");
    expect(derivePin(secrets.get(existing.keyVersion)!, existing.id, existing.pinVersion)).toBe(oldPin);
    expect(derivePin(secrets.get(2)!, existing.id, existing.pinVersion)).not.toBe(oldPin);
  });
  it("uses a separate keyed HMAC for lookup", () => {
    const pin = "482903";
    expect(pinLookup(input.lookupSecret, pin)).toBe(createHmac("sha256", input.lookupSecret).update(pin).digest("hex"));
    expect(pinLookup(input.lookupSecret, pin)).toMatch(/^[a-f0-9]{64}$/);
    expect(pinLookup("another-test-secret", pin)).not.toBe(pinLookup(input.lookupSecret, pin));
  });
  it("rejects invalid versions and empty secrets", () => {
    for (const startVersion of [-1, 1.5, Number.MAX_SAFE_INTEGER]) {
      expect(() => choosePin({ ...input, startVersion })).toThrow(RangeError);
    }
    expect(() => derivePin("", input.grantId, 1)).toThrow(RangeError);
    expect(() => pinLookup("", "482903")).toThrow(RangeError);
    expect(() => pinLookup(input.lookupSecret, "invalid")).toThrow(RangeError);
  });
});
