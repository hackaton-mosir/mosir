import { and, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "@/src/core/ctx";
import type { JobHandler } from "@/src/core/jobs";
import { lockKeys } from "@/src/core/locks";
import { reservation } from "@/src/db/schema/booking";
import { occurrencesFor } from "../db";
import { anonymisationDueAt } from "../domain/retention";

export async function scheduleAnonymisation(ctx: Ctx, payload: { reservationId: string }): Promise<void> {
  const [row] = await ctx.tx.select().from(reservation).where(eq(reservation.id, payload.reservationId));
  if (!row?.email) return;
  const dueAt = anonymisationDueAt(row.status, await occurrencesFor(ctx.tx, row.id), row.cancelledAt ?? ctx.now);
  if (!dueAt) return;
  // One terminal-event job per reservation: advance() runs it at business time; reset recreates
  // it through the ordinary lifecycle, without bootstrapping a perpetual daily sweep.
  await ctx.schedule({ type: "booking.anonymise", payload: { reservationId: row.id, dueAt: dueAt.toISOString() },
    runAt: new Date(Math.max(+dueAt, +ctx.now)), dedupeKey: `anonymise:${row.id}` });
}

const PayloadSchema = z.object({ reservationId: z.uuid(), dueAt: z.iso.datetime() });
export const anonymiseReservation: JobHandler = async (ctx, payload) => {
  const { reservationId, dueAt } = PayloadSchema.parse(payload);
  if (ctx.now < new Date(dueAt)) throw new Error("Anonymisation is not due yet");
  const [row] = await ctx.tx.select().from(reservation).where(eq(reservation.id, reservationId));
  if (!row?.email || !["completed", "cancelled", "expired"].includes(row.status)) return;
  await lockKeys(ctx, [`resource:${row.resourceId}`]);
  await lockKeys(ctx, [`reservation-data:${row.id}`]);
  const [changed] = await ctx.tx.update(reservation).set({ email: null })
    .where(and(eq(reservation.id, row.id), isNotNull(reservation.email))).returning();
  if (!changed) return;
  // Subscribers erase mail bodies and mock gateway links in this same transaction.
  await ctx.emit("reservation.anonymised", { reservationId }, { facilityId: row.facilityId, subjectId: reservationId });
};
