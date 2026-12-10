import { and, eq, inArray, ne } from "drizzle-orm";
import type { Ctx } from "@/src/core/ctx";
import type { EventHandler } from "@/src/core/events";
import type { EventOccurrence } from "@/src/contracts/events";
import { getEnv } from "@/src/core/env";
import { newId } from "@/src/core/ids";
import { lockKeys } from "@/src/core/locks";
import { DomainError } from "@/src/core/errors";
import { accessGrant, accessPoint, credentialAssignment, planVersion, reservation } from "@/src/db/schema";
import type { FacilityModel } from "@/src/modules/plans";
import { grantPinLength } from "./pin-length";
import { choosePin, grantWindow } from "../domain";

export async function reservationModel(ctx: Pick<Ctx, "tx">, id: string) {
  const [record] = await ctx.tx.select({ reservation, compiled: planVersion.compiled }).from(reservation).innerJoin(planVersion, eq(planVersion.id, reservation.planVersionId)).where(eq(reservation.id, id));
  if (!record) throw new DomainError("not_found");
  return { ...record.reservation, model: record.compiled as unknown as FacilityModel };
}
export async function scheduleReconcile(ctx: Ctx, deviceIds: string[], immediate = false) {
  for (const id of [...new Set(deviceIds)].sort()) {
    if (immediate) await ctx.cancelJobs(`reconcile:${id}`);
    await ctx.schedule({ type: "access.reconcile_device", payload: { deviceId: id }, runAt: ctx.now, dedupeKey: `reconcile:${id}` });
  }
}
export const onHeld: EventHandler<"reservation.held"> = async (ctx, input) => {
  await lockKeys(ctx, [`grant:${input.reservationId}`]);
  const [existing] = await ctx.tx.select().from(accessGrant).where(eq(accessGrant.reservationId, input.reservationId));
  if (existing) return;
  const record = await reservationModel(ctx, input.reservationId);
  const pinLength = await grantPinLength(ctx, record.facilityId, record.model);
  const id = newId();
  await ctx.tx.insert(accessGrant).values({ id, reservationId: record.id, facilityId: record.facilityId, pathName: record.model.access.path, status: "pending", pinLength, keyVersion: 1, pinVersion: 1, pinLookup: "" });
  await ctx.emit("access.granted", { grantId: id, reservationId: record.id }, { facilityId: record.facilityId, subjectId: record.id });
};
async function addAssignments(ctx: Ctx, grant: typeof accessGrant.$inferSelect, occurrences: EventOccurrence[], model: FacilityModel) {
  const path = model.access.paths.find(p => p.name === grant.pathName);
  if (!path) throw new DomainError("facility_not_ready");
  const points = await ctx.tx.select().from(accessPoint).where(and(eq(accessPoint.facilityId, grant.facilityId), inArray(accessPoint.name, path.points)));
  if (points.length !== path.points.length) throw new DomainError("facility_not_ready");
  await lockKeys(ctx, points.map(p => `device:${p.deviceId}`));
  for (const item of occurrences) {
    const window = grantWindow({ start: new Date(item.start), end: new Date(item.end) }, model.access.valid.beforeMinutes, model.access.valid.afterMinutes);
    const ids: string[] = [];
    for (const point of points) {
      const [created] = await ctx.tx.insert(credentialAssignment).values({ id: newId(), grantId: grant.id, occurrenceId: item.id, accessPointId: point.id, deviceId: point.deviceId, windowStart: window.start, windowEnd: window.end, pinLookup: grant.pinLookup }).onConflictDoNothing().returning({ id: credentialAssignment.id });
      if (created) ids.push(created.id);
    }
    if (ids.length) await ctx.schedule({ type: "access.window_ended", payload: { assignmentIds: ids }, runAt: window.end, dedupeKey: `window-end:${grant.id}:${item.id}` });
  }
  await scheduleReconcile(ctx, points.map(p => p.deviceId));
}
export const onConfirmed: EventHandler<"reservation.confirmed"> = async (ctx, input) => {
  await lockKeys(ctx, [`grant:${input.reservationId}`]);
  const [grant] = await ctx.tx.select().from(accessGrant).where(eq(accessGrant.reservationId, input.reservationId)).for("update");
  if (!grant || grant.status !== "pending") return;
  const record = await reservationModel(ctx, input.reservationId);
  const path = record.model.access.paths.find(p => p.name === grant.pathName);
  if (!path) throw new DomainError("facility_not_ready");
  const points = await ctx.tx.select().from(accessPoint).where(and(eq(accessPoint.facilityId, grant.facilityId), inArray(accessPoint.name, path.points)));
  if (!points.length) throw new DomainError("facility_not_ready");
  await lockKeys(ctx, points.map(p => `device:${p.deviceId}`));
  const assignments = await ctx.tx.select({ lookup: credentialAssignment.pinLookup }).from(credentialAssignment).where(and(inArray(credentialAssignment.deviceId, points.map(p => p.deviceId)), ne(credentialAssignment.status, "removed")));
  const choice = choosePin({ secret: getEnv().PIN_SECRET_V1, grantId: grant.id, startVersion: grant.pinVersion, length: grant.pinLength, lookupSecret: getEnv().PIN_LOOKUP_SECRET, taken: new Set(assignments.map(a => a.lookup)) });
  const [active] = await ctx.tx.update(accessGrant).set({ status: "active", pinVersion: choice.pinVersion, pinLookup: choice.lookup }).where(and(eq(accessGrant.id, grant.id), eq(accessGrant.status, "pending"))).returning();
  if (!active) return;
  await addAssignments(ctx, active, input.occurrences, record.model);
  await ctx.emit("access.activated", { grantId: grant.id, reservationId: input.reservationId }, { facilityId: grant.facilityId, subjectId: input.reservationId });
};
export async function removeAssignments(ctx: Ctx, reservationId: string, occurrenceIds?: string[]) {
  const grants = await ctx.tx.select().from(accessGrant).where(eq(accessGrant.reservationId, reservationId)).for("update");
  if (!grants.length || occurrenceIds?.length === 0) return;
  const changed = await ctx.tx.update(credentialAssignment).set({ status: "to_remove" }).where(and(inArray(credentialAssignment.grantId, grants.map(g => g.id)), inArray(credentialAssignment.status, ["installed", "to_install"]), occurrenceIds ? inArray(credentialAssignment.occurrenceId, occurrenceIds) : undefined)).returning();
  await scheduleReconcile(ctx, changed.map(a => a.deviceId), true);
  if (!occurrenceIds) for (const grant of grants) {
    const updated = await ctx.tx.update(accessGrant).set({ status: "revoked" }).where(and(eq(accessGrant.id, grant.id), inArray(accessGrant.status, ["pending", "active"]))).returning();
    if (updated.length) await ctx.emit("access.revoked", { grantId: grant.id, reservationId }, { facilityId: grant.facilityId, subjectId: reservationId });
  }
}
export const onReservationClosed: EventHandler<"reservation.expired"> = (ctx, input) => removeAssignments(ctx, input.reservationId);
export const onCancelled: EventHandler<"reservation.cancelled"> = async (ctx, input) => {
  const [record] = await ctx.tx.select().from(reservation).where(eq(reservation.id, input.reservationId));
  await removeAssignments(ctx, input.reservationId, record?.status === "cancelled" ? undefined : input.occurrenceIds);
};
export const onOccurrencesRemoved: EventHandler<"reservation.conflicted"> = (ctx, input) => removeAssignments(ctx, input.reservationId, input.occurrenceIds);
export const onOccurrenceAdded: EventHandler<"occurrence.rebooked"> = async (ctx, input) => {
  await removeAssignments(ctx, input.reservationId, [input.oldOccurrenceId]);
  const [grant] = await ctx.tx.select().from(accessGrant).where(and(eq(accessGrant.reservationId, input.reservationId), eq(accessGrant.status, "active"))).for("update");
  if (grant) await addAssignments(ctx, grant, [input.newOccurrence], (await reservationModel(ctx, input.reservationId)).model);
};
export const onDeviceOnline: EventHandler<"device.online"> = (ctx, input) => scheduleReconcile(ctx, [input.deviceId], true);
