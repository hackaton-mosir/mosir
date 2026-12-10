import { and, desc, eq, gt, inArray } from "drizzle-orm";
import type { Ctx } from "@/src/core/ctx";
import { now } from "@/src/core/clock";
import type { Tx } from "@/src/core/db";
import { newId } from "@/src/core/ids";
import { lockKeys } from "@/src/core/locks";
import { DomainError } from "@/src/core/errors";
import { accessGrant, accessPoint, occurrence, reservation, device, facility, planVersion, resource, settingValue } from "@/src/db/schema";
import { assignBlockIds } from "@/src/modules/settings";
import { sameJson } from "./source";
import type { FacilityModel } from "./types";

export type PublishPlanInput = { schoolId: string; facilityId?: string; model: FacilityModel; yaml: string; createdBy?: string };
/** Caller owns the transaction. Recompute calendar blocks after publication in the same context. */
export async function publishPlan(context: Ctx | Tx, input: PublishPlanInput) {
  const tx = "tx" in context ? context.tx : context;
  const businessNow = "now" in context ? context.now : await now(tx);
  const { model } = input;
  await lockKeys({ tx }, [`plan:${input.facilityId ?? model.slug}`]);
  const [existing] = await tx.select().from(facility).where(input.facilityId ? eq(facility.id, input.facilityId) : eq(facility.slug, model.slug));
  const facilityId = existing?.id ?? input.facilityId ?? newId();
  await lockKeys({ tx }, [`settings:${facilityId}`]);
  const resources = await tx.select({ id: resource.id }).from(resource).where(eq(resource.facilityId, facilityId));
  await lockKeys({ tx }, resources.map((row) => `resource:${row.id}`));
  const [previous] = await tx.select().from(planVersion).where(eq(planVersion.facilityId, facilityId)).orderBy(desc(planVersion.number)).limit(1);
  if (previous && !sameJson((previous.compiled as unknown as FacilityModel).access, model.access)) {
    const active = await tx.select({ id: accessGrant.id }).from(accessGrant)
      .innerJoin(reservation, eq(reservation.id, accessGrant.reservationId))
      .innerJoin(occurrence, eq(occurrence.reservationId, reservation.id))
      .where(and(eq(accessGrant.facilityId, facilityId), inArray(accessGrant.status, ["pending", "active"]),
        inArray(reservation.status, ["held", "confirmed"]), eq(occurrence.status, "active"), gt(occurrence.endsAt, businessNow))).limit(1);
    if (active.length) throw new DomainError("paths_in_use");
  }
  const values = { schoolId: input.schoolId, slug: model.slug, name: model.name, type: model.type,
    address: model.address, timezone: model.timezone, description: model.description, amenities: model.amenities };
  if (existing) await tx.update(facility).set(values).where(eq(facility.id, facilityId));
  else await tx.insert(facility).values({ id: facilityId, ...values });
  for (const item of model.resources) await tx.insert(resource).values({ id: newId(), facilityId, name: item.name, capacityLabel: item.capacityLabel })
    .onConflictDoUpdate({ target: [resource.facilityId, resource.name], set: { capacityLabel: item.capacityLabel } });
  for (const item of model.access.devices) await tx.insert(device).values({ id: newId(), facilityId, name: item.name,
    driver: item.driver, config: { kind: item.kind, ...(item.bring ? { bring: item.bring } : {}) }, batteryPct: item.battery ?? null })
    .onConflictDoUpdate({ target: [device.facilityId, device.name], set: { driver: item.driver, config: { kind: item.kind, ...(item.bring ? { bring: item.bring } : {}) } } });
  const devices = await tx.select().from(device).where(eq(device.facilityId, facilityId));
  for (const item of model.access.points) await tx.insert(accessPoint).values({ id: newId(), facilityId, name: item.name,
    deviceId: devices.find((row) => row.name === item.device)!.id, position: item.position })
    .onConflictDoUpdate({ target: [accessPoint.facilityId, accessPoint.name], set: { deviceId: devices.find((row) => row.name === item.device)!.id, position: item.position } });
  await tx.update(planVersion).set({ status: "archived" }).where(and(eq(planVersion.facilityId, facilityId), eq(planVersion.status, "published")));
  const planVersionId = newId();
  await tx.insert(planVersion).values({ id: planVersionId, facilityId, number: (previous?.number ?? 0) + 1, yaml: input.yaml,
    compiled: model as unknown as Record<string, unknown>, status: "published", createdBy: input.createdBy,
    publishedAt: businessNow });
  await tx.update(facility).set({ currentPlanVersionId: planVersionId }).where(eq(facility.id, facilityId));
  const settings = await tx.select({ key: settingValue.key }).from(settingValue).where(eq(settingValue.facilityId, facilityId));
  for (const [key, declaration] of Object.entries(model.settings)) {
    if (settings.some((row) => row.key === key)) continue;
    const value = declaration.type === "date_blocks" ? assignBlockIds(declaration.default, [], newId) : declaration.default;
    await tx.insert(settingValue).values({ id: newId(), facilityId, key, version: 1, value, createdBy: input.createdBy });
  }
  return { facilityId, planVersionId };
}
