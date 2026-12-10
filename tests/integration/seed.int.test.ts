import { beforeEach, expect, test } from "vitest";
import { and, eq, gte } from "drizzle-orm";
import { hashPassword, verifyPassword } from "@/src/server/password";
import { withCtx } from "@/src/core/ctx";
import { now } from "@/src/core/clock";
import { runSeed, demoBookings } from "@/src/db/seed";
import { demoId, demoNow } from "@/src/db/seed/structure";
import { accessGrant, credentialAssignment, device, devMailbox, eventLog, facility, job,
  occurrence, payment, planVersion, reservation, school, simCode, simDevice, staffUser, alert, serviceTask } from "@/src/db/schema";
import { freeSlots } from "@/src/modules/calendar";
import { manageTokenFor, manageView, seriesPreview } from "@/src/modules/booking";
import { simDevices } from "@/src/modules/access";
import { setupTestDb, truncateAll } from "./helpers/db";

const db = setupTestDb();
beforeEach(async () => { await truncateAll(db); await runSeed(db); });

test("seed on an empty database builds five pilot facilities and six paid tickets", async () => {
  expect(await db.select().from(school)).toHaveLength(2);
  const accounts = await db.select().from(staffUser);
  expect(accounts).toHaveLength(3);
  for (const account of accounts) expect(account.passwordHash).toMatch(/^scrypt\$32768\$8\$1\$/);
  expect(await verifyPassword(process.env.DEMO_STAFF_PASSWORD ?? "sport-po-dzwonku-demo", accounts[0].passwordHash!)).toBe(true);
  expect(await db.select().from(facility)).toHaveLength(5);
  expect(await db.select().from(planVersion).where(eq(planVersion.status, "published"))).toHaveLength(5);
  expect(await db.select().from(reservation).where(eq(reservation.status, "confirmed"))).toHaveLength(demoBookings.length);
  expect(await db.select().from(payment).where(and(eq(payment.status, "paid"), gte(payment.paidAt, demoNow)))).toHaveLength(demoBookings.length);
  expect(await db.select().from(accessGrant).where(eq(accessGrant.status, "active"))).toHaveLength(demoBookings.length);
  expect(await db.select().from(credentialAssignment).where(eq(credentialAssignment.status, "installed"))).toHaveLength(13);
  expect(await db.select().from(simCode)).toHaveLength(13);
  expect(await db.select().from(devMailbox)).toHaveLength(6);
  expect(await db.select().from(simDevice)).toHaveLength((await db.select().from(device)).length);
  expect(await db.select().from(job).where(eq(job.status, "failed"))).toHaveLength(0);
  expect(await db.select().from(job).where(eq(job.type, "dispatch.check_offline"))).toEqual([
    expect.objectContaining({ status: "pending", runAt: demoNow, dedupeKey: `offline-check:${demoNow.toISOString()}` }),
  ]);
  expect(Math.abs(+(await now(db)) - +demoNow)).toBeLessThan(5000);
});

test("S1/S2 slot stays free and S3 has a confirmed Saturday reservation with a PIN", async () => {
  const days = await withCtx({ db, now: demoNow }, (ctx) => freeSlots(ctx, demoId(100), "2026-12-15", 1));
  const stateAt = (start: string) => days[0].slots.find((slot) => slot.start.toISOString() === start)?.state;
  expect(stateAt("2026-12-15T17:00:00.000Z")).toBe("taken");
  expect(stateAt("2026-12-15T18:00:00.000Z")).toBe("free");
  expect(stateAt("2026-12-15T19:00:00.000Z")).toBe("taken");
  const [s3] = await db.select().from(reservation).where(eq(reservation.email, "klub.orzel@example.com"));
  expect(s3).toMatchObject({ facilityId: demoId(102), status: "confirmed" });
  const token = await manageTokenFor(db, s3.id);
  if (!token) throw new Error("Seeded reservation has no manage token");
  const view = await withCtx({ db, now: demoNow }, (ctx) => manageView(ctx, token));
  expect(view.occurrences[0]).toMatchObject({ start: "2026-12-19T09:00:00.000Z", end: "2026-12-19T10:30:00.000Z" });
  expect(view.ticket?.pin).toMatch(/^\d{4}$/);
  const devices = await simDevices(db);
  expect(devices.find((d) => d.facilitySlug === "sala-husarska" && d.name === "wejscie_boczne"))
    .toMatchObject({ online: false, codes: [expect.objectContaining({ label: "Kod rezerwacji" })] });
  const gate = devices.find((d) => d.facilitySlug === "orlik-krasnicka" && d.name === "brama")!;
  expect(gate.batteryPct).toBe(18);
  const [batteryAlert] = await db.select().from(alert).where(and(eq(alert.deviceId, gate.id), eq(alert.type, "LOW_BATTERY"), eq(alert.status, "open")));
  expect(batteryAlert.status).toBe("open");
  expect(await db.select().from(serviceTask).where(eq(serviceTask.alertId, batteryAlert.id)))
    .toMatchObject([{ status: "open", facilityId: demoId(101), assignedTo: null }]);
  expect((await db.select().from(eventLog).where(eq(eventLog.type, "device.battery_reported"))).map((e) => e.payload))
    .toContainEqual({ deviceId: gate.id, pct: 18 });
});

test("Orlik Saturday maintenance exposes the public note and blocks the whole day", async () => {
  const days = await withCtx({ db, now: demoNow }, ctx => freeSlots(ctx, demoId(100), "2026-12-19", 1));
  expect(days[0].slots.length).toBeGreaterThan(0);
  expect(days[0].slots.every(slot => slot.state === "maintenance" && slot.note === "Wymiana siatek")).toBe(true);
  const grants = await db.select({ slug: facility.slug, length: accessGrant.pinLength }).from(accessGrant)
    .innerJoin(facility, eq(facility.id, accessGrant.facilityId));
  for (const grant of grants) expect(grant.length).toBe(["orlik-husarska", "sala-husarska"].includes(grant.slug) ? 4 : 6);
});

test("S4 preview has fourteen dates: ten free, two school events, two operator closures", async () => {
  const preview = await withCtx({ db, now: demoNow }, (ctx) => seriesPreview(ctx, "sala-husarska", {
    weekdays: [2, 4], timeFrom: "18:00", slots: 1, dateFrom: "2026-12-15", dateTo: "2027-01-28",
  }));
  expect(preview.occurrences).toHaveLength(14);
  expect(preview.freeCount).toBe(10);
  expect(preview.occurrences.filter((o) => o.state !== "free").map(({ start, state, note }) => ({ start, state, note }))).toEqual([
    { start: "2026-12-17T17:00:00.000Z", state: "school", note: "Jasełka szkolne" },
    { start: "2026-12-24T17:00:00.000Z", state: "maintenance", note: "Wigilia — sala zamknięta" },
    { start: "2026-12-31T17:00:00.000Z", state: "maintenance", note: "Sylwester — sala zamknięta" },
    { start: "2027-01-14T17:00:00.000Z", state: "school", note: "Zawody szkolne" },
  ]);
});

test("truncate then seed preserves public IDs; repeating a completed seed does not duplicate bookings", async () => {
  const identities = async () => ({
    schools: await db.select({ id: school.id, slug: school.slug }).from(school).orderBy(school.slug),
    facilities: await db.select({ id: facility.id, slug: facility.slug }).from(facility).orderBy(facility.slug),
    users: await db.select({ id: staffUser.id, name: staffUser.name }).from(staffUser).orderBy(staffUser.id),
  });
  const before = await identities();
  const bookingCount = (await db.select().from(reservation)).length;
  const occurrenceCount = (await db.select().from(occurrence)).length;
  await truncateAll(db);
  await runSeed(db);
  expect(await identities()).toEqual(before);
  await runSeed(db);
  expect(await db.select().from(reservation)).toHaveLength(bookingCount);
  expect(await db.select().from(occurrence)).toHaveLength(occurrenceCount);
});


test("repeating the seed upgrades missing demo hashes without replacing a changed password", async () => {
  const changedHash = await hashPassword("indywidualne-haslo-po-zmianie");
  await db.update(staffUser).set({ passwordHash: null }).where(eq(staffUser.id, demoId(10)));
  await db.update(staffUser).set({ passwordHash: changedHash }).where(eq(staffUser.id, demoId(11)));
  await runSeed(db);
  const [operator] = await db.select().from(staffUser).where(eq(staffUser.id, demoId(10)));
  const [director] = await db.select().from(staffUser).where(eq(staffUser.id, demoId(11)));
  expect(await verifyPassword(process.env.DEMO_STAFF_PASSWORD ?? "sport-po-dzwonku-demo", operator.passwordHash!)).toBe(true);
  expect(director.passwordHash).toBe(changedHash);
});
