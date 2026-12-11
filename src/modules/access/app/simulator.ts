import { PIN_PATTERN } from "@/src/contracts/access";
import { and, eq, gte, sql } from "drizzle-orm";
import type { Ctx } from "@/src/core/ctx";
import type { Tx } from "@/src/core/db";
import { DomainError } from "@/src/core/errors";
import { getEnv } from "@/src/core/env";
import { device, simDevice, simCode, credentialAssignment, accessGrant, eventLog, facility } from "@/src/db/schema";
import { getFacilityById } from "@/src/modules/plans";
import type { SimDevice } from "@/src/contracts/api/dev";
import { executor, type AccessDatabase } from "./queries";
import { pinLookup } from "../domain";
import { passageActive, validatePassage } from "../domain/passage";

export async function ensureSimDevices(tx: Tx, facilityId: string) {
  const record = await getFacilityById(tx, facilityId);
  if (!record) throw new DomainError("facility_not_ready");
  const devices = await tx.select().from(device).where(eq(device.facilityId, facilityId));
  for (const row of devices) {
    const model = record.model.access.devices.find(d => d.name === row.name);
    await tx.insert(simDevice).values({ deviceId: row.id, online: true, batteryPct: row.batteryPct ?? model?.battery ?? 100 }).onConflictDoNothing();
  }
}
async function hardware(ctx: Ctx, id: string) {
  const [row] = await ctx.tx.select({ device, state: simDevice }).from(device).innerJoin(simDevice, eq(simDevice.deviceId, device.id)).where(eq(device.id, id)).for("update");
  if (!row) throw new DomainError("not_found");
  return row;
}
export async function simDevices(database: AccessDatabase, facilitySlug?: string): Promise<SimDevice[]> {
  const tx = executor(database);
  const rows = await tx.select({ device, state: simDevice, slug: facility.slug }).from(device).innerJoin(simDevice, eq(simDevice.deviceId, device.id)).innerJoin(facility, eq(facility.id, device.facilityId)).where(facilitySlug ? eq(facility.slug, facilitySlug) : undefined).orderBy(facility.slug, device.name);
  const codes = await tx.select({ deviceId: simCode.deviceId, ref: simCode.ref, from: simCode.validFrom, to: simCode.validTo, kind: accessGrant.kind }).from(simCode)
    .leftJoin(credentialAssignment, eq(credentialAssignment.deviceCodeRef, simCode.ref)).leftJoin(accessGrant, eq(accessGrant.id, credentialAssignment.grantId));
  return rows.map(({ device: d, state, slug }) => ({ id: d.id, name: d.name, facilitySlug: slug, kind: (d.config.kind as SimDevice["kind"]) ?? "lock", online: state.online, locked: state.locked, batteryPct: state.batteryPct, switchOn: state.switchOn, ...(state.passageUntil ? { passageUntil: state.passageUntil.toISOString() } : {}), ...(state.keypadLockedUntil ? { keypadLockedUntil: state.keypadLockedUntil.toISOString() } : {}), codes: codes.filter(c => c.deviceId === d.id).map(c => ({ ref: c.ref, from: c.from.toISOString(), to: c.to.toISOString(), label: c.kind === "service" ? "Kod serwisowy" : "Kod rezerwacji" })) }));
}
export async function simKeypad(ctx: Ctx, deviceId: string, pin: string): Promise<{ result: "opened" | "rejected"; reason?: "unknown_code" | "outside_window" | "keypad_locked" }> {
  const row = await hardware(ctx, deviceId);
  const opts = { facilityId: row.device.facilityId };
  if (passageActive(row.state.passageUntil, ctx.now)) {
    await ctx.tx.update(simDevice).set({ locked: false }).where(eq(simDevice.deviceId, deviceId));
    await ctx.emit("lock.opened", { deviceId, by: "passage" }, opts);
    return { result: "opened" };
  }
  let reason: "unknown_code" | "outside_window" | "keypad_locked" = "unknown_code";
  if (row.state.keypadLockedUntil && row.state.keypadLockedUntil > ctx.now) reason = "keypad_locked";
  else {
    const lookup = PIN_PATTERN.test(pin) ? pinLookup(getEnv().PIN_LOOKUP_SECRET, pin) : "";
    const codes = await ctx.tx.select().from(simCode).where(and(eq(simCode.deviceId, deviceId), eq(simCode.pinLookup, lookup)));
    const valid = codes.find(c => c.validFrom <= ctx.now && ctx.now < c.validTo);
    if (valid) {
      const [assignment] = await ctx.tx.select().from(credentialAssignment).where(eq(credentialAssignment.deviceCodeRef, valid.ref));
      if (assignment) {
        await ctx.tx.update(simDevice).set({ locked: false }).where(eq(simDevice.deviceId, deviceId));
        await ctx.emit("credentials.accepted", { deviceId, grantId: assignment.grantId }, opts);
        await ctx.emit("lock.opened", { deviceId, by: "credential" }, opts);
        return { result: "opened" };
      }
    }
    if (codes.length) reason = "outside_window";
  }
  await ctx.emit("credentials.rejected", { deviceId, reason }, opts);
  if (reason !== "keypad_locked") {
    const failures = await ctx.tx.select({ id: eventLog.id }).from(eventLog).where(and(eq(eventLog.type, "credentials.rejected"), gte(eventLog.occurredAt, new Date(+ctx.now - 600_000)), sql`${eventLog.occurredAt} <= ${ctx.now}`, sql`${eventLog.payload}->>'deviceId' = ${deviceId}`, sql`${eventLog.payload}->>'reason' <> 'keypad_locked'`));
    if (failures.length >= 5) await ctx.tx.update(simDevice).set({ keypadLockedUntil: new Date(+ctx.now + 300_000) }).where(eq(simDevice.deviceId, deviceId));
  }
  return { result: "rejected", reason };
}
export async function simSetConnectivity(ctx: Ctx, deviceId: string, online: boolean) {
  const row = await hardware(ctx, deviceId);
  if (row.state.online === online && row.device.online === online) {
    if (online) await ctx.tx.update(device).set({ lastSeenAt: ctx.now }).where(eq(device.id, deviceId));
    return;
  }
  await ctx.tx.update(simDevice).set({ online }).where(and(eq(simDevice.deviceId, deviceId), eq(simDevice.online, row.state.online)));
  await ctx.tx.update(device).set({ online, lastSeenAt: ctx.now }).where(eq(device.id, deviceId));
  await ctx.emit(online ? "device.online" : "device.offline", { deviceId }, { facilityId: row.device.facilityId });
}
export async function simSetBattery(ctx: Ctx, deviceId: string, pct: number) {
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) throw new DomainError("validation_failed");
  const row = await hardware(ctx, deviceId);
  await ctx.tx.update(simDevice).set({ batteryPct: Math.round(pct) }).where(eq(simDevice.deviceId, deviceId));
  await ctx.tx.update(device).set({ batteryPct: Math.round(pct) }).where(eq(device.id, deviceId));
  await ctx.emit("device.battery_reported", { deviceId, pct: Math.round(pct) }, { facilityId: row.device.facilityId });
}
export async function simIntercom(ctx: Ctx, deviceId: string) {
  const row = await hardware(ctx, deviceId);
  await ctx.emit("intercom.called", { deviceId }, { facilityId: row.device.facilityId });
}
export async function remoteUnlock(ctx: Ctx, deviceId: string, reason: string, operatorId: string) {
  if (!reason.trim()) throw new DomainError("validation_failed");
  await hardware(ctx, deviceId);
  await ctx.schedule({ type: "access.remote_unlock", payload: { deviceId, reason: reason.trim(), operatorId }, runAt: ctx.now });
}

export async function simTamper(ctx: Ctx, deviceId: string) {
  const row = await hardware(ctx, deviceId);
  if (row.device.config.kind && row.device.config.kind !== "lock") throw new DomainError("validation_failed");
  await ctx.emit("device.tampered", { deviceId }, { facilityId: row.device.facilityId, subjectId: deviceId });
}
export async function setPassageMode(ctx: Ctx, deviceId: string, until: Date | null, reason: string) {
  if (ctx.actor.kind !== "staff" || !ctx.actor.id) throw new DomainError("forbidden");
  validatePassage(until, ctx.now, reason);
  const row = await hardware(ctx, deviceId);
  if (row.device.config.kind && row.device.config.kind !== "lock") throw new DomainError("validation_failed");
  if (!row.state.online || !row.device.online) throw new DomainError("wrong_status");
  await ctx.tx.update(simDevice).set({ passageUntil: until, locked: until === null }).where(eq(simDevice.deviceId, deviceId));
  if (until) await ctx.schedule({ type: "access.end_passage", payload: { deviceId, until: until.toISOString() }, runAt: until });
  await ctx.emit("lock.passage_changed", { deviceId, until: until?.toISOString() ?? null, reason: reason.trim(), operatorId: ctx.actor.id }, { facilityId: row.device.facilityId, subjectId: deviceId });
}
export async function endPassageJob(ctx: Ctx, input: Record<string, unknown>) {
  const deviceId = String(input.deviceId);
  const row = await hardware(ctx, deviceId);
  // The simulated device enforces its local deadline even while disconnected.
  // Stale jobs cannot end a newer or already disabled passage window.
  if (!row.state.passageUntil || row.state.passageUntil.toISOString() !== input.until || passageActive(row.state.passageUntil, ctx.now)) return;
  await ctx.tx.update(simDevice).set({ passageUntil: null, locked: true }).where(eq(simDevice.deviceId, deviceId));
  await ctx.emit("lock.passage_changed", { deviceId, until: null, reason: "Automatyczny koniec trybu stałego otwarcia" }, { facilityId: row.device.facilityId, subjectId: deviceId });
}
