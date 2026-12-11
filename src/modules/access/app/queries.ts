import { and, eq, inArray } from "drizzle-orm";
import type { DbExecutor } from "@/src/core/db";
import type { Ctx } from "@/src/core/ctx";
import { getEnv } from "@/src/core/env";
import { accessGrant, credentialAssignment, device, planVersion, reservation, simDevice } from "@/src/db/schema";
import type { FacilityModel } from "@/src/modules/plans";
import { derivePin } from "../domain";
export type AccessDatabase = DbExecutor | Pick<Ctx, "tx">;
export const executor = (database: AccessDatabase): DbExecutor => "tx" in database ? database.tx : database;
export async function ticket(database: AccessDatabase, reservationId: string) {
  const tx = executor(database);
  const [record] = await tx.select({ grant: accessGrant, model: planVersion.compiled, reservationStatus: reservation.status }).from(accessGrant).innerJoin(reservation, eq(reservation.id, accessGrant.reservationId)).innerJoin(planVersion, eq(planVersion.id, reservation.planVersionId)).where(and(eq(accessGrant.reservationId, reservationId), eq(accessGrant.status, "active")));
  if (!record || record.reservationStatus !== "confirmed") return undefined;
  const assignments = await tx.select({ from: credentialAssignment.windowStart, to: credentialAssignment.windowEnd }).from(credentialAssignment).where(and(eq(credentialAssignment.grantId, record.grant.id), inArray(credentialAssignment.status, ["installed", "to_install"])) ).orderBy(credentialAssignment.windowStart);
  const windows = [...new Map(assignments.map(w => [w.from.toISOString(), { from: w.from.toISOString(), to: w.to.toISOString() }])).values()];
  const model = record.model as unknown as FacilityModel;
  if (record.grant.keyVersion !== 1) throw new Error("Unsupported PIN key version");
  return { pin: derivePin(getEnv().PIN_SECRET_V1, record.grant.id, record.grant.pinVersion, record.grant.pinLength), windows, entryPath: model.access.paths.find(p => p.name === record.grant.pathName)?.label ?? [] };
}
export async function deviceStatuses(database: AccessDatabase, facilityId: string) {
  const rows = await executor(database).select({ device, locked: simDevice.locked, passageUntil: simDevice.passageUntil }).from(device).leftJoin(simDevice, eq(simDevice.deviceId, device.id)).where(eq(device.facilityId, facilityId)).orderBy(device.name);
  return rows.map(({ device: row, locked, passageUntil }) => ({ id: row.id, name: row.name, kind: (row.config.kind as "lock" | "switch" | "intercom") ?? "lock", ...(passageUntil ? { passageUntil: passageUntil.toISOString() } : {}), online: row.online, ...(locked !== null ? { locked } : {}), ...(row.batteryPct !== null ? { batteryPct: row.batteryPct } : {}) }));
}
