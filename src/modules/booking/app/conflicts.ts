import { and, eq } from "drizzle-orm";
import type { Ctx } from "@/src/core/ctx";
import type { JobHandler } from "@/src/core/jobs";
import { DomainError, pgCode } from "@/src/core/errors";
import { newId } from "@/src/core/ids";
import { lockKeys } from "@/src/core/locks";
import { addMinutes } from "@/src/core/time";
import type { ManageView } from "@/src/contracts/api/reservations";
import { occurrence, reservation } from "@/src/db/schema";
import { checkPeriods, occupy, release } from "@/src/modules/calendar";
import { quoteFor } from "@/src/modules/pricing";
import { getFacilityById } from "@/src/modules/plans";
import { getSettingValues } from "@/src/modules/settings";
import { findByToken, occurrencesFor, type OccurrenceRow, type ReservationRow } from "../db";
import { validatePeriods } from "./series";
import { manageView } from "./queries";
async function refundConflict(ctx: Ctx, row: ReservationRow, item: OccurrenceRow): Promise<void> {
  const [changed] = await ctx.tx.update(occurrence).set({ status: "refunded" })
    .where(and(eq(occurrence.id, item.id), eq(occurrence.status, "conflicted"))).returning();
  if (!changed) throw new DomainError("wrong_status");
  await ctx.cancelJobs(`conflict:${item.id}`);
  await ctx.cancelJobs(`occ-end:${item.id}`);
  const remaining = await occurrencesFor(ctx.tx, row.id);
  if (remaining.every((o) => ["refunded", "cancelled", "rebooked"].includes(o.status))) await ctx.tx.update(reservation)
    .set({ status: "cancelled", cancelledAt: ctx.now, cancelReason: "school_block" }).where(and(eq(reservation.id, row.id), eq(reservation.status, "confirmed")));
  else if (remaining.every((o) => ["completed", "refunded", "cancelled", "rebooked"].includes(o.status))) await ctx.tx.update(reservation)
    .set({ status: "completed" }).where(and(eq(reservation.id, row.id), eq(reservation.status, "confirmed")));
  // Payment owns the refund row and provider job; cancellation carries the exact occurrence amount.
  await ctx.emit("reservation.cancelled", { reservationId: row.id, occurrenceIds: [item.id], by: "staff", reason: "school_block" }, { facilityId: row.facilityId, subjectId: row.id });
}
export async function refundOccurrence(ctx: Ctx, token: string, occurrenceId: string): Promise<ManageView> {
  const row = await findByToken(ctx, token);
  await lockKeys(ctx, [`resource:${row.resourceId}`]);
  const [item] = await ctx.tx.select().from(occurrence).where(and(eq(occurrence.id, occurrenceId), eq(occurrence.reservationId, row.id)));
  if (!item) throw new DomainError("not_found");
  if (row.status !== "confirmed" || item.status !== "conflicted") throw new DomainError("wrong_status");
  await refundConflict(ctx, row, item);
  return manageView(ctx, token);
}
export const conflictDeadline: JobHandler = async (ctx, payload) => {
  if (typeof payload.occurrenceId !== "string") throw new Error("Missing occurrenceId");
  const [item] = await ctx.tx.select().from(occurrence).where(eq(occurrence.id, payload.occurrenceId));
  if (!item || item.startsAt > ctx.now) return;
  const [row] = await ctx.tx.select().from(reservation).where(eq(reservation.id, item.reservationId));
  if (!row) return;
  await lockKeys(ctx, [`resource:${row.resourceId}`]);
  const [current] = await ctx.tx.select().from(occurrence).where(eq(occurrence.id, item.id));
  if (row.status !== "confirmed" || current.status !== "conflicted") return;
  await refundConflict(ctx, row, current);
};
/** Conflicted terms move freely until their start; active (paid) terms move only before the cancellation deadline and at the same price. */
export async function rebook(ctx: Ctx, token: string, occurrenceId: string, startValue: string | Date): Promise<ManageView> {
  const row = await findByToken(ctx, token);
  await lockKeys(ctx, [`resource:${row.resourceId}`]);
  const [item] = await ctx.tx.select().from(occurrence).where(and(eq(occurrence.id, occurrenceId), eq(occurrence.reservationId, row.id)));
  if (!item) throw new DomainError("not_found");
  const voluntary = item.status === "active";
  if (row.status !== "confirmed" || !voluntary && item.status !== "conflicted") throw new DomainError("wrong_status");
  const record = await getFacilityById(ctx.tx, row.facilityId);
  if (!record || record.disabledAt) throw new DomainError("not_found");
  const deadline = voluntary ? addMinutes(item.startsAt, -record.model.booking.cancelUntilHours * 60) : item.startsAt;
  if (ctx.now >= deadline) throw new DomainError("too_late", { deadline: deadline.toISOString() });
  const start = new Date(startValue);
  if (Number.isNaN(+start)) throw new DomainError("validation_failed");
  if (voluntary && +start === +item.startsAt) throw new DomainError("validation_failed");
  const end = addMinutes(start, item.slotsCount * record.model.booking.slotMinutes);
  const values = await getSettingValues(ctx.tx, row.facilityId);
  // Free the current term first so a short shift may overlap it; the transaction rolls this back on any error below.
  if (voluntary) await release(ctx, [item.id]);
  const [state] = await checkPeriods(ctx, row.resourceId, [{ start, end }]);
  if (state.state !== "free") throw new DomainError(state.state === "taken" ? "slot_taken" : state.state === "school" ? "school_time" : "maintenance");
  validatePeriods(ctx, record.model, values, { type: "single", slots: item.slotsCount, email: row.email ?? "anonymous@example.test", termsAccepted: true }, [{ start, end }]);
  if (voluntary) {
    const quote = quoteFor(record.model, values, { start, end });
    if (!("amount" in quote) || quote.amount !== item.priceAmount) throw new DomainError("amount_mismatch");
  }
  const id = newId();
  try {
    await ctx.tx.insert(occurrence).values({ id, reservationId: row.id, startsAt: start, endsAt: end, slotsCount: item.slotsCount,
      priceAmount: item.priceAmount, status: "active", createdAt: ctx.now });
    const [changed] = await ctx.tx.update(occurrence).set({ status: "rebooked", replacedById: id }).where(and(eq(occurrence.id, item.id), eq(occurrence.status, item.status))).returning();
    if (!changed) throw new DomainError("wrong_status");
    await occupy(ctx, row.resourceId, [{ occurrenceId: id, start, end }]);
    await ctx.cancelJobs(`conflict:${item.id}`);
    await ctx.cancelJobs(`occ-end:${item.id}`);
    await ctx.schedule({ type: "booking.occurrence_ended", payload: { occurrenceId: id }, runAt: end, dedupeKey: `occ-end:${id}` });
    await ctx.emit("occurrence.rebooked", { reservationId: row.id, oldOccurrenceId: item.id,
      newOccurrence: { id, start: start.toISOString(), end: end.toISOString() } }, { facilityId: row.facilityId, subjectId: row.id });
    return manageView(ctx, token);
  } catch (error) { if (pgCode(error)?.code === "23P01") throw new DomainError("slot_taken"); throw error; }
}
