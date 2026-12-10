import { describe, expect, it } from "vitest";
import { generatePin, isWeakPin } from "./pin";

describe("isWeakPin", () => {
  it.each(["0000", "111111", "1234", "123456", "7890", "4321", "654321", "0987"])("rejects %s", (pin) => {
    expect(isWeakPin(pin)).toBe(true);
  });
  it.each(["4821", "7316", "482193", "13579246"])("accepts %s", (pin) => {
    expect(isWeakPin(pin)).toBe(false);
  });
});

describe("generatePin", () => {
  it.each([4, 6, 8])("returns exactly %i digits, as the operator configured", (length) => {
    expect(generatePin(length)).toMatch(new RegExp(`^\\d{${length}}$`));
  });

  it("keeps leading zeros", () => {
    expect(generatePin(6, () => 4821)).toBe("004821");
  });

  it("draws again instead of returning a weak PIN", () => {
    const draws = [123456, 111111, 482193];
    expect(generatePin(6, () => draws.shift()!)).toBe("482193");
  });

  it.each([3, 9, 4.5])("refuses length %s outside 4–8", (length) => {
    expect(() => generatePin(length)).toThrow(RangeError);
  });
});
