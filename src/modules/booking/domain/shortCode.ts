import { createHash } from "node:crypto";

const BASE32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** Six Crockford base32 characters, for display only; never use as an access token. */
export function shortCode(reservationId: string): string {
  if (!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(reservationId)) {
    throw new RangeError("Expected reservation UUID");
  }
  const digest = createHash("sha256").update(reservationId.toLowerCase()).digest();
  let value = digest.readUInt32BE(0) >>> 2;
  let code = "";
  for (let i = 0; i < 6; i++) {
    code = BASE32[value % 32] + code;
    value = Math.floor(value / 32);
  }
  return code;
}
