import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { revalidateTag } from "next/cache";
import { GET as getClock, POST as setClock } from "@/app/api/v1/dev/clock/route";
import { POST as advanceClock } from "@/app/api/v1/dev/clock/advance/route";
import { POST as reset } from "@/app/api/v1/dev/reset/route";
import { GET as state } from "@/app/api/v1/dev/state/route";
import { GET as mailbox } from "@/app/api/v1/dev/mailbox/route";
import { ClockResponseSchema, ClockChangeResponseSchema, ResetResponseSchema } from "@/src/contracts/api/dev";
import { DevStateResponseSchema, MailboxResponseSchema } from "@/src/server/dev-contracts";
import { DEMO_NOW } from "@/src/server/dev";
import { getEnv } from "@/src/core/env";
import { withCtx } from "@/src/core/ctx";
import { now, wallNowMs } from "@/src/core/clock";
import { newId } from "@/src/core/ids";
import { registerJobHandler } from "@/src/core/jobs";
import { shortCode } from "@/src/modules/booking/domain/shortCode";
import { job, engineClock, eventLog, devMailbox, planVersion, reservation } from "@/src/db/schema";
import { setupTestDb, truncateAll } from "./helpers/db";
import { createFacility } from "./helpers/fixtures";

const db = setupTestDb();
const request = (path: string, body?: unknown) => new Request(`http://localhost/api/v1/dev/${path}`, {
  method: body === undefined ? "GET" : "POST", ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});
beforeEach(async () => {
  await truncateAll(db);
  await db.insert(engineClock).values({ id: 1, offsetMs: new Date(DEMO_NOW).getTime() - wallNowMs() });
});
afterEach(() => vi.unstubAllEnvs());
it("reads/sets the business clock, runs jobs when advancing, emits changes and rejects backwards changes", async () => {
  const initial = ClockResponseSchema.parse(await (await getClock(request("clock"))).json());
  expect(new Date(initial.now).getTime()).toBeGreaterThanOrEqual(new Date(DEMO_NOW).getTime());
  expect(new Date(initial.now).getTime() - new Date(DEMO_NOW).getTime()).toBeLessThan(1000);
  const seen: string[] = [];
  const dispose = registerJobHandler("test.dev.clock", async (ctx) => { seen.push(ctx.now.toISOString()); });
  const runAt = new Date("2026-12-15T16:05:00Z");
  try {
    await withCtx({ db }, (ctx) => ctx.schedule({ type: "test.dev.clock", payload: {}, runAt }));
    const advanced = await advanceClock(request("clock/advance", { minutes: 10 }));
    const result = ClockChangeResponseSchema.parse(await advanced.json());
    expect(result.jobsRun).toBe(1);
    expect(seen).toEqual([runAt.toISOString()]);
    const set = await setClock(request("clock", { set: "2026-12-15T18:00:00Z" }));
    expect(ClockChangeResponseSchema.parse(await set.json()).to).toBe("2026-12-15T18:00:00.000Z");
    const backwards = await setClock(request("clock", { set: DEMO_NOW }));
    expect(backwards.status).toBe(422);
    expect(await backwards.json()).toMatchObject({ error: "clock_backwards" });
    for (const minutes of [-1, 0, 0.5]) expect((await advanceClock(request("clock/advance", { minutes }))).status).toBe(400);
    expect(await db.select().from(eventLog).where(eq(eventLog.type, "dev.clock_changed"))).toHaveLength(2);
  } finally { dispose(); }
});
it("reset clears old records and returns Tuesday 17:00 Warsaw in under three seconds", async () => {
  await db.insert(devMailbox).values({ id: newId(), to: "old@example.org", subject: "old", body: "old ticket", sentAt: new Date(DEMO_NOW) });
  await db.update(engineClock).set({ offsetMs: new Date("2027-01-01T00:00:00Z").getTime() - wallNowMs() });
  vi.mocked(revalidateTag).mockClear();
  const start = wallNowMs();
  const response = await reset(request("reset", {}));
  expect(response.status).toBe(200);
  expect(revalidateTag).toHaveBeenCalledExactlyOnceWith("facility-catalog", { expire: 0 });
  expect(ResetResponseSchema.parse(await response.json()).now).toBe(DEMO_NOW);
  expect(wallNowMs() - start).toBeLessThan(3000);
  const seededMail = await db.select().from(devMailbox);
  expect(seededMail).toHaveLength(6);
  expect(seededMail.every((mail) => mail.to.endsWith("@example.com"))).toBe(true);
  expect(seededMail.some((mail) => mail.subject === "old")).toBe(false);
  expect((await now(db)).getTime() - new Date(DEMO_NOW).getTime()).toBeLessThan(1000);
});
it("state lists pending job metadata and live holds without tokens, email, payloads or PINs", async () => {
  const { facilityId, resourceId } = await createFacility(db);
  const versionId = newId(), reservationId = newId();
  await db.insert(planVersion).values({ id: versionId, facilityId, number: 1, yaml: "", compiled: {} });
  await db.insert(reservation).values({ id: reservationId, facilityId, resourceId, planVersionId: versionId, type: "single", status: "held",
    email: "secret@example.org", emailHash: "email-hash", priceAmount: 12000, pricingVersion: "1", manageTokenHash: "private-token-hash",
    manageTokenExpiresAt: new Date("2027-01-01T00:00:00Z"), holdExpiresAt: new Date("2026-12-15T16:15:00Z"), idempotencyKey: newId() });
  await db.insert(job).values([
    { id: newId(), type: "notify.send", payload: { manageToken: "private-key" }, runAt: new Date(DEMO_NOW), status: "pending" },
    { id: newId(), type: "test.failed", payload: {}, runAt: new Date(DEMO_NOW), status: "failed", attempts: 5 },
  ]);
  const result = DevStateResponseSchema.parse(await (await state(request("state"))).json());
  expect(result).toMatchObject({ failedJobs: 1, assignmentsToInstall: 0,
    activeHolds: [{ shortCode: shortCode(reservationId), facilitySlug: facilityId, holdExpiresAt: "2026-12-15T16:15:00.000Z" }],
    pendingJobs: [{ type: "notify.send", attempts: 0 }] });
  for (const secret of ["private-key", "private-token-hash", "secret@example.org", "payload"]) expect(JSON.stringify(result)).not.toContain(secret);
  await db.update(reservation).set({ holdExpiresAt: new Date("2026-12-15T15:59:00Z") });
  expect((await (await state(request("state"))).json()).activeHolds).toEqual([]);
});
it("lists demo mail newest first with ISO instants", async () => {
  await db.insert(devMailbox).values([
    { id: newId(), to: "older@example.org", subject: "older", body: "old", sentAt: new Date("2026-12-15T16:00:00Z") },
    { id: newId(), to: "newer@example.org", subject: "newer", body: "new", sentAt: new Date("2026-12-15T17:00:00Z") },
  ]);
  const result = MailboxResponseSchema.parse(await (await mailbox(request("mailbox"))).json());
  expect(result.messages.map((message) => message.subject)).toEqual(["newer", "older"]);
});
it("all dev endpoints return 404 when disabled", async () => {
  for (const [key, value] of Object.entries(getEnv())) vi.stubEnv(key, value);
  vi.stubEnv("DEV_MODULES", "0");
  for (const [handler, req] of [
    [getClock, request("clock")], [setClock, request("clock", { set: DEMO_NOW })],
    [advanceClock, request("clock/advance", { minutes: 15 })], [reset, request("reset", {})],
    [state, request("state")], [mailbox, request("mailbox")],
  ] as const) expect((await handler(req)).status).toBe(404);
});
