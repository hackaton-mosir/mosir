import { and, asc, desc, eq, gt, gte, inArray, lte } from "drizzle-orm";
import type { Ctx } from "@/src/core/ctx";
import { DomainError } from "@/src/core/errors";
import type { DispatchFeedResponse, DispatchOverview } from "@/src/contracts/api/dispatch";
import { alert, device, eventLog, simDevice } from "@/src/db/schema";
import { listFacilities } from "@/src/modules/plans";
import { deviceStatuses } from "@/src/modules/access";
import { providers } from "./ports";
import { describeEvent } from "./domain/events";
import { dailyKpis } from "./kpis";
import { lightDeviceName } from "./lights";

export async function overview(ctx: Ctx): Promise<DispatchOverview> {
  const records = await listFacilities(ctx.tx);
  const byId = new Map(records.map(row => [row.id, row]));
  const facilities = await Promise.all(records.map(async record => {
    const devices = await deviceStatuses(ctx.tx, record.id);
    const currentAndNext = await providers.currentAndNext(ctx.tx, record.id, ctx.now);
    let light: "on" | "off" | null = null;
    const lightName = lightDeviceName(record.model);
    if (lightName) {
      const [state] = await ctx.tx.select({ on: simDevice.switchOn }).from(device)
        .innerJoin(simDevice, eq(simDevice.deviceId, device.id))
        .where(and(eq(device.facilityId, record.id), eq(device.name, lightName)));
      if (state) light = state.on ? "on" : "off";
    }
    const accessPoints = await providers.serviceAccessPoints(ctx.tx, record.id);
    return { slug: record.slug, name: record.model.name, light, devices, accessPoints, ...currentAndNext };
  }));
  const rows = await ctx.tx.select({ alert, deviceName: device.name }).from(alert).leftJoin(device, eq(device.id, alert.deviceId))
    .where(inArray(alert.status, ["open", "acknowledged"])).orderBy(asc(alert.severity), desc(alert.openedAt));
  const alerts: DispatchOverview["alerts"] = rows.flatMap(({ alert: row, deviceName }) => {
    const record = byId.get(row.facilityId);
    if (!record || row.status === "resolved" || !["BRUTE_FORCE", "LOW_BATTERY", "OFFLINE", "DAMAGE", "TAMPER"].includes(row.type)) return [];
    return [{ id: row.id, type: row.type as "BRUTE_FORCE" | "LOW_BATTERY" | "OFFLINE" | "DAMAGE" | "TAMPER", severity: row.severity === "error" ? "error" : "warning",
      facilitySlug: record.slug, deviceName: deviceName ?? "Obiekt", openedAt: row.openedAt.toISOString(), status: row.status }];
  });
  const recent = await ctx.tx.select().from(eventLog).where(and(
    inArray(eventLog.type, ["intercom.called", "lock.opened"]),
    gte(eventLog.occurredAt, new Date(+ctx.now - 600_000)), lte(eventLog.occurredAt, ctx.now),
  )).orderBy(desc(eventLog.occurredAt), desc(eventLog.id));
  const intercomCalls = recent.filter(call => call.type === "intercom.called" && call.facilityId && byId.has(call.facilityId) &&
    !recent.some(event => event.type === "lock.opened" && event.payload.by === "remote" && event.facilityId === call.facilityId && event.id > call.id && event.occurredAt >= call.occurredAt))
    .map(call => ({ id: String(call.id), facilitySlug: byId.get(call.facilityId!)!.slug, at: call.occurredAt.toISOString() }));
  return { serverNow: ctx.now.toISOString(), facilities, alerts, intercomCalls, kpis: await dailyKpis(ctx, records.map(record => record.id)) };
}
export async function feed(ctx: Ctx, input: { since?: string | Date; facilityId?: string } = {}): Promise<DispatchFeedResponse> {
  const since = input.since ? new Date(input.since) : new Date(+ctx.now - 30_000);
  if (!Number.isFinite(+since)) throw new DomainError("validation_failed");
  // The client cursors by event.at (business time) with 30 s overlap and id dedupe.
  // recorded_at uses wall time, so filtering on it loses events after a demo clock jump.
  const events = await ctx.tx.select().from(eventLog).where(and(gt(eventLog.occurredAt, since), input.facilityId ? eq(eventLog.facilityId, input.facilityId) : undefined))
    .orderBy(desc(eventLog.occurredAt), desc(eventLog.id)).limit(200);
  return { serverNow: ctx.now.toISOString(), events: events.map(row => ({ id: String(row.id), at: row.occurredAt.toISOString(), type: row.type, ...describeEvent(row) })) };
}
