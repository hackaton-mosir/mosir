import { beforeAll, expect, test } from "vitest";
import { and, eq } from "drizzle-orm";
import { bootstrap } from "@/src/composition";
import { withCtx } from "@/src/core/ctx";
import { runDueJobs } from "@/src/core/jobs";
import { localToInstant } from "@/src/core/time";
import { freeSlots, recomputeBlocks, checkPeriods } from "@/src/modules/calendar";
import { putSetting } from "@/src/modules/settings";
import { job, calendarEntry, resource } from "@/src/db/schema";
import { setupTestDb } from "./helpers/db";
import { demoNow, seedDemoStructure } from "./helpers/demo";
const db = setupTestDb();
let seed: Awaited<ReturnType<typeof seedDemoStructure>>;
beforeAll(async () => { bootstrap(); seed = await seedDemoStructure(db); });
test("demo availability at 17:00 keeps Tuesday 19:00 free and school time blocked", async () => {
  const facilityId = seed.facilities["orlik-husarska"];
  await withCtx({ db, now: demoNow }, async (ctx) => {
    await recomputeBlocks(ctx, facilityId);
    const days = await freeSlots(ctx, facilityId, "2026-12-15", 1);
    expect(days[0].slots.find((slot) => +slot.start === +localToInstant("2026-12-15", "19:00"))).toMatchObject({ state: "free", amount: 12000 });
    const [item] = await ctx.tx.select().from(resource).where(eq(resource.facilityId, facilityId));
    expect(await checkPeriods(ctx, item.id, [{ start: localToInstant("2026-12-16", "10:00"), end: localToInstant("2026-12-16", "11:00") }])).toEqual([{ state: "school" }]);
  });
});
test("I-K2: overlapping school blocks are accepted; recompute preserves identities and history", async () => {
  const facilityId = seed.facilities["sala-husarska"];
  await withCtx({ db, now: demoNow }, async (ctx) => {
    await recomputeBlocks(ctx, facilityId);
    const before = await ctx.tx.select().from(calendarEntry).where(eq(calendarEntry.facilityId, facilityId));
    await recomputeBlocks(ctx, facilityId);
    const after = await ctx.tx.select().from(calendarEntry).where(eq(calendarEntry.facilityId, facilityId));
    expect(after.map((row) => row.id).sort()).toEqual(before.map((row) => row.id).sort());
    await putSetting(ctx, { facilityId, key: "blokady_szkoly", expectedVersion: 1,
      actor: { id: seed.users.sp31, role: "school_admin", schoolId: seed.schools["sp-31"] },
      value: [{ from: "2026-12-16T09:00", to: "2026-12-16T14:00", note_public: "Dzień otwarty" }] });
    const rows = await ctx.tx.select().from(calendarEntry).where(and(eq(calendarEntry.facilityId, facilityId), eq(calendarEntry.publicNote, "Dzień otwarty")));
    expect(rows).toHaveLength(1);
  });
});

test("calendar horizon extends daily at 03:00 in Warsaw and schedules its next run", async () => {
  const [initial] = await db.select().from(job).where(eq(job.type, "calendar.extend_horizon"));
  expect(initial.runAt.toISOString()).toBe("2026-12-16T02:00:00.000Z");
  await runDueJobs(initial.runAt, { db, advanceClock: true });
  const pending = await db.select().from(job).where(and(eq(job.type, "calendar.extend_horizon"), eq(job.status, "pending")));
  expect(pending).toHaveLength(1);
  expect(pending[0].runAt.toISOString()).toBe("2026-12-17T02:00:00.000Z");
});
