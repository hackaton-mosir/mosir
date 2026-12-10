import { randomInt } from "node:crypto";

import { PIN_LENGTH } from "@/src/contracts/access";

/** Kody łatwe do zgadnięcia: same jednakowe cyfry albo ciąg rosnący lub malejący. */
export function isWeakPin(pin: string): boolean {
  const digits = [...pin].map(Number);
  const steps = digits.slice(1).map((d, i) => (d - digits[i] + 10) % 10);
  return steps.every((s) => s === 0) || steps.every((s) => s === 1) || steps.every((s) => s === 9);
}

/**
 * Losowy PIN o długości wybranej przez operatora obiektu, bez słabych kodów.
 * `random` do testów; domyślnie kryptograficzny `randomInt`.
 */
export function generatePin(length: number, random: (max: number) => number = randomInt): string {
  if (!Number.isInteger(length) || length < PIN_LENGTH.min || length > PIN_LENGTH.max) {
    throw new RangeError(`Długość PIN-u musi być od ${PIN_LENGTH.min} do ${PIN_LENGTH.max} cyfr`);
  }
  for (;;) {
    const pin = String(random(10 ** length)).padStart(length, "0");
    if (!isWeakPin(pin)) return pin;
  }
}
