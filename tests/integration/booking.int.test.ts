import { beforeAll, beforeEach, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { newId } from "@/src/core/ids";
import { withCtx } from "@/src/core/ctx";
import { bootstrap } from "@/src/composition";
import { hold, findByToken, manageView, seriesPreview } from "@/src/modules/booking";
import { getFacilityBySlug } from "@/src/modules/plans";
import { putSetting } from "@/src/modules/settings";
import { reservation, resource } from "@/src/db/schema";
import { setupTestDb, truncateAll } from "./helpers/db";
import { demoNow, seedDemoStructure } from "./helpers/demo";
const db = setupTestDb();
const input = (start = "2026-12-15T18:00:00Z", email = "resident@example.test") => ({ type: "single" as const, facilitySlug: "orlik-husarska", start, slots: 1, email, termsAccepted: true as const });
let seed: Awaited<ReturnType<typeof seedDemoStructure>>;
beforeAll(() => bootstrap());
beforeEach(async () => { await truncateAll(db); seed = await seedDemoStructure(db); });
const create = (start?: string, email?: string, key = newId(), now = demoNow) => withCtx({ db, now }, (ctx) => hold(ctx, input(start, email), { idempotencyKey: key }));
test("I-R1: two parallel connections yield exactly one hold and one slot_taken", async () => {
  const results = await Promise.allSettled([create(undefined, "one@example.test"), create(undefined, "two@example.test")]);
  expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  expect(results.find((result) => result.status === "rejected")).toMatchObject({ reason: { code: "slot_taken" } });
  expect(await db.select().from(reservation)).toHaveLength(1);
});
test("I-R2: parallel idempotent retries return the same reservation, occurrences and capability", async () => {
  const key = newId();
  const [a, b] = await Promise.all([create(undefined, undefined, key), create(undefined, undefined, key)]);
  expect(a).toEqual(b);
  expect(await db.select().from(reservation)).toHaveLength(1);
  const token = a.manageUrl.split("/").at(-1)!;
  const row = await withCtx({ db, now: demoNow }, (ctx) => findByToken(ctx, token));
  expect(row.manageTokenHash).not.toContain(token);
  expect(Buffer.from(token, "base64url")).toHaveLength(32);
  await expect(withCtx({ db, now: demoNow }, (ctx) => findByToken(ctx, `${token.slice(0, -1)}!`))).rejects.toMatchObject({ code: "not_found" });
  expect((await withCtx({ db, now: demoNow }, (ctx) => manageView(ctx, token))).reservation.status).toBe("held");
  await expect(withCtx({ db, now: new Date("2027-02-01T00:00:00Z") }, (ctx) => findByToken(ctx, token))).rejects.toMatchObject({ code: "manage_link_expired" });
});
test("I-R3: fourth active hold per normalized email is rejected", async () => {
  for (const start of ["2026-12-15T18:00:00Z", "2026-12-15T19:00:00Z", "2026-12-15T20:00:00Z"]) await create(start);
  await expect(create("2026-12-16T18:00:00Z", "RESIDENT@example.test")).rejects.toMatchObject({ code: "too_many_holds" });
});
test("I-R4: school and maintenance have explicit errors; touching intervals remain legal", async () => {
  await expect(create("2026-12-16T09:00:00Z")).rejects.toMatchObject({ code: "school_time" });
  await withCtx({ db, now: demoNow }, (ctx) => putSetting(ctx, { facilityId: seed.facilities["orlik-husarska"], key: "przerwy_serwisowe", value: [{ from: "2026-12-16T19:00", to: "2026-12-16T20:00" }],
    expectedVersion: 1, actor: { id: seed.users.sp31, role: "school_admin", schoolId: seed.schools["sp-31"] } }));
  await expect(create("2026-12-16T18:00:00Z")).rejects.toMatchObject({ code: "maintenance" });
  await create("2026-12-15T18:00:00Z");
  await create("2026-12-15T19:00:00Z");
});
test("I-R5: new hold first expires stale unprocessed hold on the resource", async () => {
  const a = await create();
  const b = await create(undefined, "other@example.test", newId(), new Date("2026-12-15T16:15:00Z"));
  expect(b.reservationId).not.toBe(a.reservationId);
  const [old] = await db.select().from(reservation).where(eq(reservation.id, a.reservationId));
  expect(old.status).toBe("expired");
});
test("I-R9: series snapshot changes are rejected and a fresh snapshot can be purchased atomically", async () => {
  const request = { weekdays: [2, 4], timeFrom: "18:00", slots: 1, dateFrom: "2026-12-15", dateTo: "2027-01-28" };
  const preview = await withCtx({ db, now: demoNow }, (ctx) => seriesPreview(ctx, "sala-husarska", request));
  expect(preview.occurrences).toHaveLength(14);
  expect(preview.freeCount).toBe(10);
  const buy = (expectedStarts: string[]) => withCtx({ db, now: demoNow }, (ctx) => hold(ctx, { ...request, type: "recurring", facilitySlug: "sala-husarska", email: "club@example.test", termsAccepted: true, expectedStarts }, { idempotencyKey: newId() }));
  await expect(buy([preview.occurrences[0].start])).rejects.toMatchObject({ code: "series_changed", details: { freeCount: 10 } });
  const held = await buy(preview.occurrences.filter((o) => o.state === "free").map((o) => o.start));
  expect(held.occurrences).toHaveLength(10);
  expect(held.amount).toBe(preview.totalAmount);
  const record = (await getFacilityBySlug(db, "sala-husarska"))!;
  expect(await db.select().from(resource).where(eq(resource.facilityId, record.id))).toHaveLength(1);
});

test("series preview rejects an unbounded horizon before expanding dates", async () => {
  await expect(withCtx({ db, now: demoNow }, (ctx) => seriesPreview(ctx, "sala-husarska", {
    weekdays: [2], timeFrom: "18:00", slots: 1, dateFrom: "2026-12-15", dateTo: "9999-12-31",
  }))).rejects.toMatchObject({ code: "too_far" });
});
