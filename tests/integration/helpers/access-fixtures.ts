import { eq } from "drizzle-orm";
import { newId } from "@/src/core/ids";
import type { Db } from "@/src/core/db";
import { withCtx } from "@/src/core/ctx";
import { facility, school, resource, planVersion, device, accessPoint, reservation, occurrence, engineClock } from "@/src/db/schema";
import { wallNowMs } from "@/src/core/clock";
import { loadDemoPlans } from "@/src/modules/plans";
import { ensureSimDevices } from "@/src/modules/access";
import { registerEventHandler, type EventHandler } from "@/src/core/events";
import { registerJobHandler } from "@/src/core/jobs";
import type { EventType } from "@/src/contracts/events";
import { accessModule } from "@/src/modules/access";
import { paymentsModule } from "@/src/modules/payments";

export function installTrackB() {
  const disposers: (() => void)[] = [];
  for (const registration of [accessModule, paymentsModule]) {
    for (const [type, handler] of Object.entries(registration.events)) disposers.push(registerEventHandler(type as EventType, handler as EventHandler));
    for (const [type, handler] of Object.entries(registration.jobs)) disposers.push(registerJobHandler(type, handler));
  }
  return () => disposers.reverse().forEach(dispose => dispose());
}

export const TEST_NOW = new Date("2026-12-15T16:00:00Z");
export async function accessFixture(database: Db) {
  await database.insert(engineClock).values({ id: 1, offsetMs: +TEST_NOW - wallNowMs() }).onConflictDoUpdate({ target: engineClock.id, set: { offsetMs: +TEST_NOW - wallNowMs() } });
  const model = loadDemoPlans()["orlik-husarska"];
  const schoolId = newId(), facilityId = newId(), resourceId = newId(), versionId = newId();
  await database.insert(school).values({ id: schoolId, slug: schoolId, name: "Szkoła", address: "Lublin" });
  await database.insert(facility).values({ id: facilityId, schoolId, slug: model.slug, name: model.name, type: model.type, address: model.address });
  await database.insert(resource).values({ id: resourceId, facilityId, name: model.resources[0].name });
  await database.insert(planVersion).values({ id: versionId, facilityId, number: 1, yaml: "fixture", compiled: model, status: "published", publishedAt: TEST_NOW });
  await database.update(facility).set({ currentPlanVersionId: versionId }).where(eq(facility.id, facilityId));
  const deviceIds = new Map<string, string>();
  for (const hardware of model.access.devices) {
    const id = newId(); deviceIds.set(hardware.name, id);
    await database.insert(device).values({ id, facilityId, name: hardware.name, driver: "sim", config: { kind: hardware.kind }, batteryPct: hardware.battery ?? 100 });
  }
  for (const point of model.access.points) await database.insert(accessPoint).values({ id: newId(), facilityId, name: point.name, deviceId: deviceIds.get(point.device)!, position: point.position });
  await database.transaction(tx => ensureSimDevices(tx, facilityId));
  return { model, schoolId, facilityId, resourceId, versionId, deviceIds };
}
export async function fixtureReservation(database: Db, fixture: Awaited<ReturnType<typeof accessFixture>>, status: "held" | "confirmed" = "held") {
  const reservationId = newId(), occurrenceId = newId();
  const start = "2026-12-15T18:00:00.000Z", end = "2026-12-15T19:00:00.000Z", holdExpiresAt = new Date(+TEST_NOW + 900_000);
  await database.insert(reservation).values({ id: reservationId, facilityId: fixture.facilityId, resourceId: fixture.resourceId, planVersionId: fixture.versionId, type: "single", status, emailHash: newId(), priceAmount: 12000, pricingVersion: "1", holdExpiresAt, manageTokenHash: newId(), manageTokenExpiresAt: new Date("2027-01-01T00:00:00Z"), idempotencyKey: newId() });
  await database.insert(occurrence).values({ id: occurrenceId, reservationId, startsAt: new Date(start), endsAt: new Date(end), slotsCount: 2, priceAmount: 12000, status: "active" });
  const occurrences = [{ id: occurrenceId, start, end }];
  const held = { reservationId, type: "single" as const, occurrences, holdExpiresAt: holdExpiresAt.toISOString(), amount: 12000 };
  const emitHeld = () => withCtx({ db: database, now: TEST_NOW }, ctx => ctx.emit("reservation.held", held, { facilityId: fixture.facilityId }));
  const confirm = async () => {
    await database.update(reservation).set({ status: "confirmed" }).where(eq(reservation.id, reservationId));
    await withCtx({ db: database, now: TEST_NOW }, ctx => ctx.emit("reservation.confirmed", { reservationId, occurrences }, { facilityId: fixture.facilityId }));
  };
  return { reservationId, occurrenceId, occurrences, holdExpiresAt, held, emitHeld, confirm };
}
