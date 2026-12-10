import { createHmac, timingSafeEqual } from "node:crypto";

export function signWebhook(secret: string, rawBody: string, unixSeconds: number): string {
  if (!secret || !Number.isSafeInteger(unixSeconds) || unixSeconds < 0) {
    throw new RangeError("Invalid webhook signing parameters");
  }
  const digest = createHmac("sha256", secret).update(`${unixSeconds}.${rawBody}`).digest("hex");
  return `t=${unixSeconds},v1=${digest}`;
}

/** Use wall clock seconds here, never the demo/business clock. Malformed input returns false. */
export function verifyWebhookSignature(
  secret: string, rawBody: string, header: string | null, wallNowSeconds: number,
): boolean {
  if (!secret || header === null || !Number.isFinite(wallNowSeconds)) return false;
  const match = /^t=(0|[1-9]\d{0,15}),v1=([a-fA-F0-9]{64})$/.exec(header);
  if (!match) return false;
  const timestamp = Number(match[1]);
  if (!Number.isSafeInteger(timestamp) || Math.abs(wallNowSeconds - timestamp) > 300) return false;
  const expected = createHmac("sha256", secret).update(`${match[1]}.${rawBody}`).digest();
  const actual = Buffer.from(match[2], "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
