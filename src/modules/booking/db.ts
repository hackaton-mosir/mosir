import { and, eq } from "drizzle-orm";
import { createHash, createHmac } from "node:crypto";
import type { Ctx } from "@/src/core/ctx";
import type { DbExecutor } from "@/src/core/db";
import { env } from "@/src/core/env";
import { DomainError } from "@/src/core/errors";
import { occurrence, reservation, resource } from "@/src/db/schema";
export type ReservationRow = typeof reservation.$inferSelect;
export type OccurrenceRow = typeof occurrence.$inferSelect;
export const hash = (value: string) => createHash("sha256").update(value).digest("hex");
/** 32-byte pseudorandom capability, reproducible for idempotent retries; only its peppered hash is stored. */
export const manageToken = (row: Pick<ReservationRow, "id" | "idempotencyKey"> & { manageTokenVersion?: number }) => {
  // Version 1 preserves every link issued before recovery was introduced.
  const version = (row.manageTokenVersion ?? 1) > 1 ? `:version:${row.manageTokenVersion}` : "";
  return createHmac("sha256", env.TOKEN_PEPPER).update(`booking:manage:v1:${row.id}:${row.idempotencyKey}${version}`).digest("base64url");
};
export const tokenHash = (token: string) => hash(token + env.TOKEN_PEPPER);
/** Odtwarza link zarządzania (np. do maila), bez przechowywania tokenu w bazie. */
export async function manageTokenFor(db: DbExecutor, reservationId: string): Promise<string | null> {
  const [row] = await db.select({ id: reservation.id, idempotencyKey: reservation.idempotencyKey, manageTokenVersion: reservation.manageTokenVersion }).from(reservation).where(eq(reservation.id, reservationId));
  return row ? manageToken(row) : null;
}
export async function findByToken(ctx: Ctx, token: string, options: { allowAnonymised?: boolean } = {}): Promise<ReservationRow> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new DomainError("not_found");
  const [row] = await ctx.tx.select().from(reservation).where(eq(reservation.manageTokenHash, tokenHash(token)));
  if (!row) throw new DomainError("not_found");
  if (row.email === null) {
    if (options.allowAnonymised) return row;
    throw new DomainError("reservation_anonymised");
  }
  if (row.manageTokenExpiresAt <= ctx.now) throw new DomainError("manage_link_expired");
  return row;
}
export async function occurrencesFor(db: DbExecutor, reservationId: string): Promise<OccurrenceRow[]> {
  return db.select().from(occurrence).where(eq(occurrence.reservationId, reservationId)).orderBy(occurrence.startsAt, occurrence.id);
}
export async function firstResource(db: DbExecutor, facilityId: string, name?: string) {
  const [row] = await db.select().from(resource).where(and(eq(resource.facilityId, facilityId), name ? eq(resource.name, name) : undefined)).orderBy(resource.name).limit(1);
  if (!row) throw new DomainError("not_found");
  return row;
}
