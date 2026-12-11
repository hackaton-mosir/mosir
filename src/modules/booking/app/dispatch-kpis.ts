import { and, eq, exists, gt, inArray, lt } from "drizzle-orm";
import type { DbExecutor } from "@/src/core/db";
import { occurrence, payment, reservation } from "@/src/db/schema";

/** Read-only paid occurrence projection: EXISTS prevents duplicate payment rows. */
export async function paidDispatchOccurrences(db: DbExecutor, facilityIds: string[], start: Date, end: Date) {
  if (!facilityIds.length) return [];
  return db.select({ id: occurrence.id, start: occurrence.startsAt, end: occurrence.endsAt, amount: occurrence.priceAmount })
    .from(occurrence).innerJoin(reservation, eq(reservation.id, occurrence.reservationId)).where(and(
      inArray(reservation.facilityId, facilityIds), inArray(reservation.status, ["confirmed", "completed"]),
      inArray(occurrence.status, ["active", "completed"]), lt(occurrence.startsAt, end), gt(occurrence.endsAt, start),
      exists(db.select({ id: payment.id }).from(payment).where(and(eq(payment.reservationId, reservation.id), inArray(payment.status, ["paid", "partially_refunded"])))),
    ));
}
