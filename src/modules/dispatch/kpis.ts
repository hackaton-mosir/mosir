import { and, eq, gt, gte, inArray, lt, lte, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Ctx } from "@/src/core/ctx";
import { accessGrant, alert, credentialAssignment, damageReport, eventLog } from "@/src/db/schema";
import { paidDispatchOccurrences } from "@/src/modules/booking";
import { aggregateDispatchKpis, dispatchDay } from "./domain/kpis";

/** Uses exactly the facility IDs visible in overview; no additional global totals. */
export async function dailyKpis(ctx: Ctx, facilityIds: string[]) {
  if (!facilityIds.length) return aggregateDispatchKpis({ now: ctx.now, occurrences: [], pinOpenedOccurrenceIds: [], damageReportedAt: [], openAlerts: 0 });
  const day = dispatchDay(ctx.now);
  const occurrences = await paidDispatchOccurrences(ctx.tx, facilityIds, day.start, day.end);
  const reports = await ctx.tx.select({ at: damageReport.reportedAt }).from(damageReport).where(and(
    inArray(damageReport.facilityId, facilityIds), gte(damageReport.reportedAt, day.start), lt(damageReport.reportedAt, day.end),
  ));
  const alerts = await ctx.tx.select({ id: alert.id }).from(alert).where(and(inArray(alert.facilityId, facilityIds), inArray(alert.status, ["open", "acknowledged"]), lte(alert.openedAt, ctx.now)));
  const opened = alias(eventLog, "pin_lock_opened");
  // Match a successful PIN acceptance to its lock.opened event. Service PINs and
  // remote opens cannot count as attendance. Assignments survive code removal.
  const pins = occurrences.length ? await ctx.tx.selectDistinct({ occurrenceId: credentialAssignment.occurrenceId }).from(eventLog)
    .innerJoin(accessGrant, and(sql`${eventLog.payload}->>'grantId' = ${accessGrant.id}::text`, eq(accessGrant.kind, "reservation")))
    .innerJoin(credentialAssignment, and(eq(credentialAssignment.grantId, accessGrant.id), sql`${eventLog.payload}->>'deviceId' = ${credentialAssignment.deviceId}::text`,
      lte(credentialAssignment.windowStart, eventLog.occurredAt), gt(credentialAssignment.windowEnd, eventLog.occurredAt)))
    .innerJoin(opened, and(eq(opened.type, "lock.opened"), eq(opened.correlationId, eventLog.correlationId), eq(opened.occurredAt, eventLog.occurredAt),
      eq(opened.facilityId, eventLog.facilityId), sql`${opened.payload}->>'by' = 'credential'`, sql`${opened.payload}->>'deviceId' = ${eventLog.payload}->>'deviceId'`))
    .where(and(eq(eventLog.type, "credentials.accepted"), inArray(eventLog.facilityId, facilityIds), lte(eventLog.occurredAt, ctx.now),
      inArray(credentialAssignment.occurrenceId, occurrences.map(item => item.id)))) : [];
  return aggregateDispatchKpis({ now: ctx.now, occurrences, pinOpenedOccurrenceIds: pins.flatMap(row => row.occurrenceId ? [row.occurrenceId] : []),
    damageReportedAt: reports.map(row => row.at), openAlerts: alerts.length });
}
