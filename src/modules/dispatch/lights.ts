import { eq, and } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "@/src/core/ctx";
import { lockKeys } from "@/src/core/locks";
import { device, simDevice } from "@/src/db/schema";
import { createSimDriver } from "@/src/modules/access";
import { getFacilityById, type FacilityModel } from "@/src/modules/plans";
import { evaluateLights } from "./domain";
import { providers } from "./ports";

const Input = z.object({ facilityId: z.uuid() });
// Current plans declare switch devices directly; future plans may name one explicitly.
export function lightDeviceName(model: FacilityModel): string | undefined {
  return model.lighting?.device ?? model.access.devices.find(item => item.kind === "switch")?.name;
}
export async function onScheduleChanged(ctx: Ctx, input: { facilityId: string }): Promise<void> {
  const { facilityId } = Input.parse(input);
  await lockKeys(ctx, [`dispatch:lights:${facilityId}`]);
  await ctx.cancelJobs(`dispatch:lights:${facilityId}:`);
  await ctx.schedule({ type: "dispatch.evaluate_lights", payload: { facilityId }, runAt: ctx.now, dedupeKey: `dispatch:lights:${facilityId}:evaluate` });
}
export async function onReservationChanged(ctx: Ctx, { reservationId }: { reservationId: string }): Promise<void> {
  const facilityId = await providers.reservationFacility(ctx.tx, reservationId);
  if (facilityId) await onScheduleChanged(ctx, { facilityId });
}
export async function evaluateFacilityLights(ctx: Ctx, input: Record<string, unknown>): Promise<void> {
  const { facilityId } = Input.parse(input);
  await lockKeys(ctx, [`dispatch:lights:${facilityId}`]);
  const record = await getFacilityById(ctx.tx, facilityId);
  if (!record) return;
  const lightName = lightDeviceName(record.model);
  if (!lightName) return;
  const [hardware] = await ctx.tx.select({ id: device.id, switchOn: simDevice.switchOn }).from(device)
    .innerJoin(simDevice, eq(simDevice.deviceId, device.id))
    .where(and(eq(device.facilityId, facilityId), eq(device.name, lightName)));
  if (!hardware) return;
  const beforeMinutes = record.model.access.valid.beforeMinutes;
  const afterMinutes = record.model.access.valid.afterMinutes;
  const from = new Date(+ctx.now - afterMinutes * 60_000);
  const to = new Date(+ctx.now + (record.model.booking.horizonDays + 1) * 86_400_000);
  const occurrences = await providers.schedule(ctx.tx, facilityId, from, to);
  const desired = evaluateLights({ occurrences, now: ctx.now, beforeMinutes, afterMinutes });
  if (desired.on !== hardware.switchOn) {
    await createSimDriver(ctx.tx).setSwitch({ id: hardware.id }, desired.on);
    await ctx.emit("light.switched", { on: desired.on }, { facilityId, subjectId: hardware.id });
  }
  for (const runAt of desired.boundaries) await ctx.schedule({ type: "dispatch.evaluate_lights", payload: { facilityId }, runAt,
    dedupeKey: `dispatch:lights:${facilityId}:boundary:${runAt.toISOString()}` });
}
