import { and, desc, eq, exists, gt, gte, inArray, lt, sql } from "drizzle-orm";
import type { DbExecutor } from "@/src/core/db";
import { alert, eventLog, occurrence, payment, reservation, resource, settingValue } from "@/src/db/schema";
import { listFacilities } from "@/src/modules/plans";
import { aggregateReport, monthPeriod } from "../domain/aggregate";
import { beforePilot } from "../domain/baseline";
import { reportCalendar } from "./calendar";

/** Read-only projection. Scope is applied before both DB reads and aggregation. */
export async function monthlyReport(db: DbExecutor, month: string, scope: { schoolId?: string }) {
  // Empty booking types mark facilities "wkrótce", outside the sales pilot and its reference set.
  const records = (await listFacilities(db)).filter(record => record.model.booking.types.length > 0 &&
    (scope.schoolId === undefined || record.schoolId === scope.schoolId));
  const range = monthPeriod(month);
  const ids = records.map(record => record.id);
  if (!ids.length) return aggregateReport({ month, facilities: [], terms: [], incidents: [], baselines: beforePilot });
  const settings = await db.select().from(settingValue).where(inArray(settingValue.facilityId, ids)).orderBy(desc(settingValue.version));
  const values = new Map<string, Record<string, unknown>>();
  for (const setting of settings) {
    const facilityValues = values.get(setting.facilityId) ?? {};
    if (!Object.hasOwn(facilityValues, setting.key)) facilityValues[setting.key] = setting.value;
    values.set(setting.facilityId, facilityValues);
  }
  const resources = await db.select({ facilityId: resource.facilityId }).from(resource).where(inArray(resource.facilityId, ids));
  const terms = await db.select({ id: occurrence.id, facilityId: reservation.facilityId,
    start: occurrence.startsAt, end: occurrence.endsAt, revenueGrosze: occurrence.priceAmount }).from(occurrence)
    .innerJoin(reservation, eq(occurrence.reservationId, reservation.id)).where(and(
      inArray(reservation.facilityId, ids), eq(occurrence.status, "completed"),
      lt(occurrence.startsAt, range.end), gt(occurrence.endsAt, range.start),
      exists(db.select({ id: payment.id }).from(payment).where(and(eq(payment.reservationId, reservation.id),
        inArray(payment.status, ["paid", "partially_refunded"])))),
      exists(db.select({ id: eventLog.id }).from(eventLog).where(and(eq(eventLog.type, "occurrence.ended"),
        eq(eventLog.facilityId, reservation.facilityId), sql`${eventLog.payload}->>'occurrenceId' = ${occurrence.id}::text`))),
    ));
  const incidents = await db.selectDistinct({ id: alert.id, facilityId: alert.facilityId, type: alert.type, at: eventLog.occurredAt }).from(alert)
    .innerJoin(eventLog, and(eq(eventLog.type, "alert.opened"), eq(eventLog.facilityId, alert.facilityId),
      sql`${eventLog.payload}->>'alertId' = ${alert.id}::text`))
    .where(and(inArray(alert.facilityId, ids), gte(eventLog.occurredAt, range.start), lt(eventLog.occurredAt, range.end)));
  return aggregateReport({ month, terms, incidents, baselines: beforePilot, facilities: records.map(record => ({
    id: record.id, slug: record.slug, name: record.model.name, type: record.model.type, calendar: reportCalendar(record.model, values.get(record.id)),
    resourceCount: resources.filter(item => item.facilityId === record.id).length,
  })) });
}
