import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { bootstrap } from "@/src/composition";
import { withCtx } from "@/src/core/ctx";
import { newId } from "@/src/core/ids";
import { accessPoint, accessGrant, credentialAssignment, eventLog, occurrence, payment, damageReport, alert } from "@/src/db/schema";
import { overview } from "@/src/modules/dispatch";
import { dailyKpis } from "@/src/modules/dispatch/kpis";
import { setupTestDb, truncateAll } from "./helpers/db";
import { accessFixture, fixtureReservation, TEST_NOW } from "./helpers/access-fixtures";
const database = setupTestDb();
beforeAll(bootstrap);
beforeEach(() => truncateAll(database));
describe("dispatcher KPI projection", () => {
  it("counts paid occurrences once, PIN attendance, damage and unresolved alerts in the visible facility scope", async () => {
    const fixture = await accessFixture(database);
    const booking = await fixtureReservation(database, fixture, "confirmed");
    await database.update(occurrence).set({ startsAt: new Date(+TEST_NOW - 3_600_000), endsAt: new Date(+TEST_NOW + 3_600_000) }).where(eq(occurrence.id, booking.occurrenceId));
    await database.insert(payment).values(["paid", "partially_refunded"].map(status => ({ id: newId(), reservationId: booking.reservationId, provider: "mock", amount: 12000, status: status as "paid" | "partially_refunded", expiresAt: TEST_NOW })));
    const [point] = await database.select().from(accessPoint).where(eq(accessPoint.facilityId, fixture.facilityId));
    const grantId = newId();
    await database.insert(accessGrant).values({ id: grantId, reservationId: booking.reservationId, facilityId: fixture.facilityId, pathName: "entry", status: "active", pinLookup: "test" });
    await database.insert(credentialAssignment).values({ id: newId(), grantId, occurrenceId: booking.occurrenceId, accessPointId: point.id, deviceId: point.deviceId, windowStart: new Date(+TEST_NOW - 3_600_000), windowEnd: new Date(+TEST_NOW + 3_600_000), pinLookup: "test" });
    const event = (type: string, payload: Record<string, unknown>, correlationId: string) => ({ type, payload, correlationId, facilityId: fixture.facilityId, occurredAt: TEST_NOW });
    const read = () => withCtx({ db: database, now: TEST_NOW }, ctx => dailyKpis(ctx, [fixture.facilityId]));
    // Remote opens and unpaired PIN acceptances do not prove successful PIN opening.
    await database.insert(eventLog).values([event("lock.opened", { by: "remote", deviceId: point.deviceId }, newId()), event("credentials.accepted", { grantId, deviceId: point.deviceId }, newId())]);
    expect((await read()).attendedOccurrences).toBe(0);
    for (let i = 0; i < 2; i++) {
      const correlation = newId();
      await database.insert(eventLog).values([event("credentials.accepted", { grantId, deviceId: point.deviceId }, correlation), event("lock.opened", { by: "credential", deviceId: point.deviceId }, correlation)]);
    }
    await database.insert(damageReport).values({ id: newId(), facilityId: fixture.facilityId, occurrenceId: booking.occurrenceId, reportedAt: TEST_NOW, description: "Siatka", photo: Buffer.from([1]), photoType: "image/png" });
    await database.insert(alert).values({ id: newId(), facilityId: fixture.facilityId, type: "DAMAGE", severity: "warning", openedAt: TEST_NOW, status: "acknowledged" });
    expect(await read()).toMatchObject({ bookedHours: 2, revenueGrosze: 12000, startedOccurrences: 1, attendedOccurrences: 1, damageReports: 1, openAlerts: 1 });
    expect(await withCtx({ db: database, now: TEST_NOW }, ctx => dailyKpis(ctx, [newId()]))).toMatchObject({ bookedHours: 0, revenueGrosze: 0, attendedOccurrences: 0, damageReports: 0, openAlerts: 0 });
    expect((await withCtx({ db: database, now: TEST_NOW }, overview)).kpis.revenueGrosze).toBe(12000);
    await database.update(occurrence).set({ status: "refunded" }).where(eq(occurrence.id, booking.occurrenceId));
    expect(await read()).toMatchObject({ bookedHours: 0, revenueGrosze: 0, startedOccurrences: 0, attendedOccurrences: 0 });
  });
});
