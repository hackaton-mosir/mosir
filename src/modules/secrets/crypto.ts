/**
 * Envelope for facility secrets: AES-256-GCM with a random 12-byte IV. The facility id and the
 * secret name are authenticated data, so a ciphertext copied to another facility or name fails to open.
 */
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";

export type SecretKey = { key: Buffer; id: string };
export type Sealed = { ciphertext: string; keyId: string };
export class SecretKeyMismatch extends Error {
  constructor(readonly keyId: string) { super(`Secret was sealed with key ${keyId}`); }
}

/** 32-byte key from a configured secret; `id` (8 hex) is stored next to each value to detect key changes. */
export function deriveSecretKey(material: string): SecretKey {
  const key = Buffer.from(hkdfSync("sha256", material, "mosir", "facility-secrets/v1", 32));
  return { key, id: createHash("sha256").update(key).digest("hex").slice(0, 8) };
}

const aad = (facilityId: string, name: string) => Buffer.from(`${facilityId}\u0000${name}`, "utf8");

export function sealSecret(key: SecretKey, facilityId: string, name: string, value: string): Sealed {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key.key, iv);
  cipher.setAAD(aad(facilityId, name));
  const body = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return { ciphertext: Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64"), keyId: key.id };
}

/** Throws `SecretKeyMismatch` when the key changed, and the cipher's own error when the data was tampered with. */
export function openSecret(key: SecretKey, facilityId: string, name: string, sealed: Sealed): string {
  if (sealed.keyId !== key.id) throw new SecretKeyMismatch(sealed.keyId);
  const raw = Buffer.from(sealed.ciphertext, "base64");
  const decipher = createDecipheriv("aes-256-gcm", key.key, raw.subarray(0, 12));
  decipher.setAAD(aad(facilityId, name));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
}

/** What the panel may show of a value: the last 4 characters of a long one, nothing of a short one. */
export function secretHint(value: string): string | null {
  return value.length >= 16 ? value.slice(-4) : null;
}

/** Replaces every secret value in a text (error messages, response excerpts) with `[sekret]`. */
export function maskSecrets(text: string, values: Iterable<string>): string {
  // Longest first, so a value that contains another is masked whole.
  return [...values].filter((v) => v.length >= 4).sort((a, b) => b.length - a.length)
    .reduce((out, value) => out.split(value).join("[sekret]"), text);
}
