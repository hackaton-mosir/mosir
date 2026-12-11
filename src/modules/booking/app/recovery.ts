import { and, eq, exists, gte, isNotNull } from "drizzle-orm";
import type { Ctx } from "@/src/core/ctx";
import { lockKeys } from "@/src/core/locks";
import { occurrence, reservation, facility } from "@/src/db/schema";
import { hash, manageToken, occurrencesFor, tokenHash } from "../db";

/** Same normalization/hash as hold(); plaintext is never needed for the lookup or queue. */
export const recoveryEmailHash = (email: string) => hash(email.trim().toLowerCase());

export async function recoverReservationLinks(ctx: Ctx, emailHash: string) {
  await lockKeys(ctx, [`recovery-email:${emailHash}`]);
  const cutoff = new Date(+ctx.now - 30 * 24 * 60 * 60_000);
  const eligible = and(eq(reservation.emailHash, emailHash), isNotNull(reservation.email),
    exists(ctx.tx.select({ id: occurrence.id }).from(occurrence).where(and(
      eq(occurrence.reservationId, reservation.id), gte(occurrence.endsAt, cutoff)))));
  const ids = await ctx.tx.select({ id: reservation.id }).from(reservation).where(eligible);
  // Retention and ordinary notification jobs use the same lock.
  await lockKeys(ctx, ids.map(({ id }) => `reservation-data:${id}`));
  const rows = await ctx.tx.select({ booking: reservation, facilityName: facility.name }).from(reservation)
    .innerJoin(facility, eq(facility.id, reservation.facilityId)).where(eligible).orderBy(reservation.createdAt, reservation.id);
  const links = [];
  for (const { booking, facilityName } of rows) {
    const periods = await occurrencesFor(ctx.tx, booking.id);
    const version = booking.manageTokenVersion + 1;
    const token = manageToken({ ...booking, manageTokenVersion: version });
    // Keep the original last-occurrence + 30 days boundary; recovery never extends retention.
    const expiresAt = new Date(Math.max(...periods.map((o) => +o.endsAt)) + 30 * 24 * 60 * 60_000);
    if (expiresAt <= ctx.now) continue;
    await ctx.tx.update(reservation).set({ manageTokenVersion: version, manageTokenHash: tokenHash(token),
      manageTokenExpiresAt: expiresAt }).where(eq(reservation.id, booking.id));
    links.push({ reservationId: booking.id, email: booking.email!, facilityName, token, previousToken: manageToken(booking),
      occurrences: periods.map((o) => ({ start: o.startsAt.toISOString(), end: o.endsAt.toISOString() })) });
  }
  return links;
}
