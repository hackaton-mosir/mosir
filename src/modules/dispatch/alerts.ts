import { and, count, eq, gte, inArray, lt, lte, or, sql } from "drizzle-orm";
import type { EventHandler } from "@/src/core/events";
import type { Ctx } from "@/src/core/ctx";
import { DomainError } from "@/src/core/errors";
import { newId } from "@/src/core/ids";
import { alert, device, eventLog, serviceTask } from "@/src/db/schema";
import { getFacilityById } from "@/src/modules/plans";

type AlertType = "BRUTE_FORCE" | "LOW_BATTERY" | "OFFLINE" | "TAMPER";
async function openAlert(ctx: Ctx, deviceId: string, type: AlertType) {
  const [hardware] = await ctx.tx.select().from(device).where(eq(device.id, deviceId));
  if (!hardware) return;
  const [opened] = await ctx.tx.insert(alert).values({
    id: newId(), deviceId, facilityId: hardware.facilityId, type,
    severity: (type === "BRUTE_FORCE" || type === "TAMPER") ? "error" : "warning", openedAt: ctx.now,
  }).onConflictDoNothing({ target: [alert.deviceId, alert.type], where: sql`${alert.status} <> 'resolved'` }).returning();
  if (!opened) return;
  if (type === "LOW_BATTERY" || type === "TAMPER") {
    const record = await getFacilityById(ctx.tx, hardware.facilityId);
    const config = record?.model.access.devices.find(item => item.name === hardware.name);
    const bring = config?.bring ?? (typeof hardware.config.bring === "string" ? hardware.config.bring : undefined);
    const taskId = newId();
    await ctx.tx.insert(serviceTask).values({ id: taskId, createdAt: ctx.now, alertId: opened.id, facilityId: hardware.facilityId,
      description: `${type === "TAMPER" ? "Sprawdź naruszenie zamka" : "Wymień baterię"}: ${hardware.name}, ${record?.model.name ?? "obiekt"}, ${record?.model.address ?? ""}.`,
      bring: type === "TAMPER" ? ["Narzędzia do naprawy zamka", "Zapasowa kłódka", ...(bring ? [bring] : [])] : bring ? [bring] : [],
    });
    await ctx.emit("service_task.created", { taskId, alertId: opened.id }, { facilityId: hardware.facilityId, subjectId: taskId });
  }
  await ctx.emit("alert.opened", { alertId: opened.id, deviceId, type }, { facilityId: hardware.facilityId, subjectId: deviceId });
}
export async function onCredentialsRejected(ctx: Ctx, { deviceId }: { deviceId: string }): Promise<void> {
  const [result] = await ctx.tx.select({ count: count() }).from(eventLog).where(and(
    eq(eventLog.type, "credentials.rejected"),
    or(eq(eventLog.subjectId, deviceId), sql`${eventLog.payload}->>'deviceId' = ${deviceId}`),
    gte(eventLog.occurredAt, new Date(+ctx.now - 600_000)), lte(eventLog.occurredAt, ctx.now),
  ));
  if (result.count >= 5) await openAlert(ctx, deviceId, "BRUTE_FORCE");
}
export async function onBatteryReported(ctx: Ctx, { deviceId, pct }: { deviceId: string; pct: number }): Promise<void> {
  if (pct < 20) await openAlert(ctx, deviceId, "LOW_BATTERY");
}
export async function onDeviceOffline(ctx: Ctx, { deviceId }: { deviceId: string }): Promise<void> {
  await openAlert(ctx, deviceId, "OFFLINE");
}
export async function onDeviceOnline(ctx: Ctx, { deviceId }: { deviceId: string }): Promise<void> {
  const closed = await ctx.tx.update(alert).set({ status: "resolved", resolvedAt: ctx.now })
    .where(and(eq(alert.deviceId, deviceId), eq(alert.type, "OFFLINE"), inArray(alert.status, ["open", "acknowledged"]))).returning();
  for (const row of closed) await ctx.emit("alert.resolved", { alertId: row.id, type: row.type, deviceId }, { facilityId: row.facilityId, subjectId: deviceId });
}
export const onDamageReported: EventHandler<"incident.damage_reported"> = async (ctx, _payload, event) => {
  if (!event.facilityId) throw new Error("Damage report requires facilityId");
  const alertId = newId();
  await ctx.tx.insert(alert).values({ id: alertId, facilityId: event.facilityId, deviceId: null,
    type: "DAMAGE", severity: "warning", openedAt: ctx.now });
  await ctx.emit("alert.opened", { alertId, deviceId: null, type: "DAMAGE" }, { facilityId: event.facilityId, subjectId: event.subjectId });
};
async function changeAlert(ctx: Ctx, id: string, operatorId: string, resolve: boolean): Promise<void> {
  // HTTP passes the authenticated identity; preserve it in ctx.emit's audit actor.
  if (ctx.actor.kind !== "staff" || ctx.actor.id !== operatorId) throw new DomainError("forbidden");
  const [row] = await ctx.tx.select().from(alert).where(eq(alert.id, id)).for("update");
  if (!row) throw new DomainError("not_found");
  if (row.status === "resolved" || (!resolve && row.status === "acknowledged")) return;
  const [changed] = await ctx.tx.update(alert).set(resolve ? { status: "resolved", resolvedAt: ctx.now } : { status: "acknowledged" })
    .where(and(eq(alert.id, id), eq(alert.status, row.status))).returning();
  if (!changed) return;
  await ctx.emit(resolve ? "alert.resolved" : "alert.acknowledged",
    { alertId: id, type: row.type, deviceId: row.deviceId }, { facilityId: row.facilityId, subjectId: row.deviceId ?? row.facilityId });
}
export const ackAlert = (ctx: Ctx, id: string, operatorId: string) => changeAlert(ctx, id, operatorId, false);
export const resolveAlert = (ctx: Ctx, id: string, operatorId: string) => changeAlert(ctx, id, operatorId, true);

export async function checkOffline(ctx: Ctx): Promise<void> {
  const stale = await ctx.tx.select({ id: device.id, facilityId: device.facilityId }).from(device)
    .where(and(eq(device.online, true), lt(device.lastSeenAt, new Date(+ctx.now - 300_000)))).for("update");
  for (const row of stale) {
    const [changed] = await ctx.tx.update(device).set({ online: false }).where(and(eq(device.id, row.id), eq(device.online, true))).returning();
    if (changed) await ctx.emit("device.offline", { deviceId: row.id }, { facilityId: row.facilityId, subjectId: row.id });
  }
  const runAt = new Date(+ctx.now + 60_000);
  await ctx.schedule({ type: "dispatch.check_offline", payload: {}, runAt, dedupeKey: `dispatch:offline:${runAt.toISOString()}` });
}

export async function onDeviceTampered(ctx: Ctx, { deviceId }: { deviceId: string }): Promise<void> {
  await openAlert(ctx, deviceId, "TAMPER");
}
