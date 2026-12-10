import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { choosePin, derivePin, isWeakPin, pinLookup } from "./pin";

const input = {
  secret: "test-secret", grantId: "grant-1", startVersion: 1,
  taken: new Set<string>(), lookupSecret: "test-lookup-secret",
};

describe("deterministic access PIN", () => {
  it.each([4, 5, 6, 7, 8])("U-A1 derives %i digits using HMAC-SHA256 uint32 BE", (length) => {
    const pin = derivePin(input.secret, input.grantId, 1, length);
    expect(pin).toMatch(new RegExp(`^\\d{${length}}$`));
    expect(pin).toBe(derivePin(input.secret, input.grantId, 1, length));
    const expected = createHmac("sha256", input.secret).update("grant-1:1").digest().readUInt32BE(0) % 10 ** length;
    expect(pin).toBe(String(expected).padStart(length, "0"));
    expect(derivePin(input.secret, input.grantId, 2, length)).not.toBe(pin);
  });
  it.each(["000000", "111111", "999999", "123456", "012345", "456789", "987654", "543210", "789012", "210987", "0000", "1234", "4321", "7890", "0987", "11111111", "78901234", "21098765"])(
    "recognizes weak %s", (pin) => expect(isWeakPin(pin)).toBe(true),
  );
  it.each(["482903", "013947", "882094", "0048", "01394", "0139472", "00481927"])("accepts nonsequential %s", (pin) => {
    expect(isWeakPin(pin)).toBe(false);
  });
  it.each(["123", "482903482", "abcdef", ""])("treats malformed PIN %s as weak", (pin) => {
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
  it.each([4, 5, 6, 7, 8])("skips collisions at length %i without mutating taken lookups", (length) => {
    const first = choosePin({ ...input, length });
    const taken = new Set([first.lookup]);
    const next = choosePin({ ...input, taken, length });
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
    for (const length of [3, 9, 4.5, NaN, Infinity]) {
      expect(() => derivePin(input.secret, input.grantId, 1, length)).toThrow(RangeError);
      expect(() => choosePin({ ...input, length })).toThrow(RangeError);
    }
    expect(() => derivePin("", input.grantId, 1)).toThrow(RangeError);
    expect(() => pinLookup("", "482903")).toThrow(RangeError);
    expect(() => pinLookup(input.lookupSecret, "invalid")).toThrow(RangeError);
  });
});
