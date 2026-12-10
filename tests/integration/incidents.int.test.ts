import { readFileSync } from "node:fs";
import { beforeEach, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { withCtx } from "@/src/core/ctx";
import { registerEventHandler } from "@/src/core/events";
import { runSeed } from "@/src/db/seed";
import { alert, damageReport, eventLog, incidentCheckIn, occurrence, reservation } from "@/src/db/schema";
import { manageTokenFor } from "@/src/modules/booking";
import { checkIn, damageHistory, reportDamage } from "@/src/modules/incidents";
import { overview, feed } from "@/src/modules/dispatch";
import { setupTestDb, truncateAll } from "./helpers/db";

const db = setupTestDb();
const at = new Date("2026-12-15T19:00:00Z");
const image = readFileSync(new URL("../fixtures/torn-net.png", import.meta.url));
beforeEach(async () => { await truncateAll(db); await runSeed(db); });
async function booking(email = "pilkarze.husarska@example.com") {
  const [row] = await db.select().from(reservation).where(eq(reservation.email, email));
  const [term] = await db.select().from(occurrence).where(eq(occurrence.reservationId, row.id));
  return { ...row, occurrenceId: term.id, token: (await manageTokenFor(db, row.id))! };
}
it("I-S5 check-in → report → dispatcher alert and history with the previous confirmed reservation", async () => {
  const current = await booking(), previous = await booking("grupa.sasiedzka@example.com");
  await withCtx({ db, now: at }, ctx => checkIn(ctx, current.token, current.occurrenceId));
  const { reportId } = await withCtx({ db, now: at }, ctx => reportDamage(ctx, current.token, current.occurrenceId, "Rozdarta siatka <script>tekst</script>", image));
  const [report] = await db.select().from(damageReport);
  expect(report).toMatchObject({ id: reportId, facilityId: current.facilityId, occurrenceId: current.occurrenceId,
    previousOccurrenceId: previous.occurrenceId, reportedAt: at, photo: image, photoType: "image/png" });
  const [history] = (await withCtx({ db, now: at }, ctx => damageHistory(ctx, current.facilityId, true))).reports;
  expect(history.previous).toMatchObject({ email: previous.email, start: "2026-12-15T17:00:00.000Z", end: "2026-12-15T18:00:00.000Z" });
  const dashboard = await withCtx({ db, now: at }, overview);
  expect(dashboard.alerts).toContainEqual(expect.objectContaining({ type: "DAMAGE", facilitySlug: "orlik-husarska", deviceName: "Obiekt" }));
  const log = await db.select().from(eventLog).where(eq(eventLog.type, "incident.damage_reported"));
  expect(log).toHaveLength(1);
  expect(log[0].payload).toEqual({ reportId, reservationId: current.id, occurrenceId: current.occurrenceId });
  const live = await withCtx({ db, now: at }, ctx => feed(ctx, { facilityId: current.facilityId }));
  expect(JSON.stringify(live)).not.toContain("<script>");
  expect(await db.select().from(incidentCheckIn)).toHaveLength(1);
  // The predecessor reference is permanent; contact is always live, never a copied PII snapshot.
  await db.update(reservation).set({ email: null }).where(eq(reservation.id, previous.id));
  const anonymised = await withCtx({ db, now: at }, ctx => damageHistory(ctx, current.facilityId, true));
  expect(anonymised.reports[0].previous).not.toHaveProperty("email");
  expect(anonymised.reports[0].previous?.shortCode).toBe(history.previous?.shortCode);
});
it("can report without checking in, and commits the report and alert atomically", async () => {
  const current = await booking();
  const stop = registerEventHandler("alert.opened", async (_ctx, payload) => { if (payload.type === "DAMAGE") throw new Error("rollback S5"); });
  try { await expect(withCtx({ db, now: at }, ctx => reportDamage(ctx, current.token, current.occurrenceId, "Siatka", image))).rejects.toThrow("rollback S5"); }
  finally { stop(); }
  expect(await db.select().from(damageReport)).toHaveLength(0);
  expect(await db.select().from(alert).where(eq(alert.type, "DAMAGE"))).toHaveLength(0);
  await withCtx({ db, now: at }, ctx => reportDamage(ctx, current.token, current.occurrenceId, "Siatka", image));
  expect(await db.select().from(incidentCheckIn)).toHaveLength(0);
});
it("serializes concurrent check-ins: one succeeds, one returns the domain error", async () => {
  const current = await booking();
  const results = await Promise.allSettled([1, 2].map(() => withCtx({ db, now: at }, ctx => checkIn(ctx, current.token, current.occurrenceId))));
  expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
  expect(results.filter(r => r.status === "rejected")).toMatchObject([{ reason: { code: "already_checked_in" } }]);
  expect(await db.select().from(incidentCheckIn)).toHaveLength(1);
});
