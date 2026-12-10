import { and, eq, gt, inArray, lte } from "drizzle-orm";
import type { Ctx } from "@/src/core/ctx";
import type { EventHandler } from "@/src/core/events";
import type { JobHandler } from "@/src/core/jobs";
import { lockKeys } from "@/src/core/locks";
import { reservation, occurrence } from "@/src/db/schema";
import { markConfirmed, release } from "@/src/modules/calendar";
import { occurrencesFor, type ReservationRow } from "../db";
import { transitionOccurrence, transitionReservation } from "../domain";
export async function expireReservation(ctx: Ctx, row: ReservationRow, reason: "no_payment" | "school_block") {
  const next = transitionReservation(row.status, "expire");
  if (typeof next !== "string") return;
  const [changed] = await ctx.tx.update(reservation).set({ status: next, cancelReason: reason })
    .where(and(eq(reservation.id, row.id), eq(reservation.status, "held"), reason === "no_payment" ? lte(reservation.holdExpiresAt, ctx.now) : undefined)).returning();
  if (!changed) return;
  await release(ctx, (await occurrencesFor(ctx.tx, row.id)).map((o) => o.id));
  await ctx.cancelJobs(`hold:${row.id}`);
  await ctx.emit("reservation.expired", { reservationId: row.id, reason }, { facilityId: row.facilityId, subjectId: row.id });
}
export async function expireDue(ctx: Ctx, resourceId?: string): Promise<void> {
  const rows = await ctx.tx.select().from(reservation).where(and(eq(reservation.status, "held"), lte(reservation.holdExpiresAt, ctx.now),
    resourceId ? eq(reservation.resourceId, resourceId) : undefined));
  await lockKeys(ctx, rows.map((row) => `resource:${row.resourceId}`));
  for (const row of rows) await expireReservation(ctx, row, "no_payment");
}
export const holdExpired: JobHandler = async (ctx, payload) => {
  if (typeof payload.reservationId !== "string") throw new Error("Missing reservationId");
  const [row] = await ctx.tx.select().from(reservation).where(eq(reservation.id, payload.reservationId));
  if (!row) return;
  await lockKeys(ctx, [`resource:${row.resourceId}`]);
  await expireReservation(ctx, row, "no_payment");
};
export const onPaymentSucceeded: EventHandler<"payment.succeeded"> = async (ctx, payload) => {
  const [row] = await ctx.tx.select().from(reservation).where(eq(reservation.id, payload.reservationId));
  if (!row) return;
  await lockKeys(ctx, [`resource:${row.resourceId}`]);
  const [changed] = await ctx.tx.update(reservation).set({ status: "confirmed", confirmedAt: ctx.now, holdExpiresAt: null })
    .where(and(eq(reservation.id, row.id), eq(reservation.status, "held"), gt(reservation.holdExpiresAt, ctx.now))).returning();
  if (!changed) {
    const [current] = await ctx.tx.select().from(reservation).where(eq(reservation.id, row.id));
    await ctx.emit("reservation.payment_rejected", { reservationId: row.id, paymentId: payload.paymentId,
      reason: current?.status === "confirmed" || current?.status === "completed" ? "duplicate" : "late_payment" }, { facilityId: row.facilityId, subjectId: row.id });
    return;
  }
  const occurrences = await occurrencesFor(ctx.tx, row.id);
  await markConfirmed(ctx, occurrences.map((o) => o.id));
  await ctx.cancelJobs(`hold:${row.id}`);
  for (const item of occurrences) await ctx.schedule({ type: "booking.occurrence_ended", payload: { occurrenceId: item.id }, runAt: item.endsAt, dedupeKey: `occ-end:${item.id}` });
  await ctx.emit("reservation.confirmed", { reservationId: row.id,
    occurrences: occurrences.map((o) => ({ id: o.id, start: o.startsAt.toISOString(), end: o.endsAt.toISOString() })) }, { facilityId: row.facilityId, subjectId: row.id });
};
export const occurrenceEnded: JobHandler = async (ctx, payload) => {
  if (typeof payload.occurrenceId !== "string") throw new Error("Missing occurrenceId");
  const [item] = await ctx.tx.select().from(occurrence).where(eq(occurrence.id, payload.occurrenceId));
  if (!item || item.endsAt > ctx.now) return;
  const [row] = await ctx.tx.select().from(reservation).where(eq(reservation.id, item.reservationId));
  if (!row || row.status !== "confirmed") return;
  await lockKeys(ctx, [`resource:${row.resourceId}`]);
  const next = transitionOccurrence(item.status, "complete");
  if (typeof next !== "string") return;
  const [changed] = await ctx.tx.update(occurrence).set({ status: next }).where(and(eq(occurrence.id, item.id), eq(occurrence.status, "active"))).returning();
  if (!changed) return;
  await release(ctx, [item.id]);
  const remaining = await occurrencesFor(ctx.tx, row.id);
  if (remaining.every((o) => ["completed", "cancelled", "rebooked", "refunded"].includes(o.status))) {
    await ctx.tx.update(reservation).set({ status: "completed" }).where(and(eq(reservation.id, row.id), eq(reservation.status, "confirmed")));
  }
  await ctx.emit("occurrence.ended", { reservationId: row.id, occurrenceId: item.id }, { facilityId: row.facilityId, subjectId: item.id });
};
export const onCalendarConflict: EventHandler<"calendar.conflict_detected"> = async (ctx, payload) => {
  if (!payload.occurrenceIds.length) return;
  const items = await ctx.tx.select().from(occurrence).where(and(inArray(occurrence.id, payload.occurrenceIds), eq(occurrence.status, "active")));
  for (const reservationId of [...new Set(items.map((item) => item.reservationId))]) {
    const [row] = await ctx.tx.select().from(reservation).where(eq(reservation.id, reservationId));
    if (!row) continue;
    if (row.status === "held") { await expireReservation(ctx, row, "school_block"); continue; }
    if (row.status !== "confirmed") continue;
    const ids = items.filter((item) => item.reservationId === row.id).map((item) => item.id);
    const changed = await ctx.tx.update(occurrence).set({ status: "conflicted" }).where(and(inArray(occurrence.id, ids), eq(occurrence.status, "active"))).returning();
    if (!changed.length) continue;
    await release(ctx, changed.map((item) => item.id));
    for (const item of changed) await ctx.schedule({ type: "booking.conflict_deadline", payload: { occurrenceId: item.id }, runAt: item.startsAt, dedupeKey: `conflict:${item.id}` });
    // Conflict decisions/proposals are read after the new blocks have been inserted.
    await ctx.emit("reservation.conflicted", { reservationId: row.id, occurrenceIds: changed.map((item) => item.id) }, { facilityId: row.facilityId, subjectId: row.id });
  }
};
