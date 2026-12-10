import { and, eq, inArray } from "drizzle-orm";
import type { Ctx } from "@/src/core/ctx";
import { getEnv } from "@/src/core/env";
import { lockKeys } from "@/src/core/locks";
import { accessGrant, credentialAssignment, device } from "@/src/db/schema";
import { derivePin } from "../domain";
import { createSimDriver } from "../drivers/sim";
import { scheduleReconcile } from "./grants";

export async function reconcileDevice(ctx: Ctx, input: Record<string, unknown>) {
  const id = String(input.deviceId);
  await lockKeys(ctx, [`device:${id}`]);
  const [hardware] = await ctx.tx.select().from(device).where(eq(device.id, id));
  if (!hardware) return;
  const driver = createSimDriver(ctx.tx);
  const assignments = await ctx.tx.select({ assignment: credentialAssignment, grant: accessGrant }).from(credentialAssignment).innerJoin(accessGrant, eq(accessGrant.id, credentialAssignment.grantId)).where(and(eq(credentialAssignment.deviceId, id), inArray(credentialAssignment.status, ["to_install", "to_remove"]))).orderBy(credentialAssignment.status, credentialAssignment.id);
  // Free memory before installing new codes.
  assignments.sort((a, b) => Number(a.assignment.status !== "to_remove") - Number(b.assignment.status !== "to_remove"));
  for (const { assignment: row, grant } of assignments) {
    let ref = row.deviceCodeRef;
    const remove = row.status === "to_remove" || row.windowEnd <= ctx.now || grant.status !== "active";
    if (remove) {
      if (ref) await driver.removeCode(hardware, ref);
    } else {
      if (grant.keyVersion !== 1) throw new Error("Unsupported PIN key version");
      ref = (await driver.installCode(hardware, { ref: row.id, pin: derivePin(getEnv().PIN_SECRET_V1, grant.id, grant.pinVersion, grant.pinLength), from: row.windowStart, to: row.windowEnd })).ref;
    }
    const updated = await ctx.tx.update(credentialAssignment).set({ status: remove ? "removed" : "installed", deviceCodeRef: ref }).where(and(eq(credentialAssignment.id, row.id), eq(credentialAssignment.status, row.status))).returning();
    if (updated.length) await ctx.emit(remove ? "access.code_removed" : "access.code_installed", { deviceId: id, assignmentId: row.id, from: row.windowStart.toISOString(), to: row.windowEnd.toISOString() }, { facilityId: hardware.facilityId, subjectId: grant.reservationId ?? grant.id });
  }
}
export async function windowEnded(ctx: Ctx, input: Record<string, unknown>) {
  const ids = input.assignmentIds as string[];
  if (!Array.isArray(ids) || !ids.length) return;
  const assignments = await ctx.tx.select({ grantId: credentialAssignment.grantId }).from(credentialAssignment).where(inArray(credentialAssignment.id, ids));
  const updated = await ctx.tx.update(credentialAssignment).set({ status: "to_remove" }).where(and(inArray(credentialAssignment.id, ids), inArray(credentialAssignment.status, ["installed", "to_install"]))).returning();
  if (assignments.length) await ctx.tx.update(accessGrant).set({ status: "expired" }).where(and(
    inArray(accessGrant.id, assignments.map(row => row.grantId)), eq(accessGrant.kind, "service"), eq(accessGrant.status, "active"),
  ));
  await scheduleReconcile(ctx, updated.map(a => a.deviceId), true);
}
export async function remoteUnlockJob(ctx: Ctx, input: Record<string, unknown>) {
  const [hardware] = await ctx.tx.select().from(device).where(eq(device.id, String(input.deviceId)));
  if (!hardware) return;
  await createSimDriver(ctx.tx).remoteUnlock(hardware, String(input.reason));
  await ctx.emit("lock.opened", { deviceId: hardware.id, by: "remote", reason: String(input.reason), operatorId: String(input.operatorId) }, { facilityId: hardware.facilityId });
}
