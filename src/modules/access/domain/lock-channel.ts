import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";

export type LockCommand =
  | { type: "installCode"; pin: string; from: string; to: string; ref?: string }
  | { type: "removeCode"; ref: string }
  | { type: "remoteUnlock"; reason: string }
  | { type: "setSwitch"; on: boolean };

export type LockEnvelope = {
  version: 1;
  deviceId: string;
  nonce: string;
  issuedAt: number;
  iv: string;
  ciphertext: string;
  mac: string;
};

export const LOCK_COMMAND_MAX_AGE_MS = 60_000;
const FUTURE_SKEW_MS = 5_000;
export class LockChannelError extends Error {
  constructor() { super("Odrzucono komendę urządzenia"); }
}

/** Separate HKDF contexts prevent reuse of encryption material as the MAC key. */
function keys(secret: string, deviceId: string) {
  if (secret.length < 32 || !deviceId) throw new LockChannelError();
  const derive = (purpose: string, size: number) => Buffer.from(hkdfSync(
    "sha256", secret, "mosir-lock-channel-v1", JSON.stringify([deviceId, purpose]), size,
  ));
  return { aes: derive("aes-128-ctr", 16), hmac: derive("hmac-sha256", 32) };
}

/** Fixed ordering and JSON framing authenticate metadata without ambiguous concatenation. */
function authenticatedBytes(e: Omit<LockEnvelope, "mac">) {
  return JSON.stringify([e.version, e.deviceId, e.nonce, e.issuedAt, e.iv, e.ciphertext]);
}

export function sealLockCommand(secret: string, deviceId: string, command: LockCommand, now: number): LockEnvelope {
  if (!Number.isSafeInteger(now)) throw new LockChannelError();
  const key = keys(secret, deviceId);
  const iv = randomBytes(16);
  const cipher = createCipheriv("aes-128-ctr", key.aes, iv);
  const envelope = {
    version: 1 as const, deviceId, nonce: randomBytes(16).toString("hex"), issuedAt: now,
    iv: iv.toString("hex"),
    ciphertext: Buffer.concat([cipher.update(JSON.stringify(command), "utf8"), cipher.final()]).toString("hex"),
  };
  return { ...envelope, mac: createHmac("sha256", key.hmac).update(authenticatedBytes(envelope)).digest("hex") };
}

function isCommand(value: unknown): value is LockCommand {
  if (!value || typeof value !== "object") return false;
  const c = value as Record<string, unknown>;
  switch (c.type) {
    case "installCode": return typeof c.pin === "string" && typeof c.from === "string" && Number.isFinite(Date.parse(c.from)) && typeof c.to === "string" && Number.isFinite(Date.parse(c.to)) && (c.ref === undefined || typeof c.ref === "string");
    case "removeCode": return typeof c.ref === "string";
    case "remoteUnlock": return typeof c.reason === "string";
    case "setSwitch": return typeof c.on === "boolean";
    default: return false;
  }
}

/** No state mutation: the device must remember the nonce synchronously before applying the command. */
export function openLockCommand(secret: string, deviceId: string, envelope: LockEnvelope, now: number, seenNonces: ReadonlySet<string>): LockCommand {
  if (!envelope || envelope.version !== 1 || envelope.deviceId !== deviceId ||
    !Number.isSafeInteger(now) || !Number.isSafeInteger(envelope.issuedAt) ||
    typeof envelope.nonce !== "string" || !/^[a-f0-9]{32}$/.test(envelope.nonce) ||
    typeof envelope.iv !== "string" || !/^[a-f0-9]{32}$/.test(envelope.iv) ||
    typeof envelope.ciphertext !== "string" || !/^(?:[a-f0-9]{2}){1,8192}$/.test(envelope.ciphertext) ||
    typeof envelope.mac !== "string" || !/^[a-f0-9]{64}$/.test(envelope.mac)) throw new LockChannelError();
  const key = keys(secret, deviceId);
  const expected = createHmac("sha256", key.hmac).update(authenticatedBytes(envelope)).digest();
  if (!timingSafeEqual(expected, Buffer.from(envelope.mac, "hex"))) throw new LockChannelError();
  if (now - envelope.issuedAt > LOCK_COMMAND_MAX_AGE_MS || envelope.issuedAt - now > FUTURE_SKEW_MS || seenNonces.has(envelope.nonce)) throw new LockChannelError();
  const decipher = createDecipheriv("aes-128-ctr", key.aes, Buffer.from(envelope.iv, "hex"));
  let command: unknown;
  try {
    command = JSON.parse(Buffer.concat([decipher.update(Buffer.from(envelope.ciphertext, "hex")), decipher.final()]).toString("utf8"));
  } catch { throw new LockChannelError(); }
  if (!isCommand(command)) throw new LockChannelError();
  return command;
}
