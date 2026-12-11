import { and, asc, eq, inArray } from "drizzle-orm";
import type { Ctx } from "@/src/core/ctx";
import type { DbExecutor } from "@/src/core/db";
import { getEnv } from "@/src/core/env";
import { DomainError } from "@/src/core/errors";
import { newId } from "@/src/core/ids";
import { lockKeys } from "@/src/core/locks";
import { facilitySecret, staffUser } from "@/src/db/schema";
import { SecretKeyMismatch, deriveSecretKey, openSecret, sealSecret, secretHint, type SecretKey } from "./crypto";

export const SECRET_NAME = /^[a-z][a-z0-9_]{0,63}$/;
export const SECRET_MAX_LENGTH = 4096;

let cached: { material: string; key: SecretKey } | undefined;
/** `SECRETS_KEY` when set; otherwise derived from `TOKEN_PEPPER`, which deployments already keep stable. */
export function facilitySecretKey(): SecretKey {
  const env = getEnv();
  const material = env.SECRETS_KEY ?? env.TOKEN_PEPPER;
  if (cached?.material !== material) cached = { material, key: deriveSecretKey(material) };
  return cached.key;
}

export type SecretItem = { name: string; hint: string | null; updatedAt: Date; updatedBy: string | null; readable: boolean };

/** Names and metadata only; values never leave the server through this function. */
export async function listSecrets(db: DbExecutor, facilityId: string): Promise<SecretItem[]> {
  const key = facilitySecretKey();
  const rows = await db.select({ name: facilitySecret.name, hint: facilitySecret.hint, updatedAt: facilitySecret.updatedAt,
    updatedBy: staffUser.name, keyId: facilitySecret.keyId })
    .from(facilitySecret).leftJoin(staffUser, eq(staffUser.id, facilitySecret.updatedBy))
    .where(eq(facilitySecret.facilityId, facilityId)).orderBy(asc(facilitySecret.name));
  return rows.map(({ keyId, ...row }) => ({ ...row, readable: keyId === key.id }));
}

export async function secretNames(db: DbExecutor, facilityId: string): Promise<string[]> {
  return (await listSecrets(db, facilityId)).filter((item) => item.readable).map((item) => item.name);
}

function checkName(name: string) {
  if (!SECRET_NAME.test(name)) throw new DomainError("validation_failed", [{ path: ["name"], message: "Nazwa sekretu: małe litery, cyfry i _, zaczyna się od litery (najwyżej 64 znaki)." }]);
}

/** Sets or replaces a value. Surrounding whitespace from pasting is dropped. */
export async function putSecret(ctx: Ctx, input: { facilityId: string; name: string; value: string; actorId: string }) {
  checkName(input.name);
  const value = input.value.trim();
  if (!value || value.length > SECRET_MAX_LENGTH || /[\r\n]/.test(value)) {
    throw new DomainError("validation_failed", [{ path: ["value"], message: `Wartość: od 1 do ${SECRET_MAX_LENGTH} znaków, w jednej linii.` }]);
  }
  await lockKeys(ctx, [`secret:${input.facilityId}:${input.name}`]);
  const sealed = sealSecret(facilitySecretKey(), input.facilityId, input.name, value);
  const values = { ...sealed, hint: secretHint(value), updatedBy: input.actorId, updatedAt: ctx.now };
  const [existing] = await ctx.tx.select({ id: facilitySecret.id }).from(facilitySecret)
    .where(and(eq(facilitySecret.facilityId, input.facilityId), eq(facilitySecret.name, input.name)));
  if (existing) await ctx.tx.update(facilitySecret).set(values).where(eq(facilitySecret.id, existing.id));
  else await ctx.tx.insert(facilitySecret).values({ id: newId(), facilityId: input.facilityId, name: input.name, ...values });
  // The audit trail names the secret, never its value.
  await ctx.emit("secret.changed", { name: input.name, change: existing ? "replaced" : "added" }, { facilityId: input.facilityId });
  return { name: input.name, hint: values.hint };
}

export async function deleteSecret(ctx: Ctx, input: { facilityId: string; name: string }) {
  checkName(input.name);
  const removed = await ctx.tx.delete(facilitySecret)
    .where(and(eq(facilitySecret.facilityId, input.facilityId), eq(facilitySecret.name, input.name))).returning({ id: facilitySecret.id });
  if (!removed.length) throw new DomainError("not_found");
  await ctx.emit("secret.changed", { name: input.name, change: "deleted" }, { facilityId: input.facilityId });
}

/**
 * Plain values for the moment a request is sent. Missing names are listed, never guessed; a value sealed
 * with an older key counts as missing, so the caller reports "set it again" instead of sending garbage.
 */
export async function resolveSecrets(db: DbExecutor, facilityId: string, names: readonly string[]): Promise<{ values: Record<string, string>; missing: string[] }> {
  if (!names.length) return { values: {}, missing: [] };
  const key = facilitySecretKey();
  const rows = await db.select().from(facilitySecret)
    .where(and(eq(facilitySecret.facilityId, facilityId), inArray(facilitySecret.name, [...names])));
  const values: Record<string, string> = {};
  for (const row of rows) {
    try { values[row.name] = openSecret(key, facilityId, row.name, row); } catch (error) {
      if (!(error instanceof SecretKeyMismatch)) throw error;
    }
  }
  return { values, missing: names.filter((name) => !(name in values)) };
}
