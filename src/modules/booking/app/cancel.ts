import { and, eq, inArray } from "drizzle-orm";
import type { Ctx } from "@/src/core/ctx";
import { DomainError } from "@/src/core/errors";
import { lockKeys } from "@/src/core/locks";
import { addMinutes } from "@/src/core/time";
import { occurrence, reservation } from "@/src/db/schema";
import { getFacilityById } from "@/src/modules/plans";
import { release } from "@/src/modules/calendar";
import { findByToken, occurrencesFor } from "../db";
export async function cancel(ctx: Ctx, token: string, occurrenceIds?: string[]): Promise<{ refundAmount: number }> {
  const row = await findByToken(ctx, token);
  await lockKeys(ctx, [`resource:${row.resourceId}`]);
  const [current] = await ctx.tx.select().from(reservation).where(eq(reservation.id, row.id));
  if (current.status !== "confirmed") throw new DomainError("wrong_status");
  const record = await getFacilityById(ctx.tx, row.facilityId);
  if (!record) throw new DomainError("not_found");
  const items = await occurrencesFor(ctx.tx, row.id);
  const selected = occurrenceIds ? items.filter((item) => occurrenceIds.includes(item.id)) : items.filter((item) => item.status === "active");
  if (!selected.length || occurrenceIds && selected.length !== new Set(occurrenceIds).size) throw new DomainError("not_found");
  if (selected.some((item) => item.status !== "active")) throw new DomainError("wrong_status");
  const deadline = new Date(Math.min(...selected.map((item) => +addMinutes(item.startsAt, -record.model.booking.cancelUntilHours * 60))));
  if (ctx.now >= deadline) throw new DomainError("too_late", { deadline: deadline.toISOString() });
  const ids = selected.map((item) => item.id);
  const changed = await ctx.tx.update(occurrence).set({ status: "cancelled" }).where(and(inArray(occurrence.id, ids), eq(occurrence.status, "active"))).returning();
  await release(ctx, changed.map((item) => item.id));
  for (const item of changed) await ctx.cancelJobs(`occ-end:${item.id}`);
  const remaining = await occurrencesFor(ctx.tx, row.id);
  if (remaining.every((item) => ["cancelled", "refunded", "rebooked"].includes(item.status))) await ctx.tx.update(reservation)
    .set({ status: "cancelled", cancelledAt: ctx.now, cancelReason: "customer" }).where(and(eq(reservation.id, row.id), eq(reservation.status, "confirmed")));
  else if (remaining.every((item) => ["completed", "cancelled", "refunded", "rebooked"].includes(item.status))) await ctx.tx.update(reservation)
    .set({ status: "completed" }).where(and(eq(reservation.id, row.id), eq(reservation.status, "confirmed")));
  await ctx.emit("reservation.cancelled", { reservationId: row.id, occurrenceIds: changed.map((item) => item.id), by: "customer", reason: "customer" }, { facilityId: row.facilityId, subjectId: row.id });
  return { refundAmount: changed.reduce((sum, item) => sum + item.priceAmount, 0) };
}
