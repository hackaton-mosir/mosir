import { beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { newId } from "@/src/core/ids";
import { pgCode } from "@/src/core/errors";
import { calendarEntry, staffUser, planVersion, reservation, payment, device, alert, accessGrant } from "@/src/db/schema";
import { setupTestDb, truncateAll } from "./helpers/db";
import { createFacility } from "./helpers/fixtures";

const db = setupTestDb();
beforeEach(() => truncateAll(db));
async function entry(resourceId: string, facilityId: string, layer: number, kind: "school" | "maintenance" | "booking", start = "10:00", end = "12:00", active = true) {
  // Raw SQL intentionally bypasses the application's calendar validation.
  return db.execute(sql`INSERT INTO calendar_entry (id, resource_id, facility_id, starts_at, ends_at, layer, kind, source_key, active)
    VALUES (${newId()}, ${resourceId}, ${facilityId}, ${`2026-12-15T${start}:00Z`}::timestamptz, ${`2026-12-15T${end}:00Z`}::timestamptz, ${layer}, ${kind}, ${newId()}, ${active})`);
}
describe("calendar database invariants", () => {
  it("I-M1: both exclusion constraints exist", async () => {
    const result = await db.execute(sql`SELECT conname FROM pg_constraint WHERE conrelid = 'calendar_entry'::regclass AND contype = 'x' ORDER BY conname`);
    expect(result.rows.map((row) => row.conname)).toEqual(["cal_no_booking_in_blocked_time", "cal_no_double_booking"]);
  });
  it("I-K1: raw overlapping booking in school time is rejected with 23P01", async () => {
    const { resourceId, facilityId } = await createFacility(db);
    await entry(resourceId, facilityId, 0, "school");
    const error = await entry(resourceId, facilityId, 1, "booking").catch((e: unknown) => e);
    expect(pgCode(error)).toEqual({ code: "23P01", constraint: "cal_no_booking_in_blocked_time" });
  });
  it("I-K2: overlapping school and maintenance blocks are allowed", async () => {
    const { resourceId, facilityId } = await createFacility(db);
    await entry(resourceId, facilityId, 0, "school");
    await entry(resourceId, facilityId, 0, "maintenance", "11:00", "13:00");
    await entry(resourceId, facilityId, 0, "school", "11:30", "14:00");
    expect(await db.select().from(calendarEntry)).toHaveLength(3);
  });
  it("rejects two overlapping bookings but allows adjacency and inactive entries", async () => {
    const { resourceId, facilityId } = await createFacility(db);
    await entry(resourceId, facilityId, 1, "booking");
    const error = await entry(resourceId, facilityId, 1, "booking", "11:00", "13:00").catch((e: unknown) => e);
    expect(pgCode(error)).toEqual({ code: "23P01", constraint: "cal_no_double_booking" });
    await entry(resourceId, facilityId, 1, "booking", "12:00", "13:00");
    await entry(resourceId, facilityId, 1, "booking", "10:00", "12:00", false);
  });
  it("validates layer-kind and nonempty periods", async () => {
    const { resourceId, facilityId } = await createFacility(db);
    for (const action of [() => entry(resourceId, facilityId, 0, "booking"), () => entry(resourceId, facilityId, 1, "booking", "12:00", "12:00")]) {
      expect(pgCode(await action().catch((e: unknown) => e))?.code).toBe("23514");
    }
  });
  it("requires a school for a school administrator", async () => {
    const error = await db.insert(staffUser).values({ id: newId(), name: "Admin", email: "admin@example.test", role: "school_admin" }).catch((e: unknown) => e);
    expect(pgCode(error)?.constraint).toBe("staff_school_required");
  });
});


describe("grant PIN length database invariant", () => {
  it("defaults legacy grants to six digits and rejects lengths outside 4–8", async () => {
    const { facilityId } = await createFacility(db);
    const make = (pinLength?: number) => db.insert(accessGrant).values({ id: newId(), facilityId,
      kind: "service", pathName: "brama", status: "active", pinLookup: "lookup", pinLength }).returning();
    expect((await make())[0].pinLength).toBe(6);
    for (const length of [4, 8]) expect((await make(length))[0].pinLength).toBe(length);
    for (const length of [3, 9]) expect(pgCode(await make(length).catch((e: unknown) => e)))
      .toEqual({ code: "23514", constraint: "grant_pin_length_range" });
  });
});

describe("partial unique indexes", () => {
  it("allows only one published plan while preserving archived versions", async () => {
    const { facilityId } = await createFacility(db);
    const first = newId();
    const make = (id: string, number: number) => db.insert(planVersion).values({ id, facilityId, number, yaml: "{}", compiled: {}, status: "published" });
    await make(first, 1);
    expect(pgCode(await make(newId(), 2).catch((e: unknown) => e))?.code).toBe("23505");
    await db.update(planVersion).set({ status: "archived" }).where(eq(planVersion.id, first));
    await make(newId(), 2);
  });
  it("allows pending payment attempts but only one paid payment per reservation", async () => {
    const { facilityId, resourceId } = await createFacility(db);
    const planId = newId(), reservationId = newId();
    const expiresAt = new Date("2026-12-15T17:15:00Z");
    await db.insert(planVersion).values({ id: planId, facilityId, number: 1, yaml: "{}", compiled: {}, status: "published" });
    await db.insert(reservation).values({ id: reservationId, facilityId, resourceId, planVersionId: planId, type: "single", status: "held", emailHash: "hash", priceAmount: 12000, pricingVersion: "1", manageTokenHash: newId(), manageTokenExpiresAt: expiresAt, idempotencyKey: newId() });
    const make = (status: "pending" | "paid") => db.insert(payment).values({ id: newId(), reservationId, provider: "mock", externalId: newId(), amount: 12000, status, expiresAt });
    await make("pending"); await make("pending"); await make("paid");
    expect(pgCode(await make("paid").catch((e: unknown) => e))?.constraint).toBe("payment_one_paid");
  });
  it("deduplicates unresolved alerts and permits a new alert after resolution", async () => {
    const { facilityId } = await createFacility(db);
    const deviceId = newId(), first = newId();
    await db.insert(device).values({ id: deviceId, facilityId, name: "brama", driver: "sim" });
    const make = (id: string) => db.insert(alert).values({ id, facilityId, deviceId, type: "LOW_BATTERY", severity: "warning", openedAt: new Date("2026-12-15T17:00:00Z") });
    await make(first);
    expect(pgCode(await make(newId()).catch((e: unknown) => e))?.constraint).toBe("alert_unresolved_device_type");
    await db.update(alert).set({ status: "resolved" }).where(eq(alert.id, first));
    await make(newId());
  });
});
