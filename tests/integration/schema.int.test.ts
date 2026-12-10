import { beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { newId } from "@/src/core/ids";
import { pgCode } from "@/src/core/errors";
import { calendarEntry, staffUser } from "@/src/db/schema";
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
    expect(await db.select().from(calendarEntry)).toHaveLength(2);
  });
  it("rejects two overlapping bookings but allows adjacency and inactive entries", async () => {
    const { resourceId, facilityId } = await createFacility(db);
    await entry(resourceId, facilityId, 1, "booking");
    const error = await entry(resourceId, facilityId, 1, "booking", "11:00", "13:00").catch((e: unknown) => e);
    expect(pgCode(error)?.constraint).toBe("cal_no_double_booking");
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
