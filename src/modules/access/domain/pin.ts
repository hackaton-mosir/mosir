import { createHmac } from "node:crypto";

import { PIN_LENGTH, PIN_PATTERN, pinCombinations } from "@/src/contracts/access";

export type PinChoice = { pin: string; pinVersion: number; lookup: string };
export type ChoosePinInput = {
  secret: string; grantId: string; startVersion: number;
  taken: ReadonlySet<string>; lookupSecret: string; length?: number;
};

/** Secret is selected by the caller using the grant's persisted key_version. */
export function derivePin(secret: string, grantId: string, pinVersion: number, length: number = PIN_LENGTH.default): string {
  if (!secret || !grantId || !Number.isSafeInteger(pinVersion) || pinVersion < 0 ||
    !Number.isInteger(length) || length < PIN_LENGTH.min || length > PIN_LENGTH.max) {
    throw new RangeError("Invalid PIN derivation parameters");
  }
  const raw = createHmac("sha256", secret).update(`${grantId}:${pinVersion}`).digest();
  return String(raw.readUInt32BE(0) % pinCombinations(length)).padStart(length, "0");
}

/** Includes repeated digits and consecutive ascending/descending sequences with wrap. */
export function isWeakPin(pin: string): boolean {
  if (!PIN_PATTERN.test(pin) || /^(\d)\1+$/.test(pin)) return true;
  const digits = [...pin].map(Number);
  return [1, 9].some((step) => digits.slice(1).every((digit, index) =>
    digit === (digits[index] + step) % 10,
  ));
}

export function pinLookup(lookupSecret: string, pin: string): string {
  if (!lookupSecret || !PIN_PATTERN.test(pin)) throw new RangeError("Invalid PIN lookup parameters");
  return createHmac("sha256", lookupSecret).update(pin).digest("hex");
}

/** taken must contain active assignments on the locked devices in this grant's path. */
export function choosePin(input: ChoosePinInput): PinChoice {
  if (!Number.isSafeInteger(input.startVersion) || input.startVersion < 0 ||
    input.startVersion > Number.MAX_SAFE_INTEGER - 9) throw new RangeError("Invalid PIN version");
  for (let attempt = 0; attempt < 10; attempt++) {
    const pinVersion = input.startVersion + attempt;
    const pin = derivePin(input.secret, input.grantId, pinVersion, input.length);
    if (isWeakPin(pin)) continue;
    const lookup = pinLookup(input.lookupSecret, pin);
    if (!input.taken.has(lookup)) return { pin, pinVersion, lookup };
  }
  throw new Error("PIN allocation exhausted after 10 attempts");
}
