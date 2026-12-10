import { describe, expect, it } from "vitest";
import { toMinutes, validateHoldMinutes, validateOperatorHours, validatePinLength, validatePrice, validateTimeRange } from "./settings";

describe("validateTimeRange", () => {
  it("accepts a valid half-open range", () => {
    expect(validateTimeRange({ from: "15:30", to: "22:00" })).toBeNull();
  });
  it("rejects end before or equal start", () => {
    expect(validateTimeRange({ from: "20:00", to: "20:00" })).toBe("Koniec musi być po początku");
  });
  it("rejects malformed times", () => {
    expect(validateTimeRange({ from: "25:00", to: "26:00" })).toMatch(/GG:MM/);
  });
});

describe("validateOperatorHours", () => {
  it("blocks weekday hours overlapping school time", () => {
    expect(validateOperatorHours({ from: "14:00", to: "20:00" }, true)).toMatch(/lekcje/);
  });
  it("allows early hours at weekends", () => {
    expect(validateOperatorHours({ from: "08:00", to: "20:00" }, false)).toBeNull();
  });
});

describe("validatePrice", () => {
  it.each([["", "Podaj cenę w złotych"], ["0", "Cena musi być większa od 0"], ["99,5", "Cena w pełnych złotych"]])(
    "rejects %s",
    (input, message) => expect(validatePrice(input)).toBe(message),
  );
  it("accepts whole złoty", () => expect(validatePrice("120")).toBeNull());
});

describe("validateHoldMinutes", () => {
  it("accepts 15", () => expect(validateHoldMinutes(15)).toBeNull());
  it("rejects 45", () => expect(validateHoldMinutes(45)).toBe("Od 5 do 30 minut"));
});

describe("toMinutes", () => {
  it("throws on invalid", () => expect(() => toMinutes("x")).toThrow());
});

describe("validatePinLength", () => {
  it.each([4, 6, 8])("accepts %i", (n) => expect(validatePinLength(n)).toBeNull());
  it.each([3, 9, 5.5])("rejects %s", (n) => expect(validatePinLength(n)).toBe("Od 4 do 8 cyfr"));
});
