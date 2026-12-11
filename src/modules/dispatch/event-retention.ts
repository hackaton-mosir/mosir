import { and, eq, lt, notExists, sql } from "drizzle-orm";
import type { Ctx } from "@/src/core/ctx";
import { getEnv } from "@/src/core/env";
import { alert, damageReport, eventLog, job, occurrence } from "@/src/db/schema";
import { eventLogCutoff, RETENTION_SWEEP_INTERVAL_MS } from "./domain/event-retention";

const jobType = "dispatch.retain_event_log";
async function scheduleSweep(ctx: Ctx, runAt: Date): Promise<void> {
  await ctx.schedule({ type: jobType, payload: {}, runAt, dedupeKey: `event-retention:${runAt.toISOString().slice(0, 10)}` });
}
/** Worker boot/reset recovery. Pending-job deduplication also protects concurrent workers. */
export async function ensureEventLogRetention(ctx: Ctx): Promise<void> {
  const [pending] = await ctx.tx.select({ id: job.id }).from(job).where(and(eq(job.type, jobType), eq(job.status, "pending"))).limit(1);
  if (!pending) await scheduleSweep(ctx, ctx.now);
}
export async function retainEventLog(ctx: Ctx): Promise<void> {
  const cutoff = eventLogCutoff(ctx.now, Number(getEnv().EVENT_LOG_RETENTION_DAYS));
  // No FK points at event_log. Preserve logical evidence for unresolved alerts and
  // damage reports, including the damaged and previous booking's occurrence history.
  await ctx.tx.delete(eventLog).where(and(lt(eventLog.occurredAt, cutoff),
    notExists(ctx.tx.select({ id: alert.id }).from(alert).where(and(sql`${alert.status} <> 'resolved'`,
      sql`(${eventLog.payload}->>'alertId' = ${alert.id}::text OR
        (${eventLog.facilityId} = ${alert.facilityId} AND
          (${eventLog.subjectId} = ${alert.deviceId} OR ${eventLog.payload}->>'deviceId' = ${alert.deviceId}::text OR ${alert.deviceId} IS NULL)))`))),
    notExists(ctx.tx.select({ id: damageReport.id }).from(damageReport).where(sql`
      ${eventLog.facilityId} = ${damageReport.facilityId} AND (
        ${eventLog.subjectId} IN (${damageReport.id}, ${damageReport.occurrenceId}, ${damageReport.previousOccurrenceId}) OR
        ${eventLog.payload}->>'reportId' = ${damageReport.id}::text OR
        ${eventLog.payload}->>'occurrenceId' IN (${damageReport.occurrenceId}::text, ${damageReport.previousOccurrenceId}::text) OR
        EXISTS (SELECT 1 FROM ${occurrence} WHERE ${occurrence.id} IN (${damageReport.occurrenceId}, ${damageReport.previousOccurrenceId})
          AND (${eventLog.subjectId} = ${occurrence.reservationId} OR
            ${eventLog.payload}->>'reservationId' = ${occurrence.reservationId}::text)))`))));
  await scheduleSweep(ctx, new Date(+ctx.now + RETENTION_SWEEP_INTERVAL_MS));
}
