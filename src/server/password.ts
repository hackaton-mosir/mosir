import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const N = 2 ** 15, r = 8, p = 1, KEY_BYTES = 64;
function derive(password: string, salt: Buffer, cost: { N: number; r: number; p: number }): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_BYTES, { ...cost, maxmem: 128 * 1024 * 1024 }, (error, key) => error ? reject(error) : resolve(key));
  });
}
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, { N, r, p });
  return `scrypt$${N}$${r}$${p}$${salt.toString("hex")}$${key.toString("hex")}`;
}
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  const parts = hash.split("$");
  if (parts.length !== 6) return false;
  const [algorithm, n, block, parallel, salt, digest] = parts;
  const cost = { N: Number(n), r: Number(block), p: Number(parallel) };
  // Read stored parameters, but bound resource use even for a corrupted database hash.
  if (algorithm !== "scrypt" || ![n, block, parallel].every((v) => /^\d+$/.test(v))
    || !Number.isInteger(Math.log2(cost.N)) || cost.N < 16384 || cost.N > 65536
    || cost.r < 1 || cost.r > 8 || cost.p < 1 || cost.p > 2
    || !/^[a-f0-9]{32}$/.test(salt) || !/^[a-f0-9]{128}$/.test(digest)) return false;
  try { return timingSafeEqual(await derive(password, Buffer.from(salt, "hex"), cost), Buffer.from(digest, "hex")); }
  catch { return false; }
}
// A real scrypt hash: unknown, invited and disabled accounts still do the same expensive work.
export const DUMMY_HASH = "scrypt$32768$8$1$2f797f8475d946d5a33305ee956a184a$172eb8be61266bcde90687333df8531e4606f137ca61a175ed86b101efc355b4b9a060747348c44a8644e191ff5dca308ec5f069a37256e17c76c13ee3bbb8df";

const commonPasswords = new Set(["123456789012", "1234567890123", "12345678901234", "123456789012345", "1234567890123456", "password1234", "password12345", "qwerty123456", "qwertyuiop12", "abcdefghijkl", "haslo12345678"]);
/** null means valid; the message can be shown by the invitation/reset form. */
export function passwordPolicy(password: string): string | null {
  if (Array.from(password).length < 12) return "Hasło musi mieć co najmniej 12 znaków.";
  if (password.length > 256) return "Hasło może mieć najwyżej 256 znaków.";
  if (commonPasswords.has(password.toLowerCase()) || /^(.)\1+$/u.test(password)) return "Wybierz mniej popularne hasło.";
  return null;
}
