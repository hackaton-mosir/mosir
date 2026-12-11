import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import type { Ctx } from "@/src/core/ctx";
import { getEnv } from "@/src/core/env";
import { DomainError } from "@/src/core/errors";
import { newId } from "@/src/core/ids";
import { staffToken, staffUser } from "@/src/db/schema";

export type StaffTokenPurpose = "invite" | "reset";
export const STAFF_TOKEN_TTL = { invite: 72 * 60 * 60_000, reset: 60 * 60_000 } as const;
export function staffTokenHash(token: string): Buffer {
  return createHash("sha256").update(token + getEnv().TOKEN_PEPPER).digest();
}
export function newStaffToken(): string { return randomBytes(32).toString("base64url"); }

/** Caller owns the transaction. The account lock orders issuance, consumption and disable. */
export async function issueStaffToken(ctx: Ctx, staffUserId: string, purpose: StaffTokenPurpose, createdBy?: string) {
  const [account] = await ctx.tx.select().from(staffUser).where(eq(staffUser.id, staffUserId)).for("update");
  if (!account || account.disabledAt) throw new DomainError("not_found");
  // A fresh reset also revokes outstanding invitations; re-inviting revokes previous invites.
  await ctx.tx.update(staffToken).set({ usedAt: ctx.now }).where(and(eq(staffToken.staffUserId, staffUserId), isNull(staffToken.usedAt),
    ...(purpose === "invite" ? [eq(staffToken.purpose, "invite")] : [])));
  const token = newStaffToken(), id = newId(), expiresAt = new Date(+ctx.now + STAFF_TOKEN_TTL[purpose]);
  await ctx.tx.insert(staffToken).values({ id, staffUserId, purpose, tokenHash: staffTokenHash(token), expiresAt, createdBy, createdAt: ctx.now });
  return { id, token, expiresAt };
}

/** Atomic compare-and-set. Throwing later rolls consumption back with the password update. */
export async function consumeStaffToken(ctx: Ctx, token: string, purpose?: StaffTokenPurpose) {
  if (!/^[\w-]{43}$/.test(token)) throw new DomainError("not_found");
  const hash = staffTokenHash(token);
  const [candidate] = await ctx.tx.select().from(staffToken).where(eq(staffToken.tokenHash, hash));
  if (!candidate) throw new DomainError("not_found");
  const [account] = await ctx.tx.select().from(staffUser).where(eq(staffUser.id, candidate.staffUserId)).for("update");
  if (!account || account.disabledAt) throw new DomainError("not_found");
  const [used] = await ctx.tx.update(staffToken).set({ usedAt: ctx.now }).where(and(eq(staffToken.id, candidate.id),
    isNull(staffToken.usedAt), gt(staffToken.expiresAt, ctx.now), ...(purpose ? [eq(staffToken.purpose, purpose)] : []))).returning();
  if (!used) throw new DomainError("not_found");
  return { account, purpose: used.purpose };
}
