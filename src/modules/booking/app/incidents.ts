import { and, eq, lte } from "drizzle-orm";
import type { Ctx } from "@/src/core/ctx";
import type { DbExecutor } from "@/src/core/db";
import { DomainError } from "@/src/core/errors";
import { occurrence, reservation } from "@/src/db/schema";
import { findByToken, occurrencesFor } from "../db";
import { shortCode } from "../domain";

export async function incidentReservation(ctx: Ctx, token: string) {
  const row = await findByToken(ctx, token);
  return { ...row, occurrences: await occurrencesFor(ctx.tx, row.id) };
}
/** Lock the owned occurrence, serializing check-ins, reports and cancellation. */
export async function incidentOccurrence(ctx: Ctx, token: string, id: string) {
  const row = await findByToken(ctx, token);
  const [item] = await ctx.tx.select().from(occurrence).where(and(eq(occurrence.id, id), eq(occurrence.reservationId, row.id))).for("update");
  if (!item) throw new DomainError("not_found");
  // Re-read status after acquiring the lock; a cancellation may have committed while waiting.
  const [current] = await ctx.tx.select().from(reservation).where(eq(reservation.id, row.id));
  if (!["confirmed", "completed"].includes(current.status) || !["active", "completed"].includes(item.status)) throw new DomainError("wrong_status");
  return { ...item, facilityId: row.facilityId };
}
/** Metadata only; photos and customer text never cross this interface. */
export async function incidentPredecessors(db: DbExecutor, facilityId: string, before: Date) {
  return db.select({ id: occurrence.id, facilityId: reservation.facilityId, startsAt: occurrence.startsAt, endsAt: occurrence.endsAt,
    status: occurrence.status, reservationStatus: reservation.status }).from(occurrence)
    .innerJoin(reservation, eq(reservation.id, occurrence.reservationId))
    .where(and(eq(reservation.facilityId, facilityId), lte(occurrence.endsAt, before)));
}
export async function incidentBookingDetails(db: DbExecutor, id: string) {
  const [row] = await db.select({ reservationId: reservation.id, email: reservation.email, start: occurrence.startsAt, end: occurrence.endsAt })
    .from(occurrence).innerJoin(reservation, eq(reservation.id, occurrence.reservationId)).where(eq(occurrence.id, id));
  return row ? { ...row, shortCode: shortCode(row.reservationId) } : null;
}
