import { and, eq, ne } from "drizzle-orm";
import type { Ctx } from "@/src/core/ctx";
import { DomainError } from "@/src/core/errors";
import { getEnv } from "@/src/core/env";
import { newId } from "@/src/core/ids";
import { lockKeys } from "@/src/core/locks";
import { accessGrant, accessPoint, credentialAssignment, device } from "@/src/db/schema";
import type { ServiceCodeRequest, ServiceCodeResponse } from "@/src/contracts/api/dispatch";
import { getFacilityById } from "@/src/modules/plans";
import { grantPinLength } from "./pin-length";
import { choosePin } from "../domain";
import { scheduleReconcile } from "./grants";
import { executor, type AccessDatabase } from "./queries";

/** Only explicit access points can receive service access, never arbitrary devices. */
export async function serviceAccessPoints(database: AccessDatabase, facilityId: string) {
  return executor(database).select({ id: accessPoint.id, deviceName: device.name, online: device.online })
    .from(accessPoint).innerJoin(device, eq(device.id, accessPoint.deviceId))
    .where(and(eq(accessPoint.facilityId, facilityId), eq(device.facilityId, facilityId)))
    .orderBy(accessPoint.position, accessPoint.id);
}

/** PIN is returned once; persistence and the audit trail contain only references/HMACs. */
export async function issueServiceCode(ctx: Ctx, input: ServiceCodeRequest & { facilityId: string }): Promise<ServiceCodeResponse> {
  if (!input.reason.trim() || input.reason.trim().length > 1000) throw new DomainError("validation_failed");
  if (ctx.actor.kind !== "staff" || !ctx.actor.id) throw new DomainError("forbidden");
  const [point] = await ctx.tx.select({ point: accessPoint, device }).from(accessPoint)
    .innerJoin(device, eq(device.id, accessPoint.deviceId))
    .where(and(eq(accessPoint.id, input.accessPointId), eq(accessPoint.facilityId, input.facilityId), eq(device.facilityId, input.facilityId)));
  if (!point) throw new DomainError("not_found");
  await lockKeys(ctx, [`device:${point.device.id}`]);
  const assignments = await ctx.tx.select({ lookup: credentialAssignment.pinLookup }).from(credentialAssignment)
    .where(and(eq(credentialAssignment.deviceId, point.device.id), ne(credentialAssignment.status, "removed")));
  const facility = await getFacilityById(ctx.tx, input.facilityId);
  if (!facility) throw new DomainError("facility_not_ready");
  const pinLength = await grantPinLength(ctx, input.facilityId, facility.model);
  const grantId = newId(), assignmentId = newId();
  const choice = choosePin({ secret: getEnv().PIN_SECRET_V1, grantId, startVersion: 1, length: pinLength,
    lookupSecret: getEnv().PIN_LOOKUP_SECRET, taken: new Set(assignments.map(row => row.lookup)) });
  const expiresAt = new Date(+ctx.now + 30 * 60_000);
  await ctx.tx.insert(accessGrant).values({ id: grantId, kind: "service", facilityId: input.facilityId,
    pathName: point.point.name, status: "active", pinLength, pinVersion: choice.pinVersion, pinLookup: choice.lookup });
  await ctx.tx.insert(credentialAssignment).values({ id: assignmentId, grantId, accessPointId: point.point.id,
    deviceId: point.device.id, windowStart: ctx.now, windowEnd: expiresAt, pinLookup: choice.lookup });
  await ctx.schedule({ type: "access.window_ended", payload: { assignmentIds: [assignmentId] },
    runAt: expiresAt, dedupeKey: `window-end:${grantId}:service` });
  await scheduleReconcile(ctx, [point.device.id], true);
  await ctx.emit("access.service_code_issued", { grantId, accessPointId: point.point.id, deviceId: point.device.id,
    reason: input.reason.trim(), operatorId: ctx.actor.id, from: ctx.now.toISOString(), to: expiresAt.toISOString() },
  { facilityId: input.facilityId, subjectId: grantId });
  return { serverNow: ctx.now.toISOString(), grantId, accessPointId: point.point.id, pin: choice.pin, expiresAt: expiresAt.toISOString() };
}
