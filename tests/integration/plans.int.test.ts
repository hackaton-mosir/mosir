import { expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { setupTestDb } from "./helpers/db";
import { seedDemoStructure } from "./helpers/demo";
import { bootstrap } from "@/src/composition";
import { hold } from "@/src/modules/booking";
import { newId } from "@/src/core/ids";
import { withCtx } from "@/src/core/ctx";
import { getFacilityBySlug, publishPlan } from "@/src/modules/plans";
import { accessGrant, accessPoint, device, facility, planVersion, resource, settingValue } from "@/src/db/schema";
const db = setupTestDb();
test("publishes demo structures with canonical slugs, defaults and stable identities", async () => {
  await seedDemoStructure(db);
  const record = (await getFacilityBySlug(db, "sala-husarska"))!;
  expect(record.model.type).toBe("sala");
  const resources = await db.select().from(resource).where(eq(resource.facilityId, record.id));
  const devices = await db.select().from(device).where(eq(device.facilityId, record.id));
  const points = await db.select().from(accessPoint).where(eq(accessPoint.facilityId, record.id));
  const settings = await db.select().from(settingValue).where(eq(settingValue.facilityId, record.id));
  expect(settings).toHaveLength(Object.keys(record.model.settings).length);
  expect(settings.every((row) => row.version === 1)).toBe(true);
  await withCtx({ db, now: new Date("2026-12-15T16:00:00Z") }, (ctx) => publishPlan(ctx, { schoolId: record.schoolId, facilityId: record.id, model: record.model, yaml: "republished" }));
  expect((await db.select().from(resource).where(eq(resource.facilityId, record.id))).map((r) => r.id)).toEqual(resources.map((r) => r.id));
  expect((await db.select().from(device).where(eq(device.facilityId, record.id))).map((r) => r.id)).toEqual(devices.map((r) => r.id));
  expect((await db.select().from(accessPoint).where(eq(accessPoint.facilityId, record.id))).map((r) => r.id)).toEqual(points.map((r) => r.id));
  expect((await db.select().from(planVersion).where(eq(planVersion.facilityId, record.id))).map((r) => r.status).sort()).toEqual(["archived", "published"]);
});

test("publication rejects access changes while a future pending grant exists, even before assignments", async () => {
  bootstrap();
  const record = (await getFacilityBySlug(db, "orlik-husarska"))!;
  const now = new Date("2026-12-15T16:00:00Z");
  const held = await withCtx({ db, now }, (ctx) => hold(ctx, { type: "single", facilitySlug: record.slug, start: "2026-12-15T18:00:00Z", slots: 1, email: "resident@example.test", termsAccepted: true }, { idempotencyKey: newId() }));
  const grantId = newId();
  await db.insert(accessGrant).values({ id: grantId, reservationId: held.reservationId, facilityId: record.id, pathName: "default", status: "pending", pinLookup: "test-hash" });
  const model = { ...record.model, access: { ...record.model.access, valid: { beforeMinutes: 20, afterMinutes: 5 } } };
  const input = { schoolId: record.schoolId, facilityId: record.id, model, yaml: "changed access" };
  await expect(withCtx({ db, now }, (ctx) => publishPlan(ctx, input))).rejects.toMatchObject({ code: "paths_in_use" });
  await db.update(accessGrant).set({ status: "revoked" }).where(eq(accessGrant.reservationId, held.reservationId));
  await expect(withCtx({ db, now }, (ctx) => publishPlan(ctx.tx, input))).resolves.toMatchObject({ facilityId: record.id });
});

test("reads facility coordinates only when both are set", async () => {
  const record = (await getFacilityBySlug(db, "sala-husarska"))!;
  await db.update(facility).set({ lat: 51.25, lng: 22.57 }).where(eq(facility.id, record.id));
  expect((await getFacilityBySlug(db, "sala-husarska"))!.coords).toEqual({ lat: 51.25, lng: 22.57 });
  await db.update(facility).set({ lat: 51.25, lng: null }).where(eq(facility.id, record.id));
  expect((await getFacilityBySlug(db, "sala-husarska"))!.coords).toBeNull();
});
