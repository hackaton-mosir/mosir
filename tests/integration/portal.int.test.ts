import { beforeEach, expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { randomUUID } from "node:crypto";
import { setupTestDb, truncateAll } from "./helpers/db";
import { seedDemoStructure, demoNow } from "./helpers/demo";
import { ensureSimDevices } from "@/src/modules/access";
import { engineClock } from "@/src/db/schema";
import { bootstrap } from "@/src/composition";
import { searchListings, getAvailability, quote, createReservation, getReservation, previewSeries, payReservation } from "@/src/server/portal";
const db = setupTestDb();
beforeEach(async () => {
  bootstrap(); await truncateAll(db); const seed = await seedDemoStructure(db);
  await db.transaction(async tx => { for (const id of Object.values(seed.facilities)) await ensureSimDevices(tx, id); });
  await db.insert(engineClock).values({ id: 1, offsetMs: +demoNow - Date.now() });
});
test("portal reads real plans and business-clock slots then commits an idempotent hold before gateway creation", async () => {
  const listings = await searchListings();
  expect(listings.today).toBe("2026-12-15"); expect(listings.total).toBe(5);
  expect(listings.listings.map(l => l.slug)).toContain("sala-husarska");
  expect((await searchListings({ type: "Orlik" })).total).toBe(2);
  expect((await searchListings({ query: "pływanie" })).listings[0].slug).toBe("basen-rury");
  expect((await searchListings({ distanceKm: 1 })).total).toBe(2);
  expect((await searchListings({ priceMax: 0 })).total).toBe(0);
  expect(listings.listings.find(l => l.slug === "orlik-husarska")!.facility.pinLength).toBe(4);
  expect(listings.listings.find(l => l.slug === "sala-rury")!.facility.pinLength).toBe(6);
  const days = await getAvailability("orlik-husarska");
  expect(days).toHaveLength(7); expect(days![0].date).toBe("2026-12-15");
  expect(days![0].slots.find(s => s.start === "2026-12-15T18:00:00.000Z")).toMatchObject({ state: "free", priceGrosze: 12000 });
  expect(days!.find(d => d.date === "2026-12-19")!.slots.every(s => s.state === "maintenance" && s.note === "Wymiana siatek")).toBe(true);
  expect(await quote("orlik-husarska", "2026-12-15T18:00:00Z", 1)).toMatchObject({ priceGrosze: 12000 });
  const input = { slug: "orlik-husarska", start: "2026-12-15T18:00:00Z", slots: 1, email: "portal@example.test", consent: true, idempotencyKey: randomUUID() };
  const a = await createReservation(input); if ("error" in a) throw new Error(a.message);
  expect(a.paymentUrl).toContain("/dev/bramka/");
  const b = await createReservation(input); expect(b).toEqual(a);
  const r = await getReservation(a.token); expect(r).toMatchObject({ status: "held", pin: "", actions: { pay: true } });
  expect(await payReservation(a.token)).toHaveProperty("paymentUrl");
  expect(await createReservation({ ...input, email: "other@example.test", idempotencyKey: randomUUID() })).toMatchObject({ error: "slot_taken" });
  expect(await createReservation({ ...input, email: "bad" })).toMatchObject({ error: "invalid_email", details: { email: expect.any(String) } });
  expect(await createReservation({ ...input, consent: false })).toMatchObject({ error: "terms_required", details: { consent: expect.any(String) } });
  expect(await getReservation("missing")).toBeNull();
});
test("series preview returns ten free and four blocked occurrences and buys exactly the free snapshot", async () => {
  const request = { weekdays: [2, 4], timeFrom: "18:00", slots: 1, dateFrom: "2026-12-15", dateTo: "2027-01-28" };
  const preview = await previewSeries("sala-husarska", request); if ("error" in preview) throw new Error(preview.message);
  expect(preview.freeCount).toBe(10); expect(preview.occurrences).toHaveLength(14);
  const input = { slug: "sala-husarska", start: "", slots: 1, email: "club@example.test", consent: true, idempotencyKey: randomUUID(), series: { ...request, expectedStarts: preview.occurrences.filter(o => o.state === "free").map(o => o.start) } };
  expect(await createReservation({ ...input, series: { ...input.series, expectedStarts: [preview.occurrences[0].start] } })).toMatchObject({ error: "series_changed" });
  const bought = await createReservation(input); if ("error" in bought) throw new Error(bought.message);
  expect((await getReservation(bought.token))!.occurrences).toHaveLength(10);
});
test("expired hold is decided server-side and returns the slot to the pool without a PIN", async () => {
  const held = await createReservation({ slug: "orlik-husarska", start: "2026-12-15T18:00:00Z", slots: 1, email: "expired@example.test", consent: true, idempotencyKey: randomUUID() });
  if ("error" in held) throw new Error(held.message);
  await db.update(engineClock).set({ offsetMs: +demoNow + 16 * 60_000 - Date.now() });
  expect(await getReservation(held.token)).toMatchObject({ status: "expired", pin: "", actions: { pay: false } });
  expect(await quote("orlik-husarska", "2026-12-15T18:00:00Z", 1)).toHaveProperty("priceGrosze");
});

test("paid gateway yields a four-digit ticket and S3 changes one occurrence with real rebook/refund actions", async () => {
  const { gatewayPay, createMockProvider, processWebhook } = await import("@/src/modules/payments");
  const { withCtx } = await import("@/src/core/ctx");
  const { putSetting } = await import("@/src/modules/settings");
  const { staffUser, facility } = await import("@/src/db/schema");
  const { eq } = await import("drizzle-orm");
  const { rebookReservation, refundReservationOccurrence, cancelReservation } = await import("@/src/server/portal");
  const held = await createReservation({ slug: "sala-husarska", start: "2026-12-19T09:00:00Z", slots: 1, email: "s3@example.test", consent: true, idempotencyKey: randomUUID() });
  if ("error" in held) throw new Error(held.message);
  await gatewayPay(held.paymentUrl.split("/").at(-1)!, db, async (_url, body, headers) => processWebhook(db, createMockProvider(db), body, headers));
  const ticket = (await getReservation(held.token))!;
  expect(ticket.status).toBe("confirmed"); expect(ticket.pin).toMatch(/^\d{4}$/); expect(ticket.windows).toHaveLength(1); expect(ticket.entryPath).toHaveLength(3);
  const [record] = await db.select().from(facility).where(eq(facility.slug, "sala-husarska"));
  const [admin] = await db.select().from(staffUser).where(eq(staffUser.schoolId, record.schoolId));
  await withCtx({ db, now: demoNow }, ctx => putSetting(ctx, { facilityId: record.id, key: "blokady_szkoly", value: [{ from: "2026-12-19T09:00", to: "2026-12-19T14:00", note_public: "Dzień otwarty" }], expectedVersion: 1, actor: { id: admin.id, role: "school_admin", schoolId: record.schoolId } }));
  const conflicted = (await getReservation(held.token))!;
  const item = conflicted.occurrences.find(o => o.status === "conflicted")!;
  expect(item.conflict!.proposals).toHaveLength(3);
  expect(conflicted.windows).toHaveLength(0);
  const changed = await rebookReservation(held.token, item.id, item.conflict!.proposals[0].start);
  expect(changed).not.toHaveProperty("error");
  const moved = (await getReservation(held.token))!;
  expect(moved.occurrences.map(o => o.status)).toContain("rebooked"); expect(moved.windows).toHaveLength(1);
  // A stale conflict form is rejected instead of refunding an already moved occurrence.
  expect(await refundReservationOccurrence(held.token, item.id)).toMatchObject({ error: "wrong_status" });
  if (moved.actions.cancel.allowed) expect(await cancelReservation(held.token)).toHaveProperty("refundAmount");
});

test("portal cancels before the deadline and refunds a conflicted occurrence", async () => {
  const { gatewayPay, createMockProvider, processWebhook } = await import("@/src/modules/payments");
  const { withCtx } = await import("@/src/core/ctx");
  const { putSetting } = await import("@/src/modules/settings");
  const { staffUser, facility } = await import("@/src/db/schema");
  const { eq } = await import("drizzle-orm");
  const { cancelReservation, refundReservationOccurrence } = await import("@/src/server/portal");
  async function paid(slug: string, start: string) {
    const held = await createReservation({ slug, start, slots: 1, email: "cancel@example.test", consent: true, idempotencyKey: randomUUID() });
    if ("error" in held) throw new Error(held.message);
    await gatewayPay(held.paymentUrl.split("/").at(-1)!, db, async (_url, body, headers) => processWebhook(db, createMockProvider(db), body, headers));
    return held;
  }
  const single = await paid("orlik-husarska", "2026-12-16T18:00:00Z");
  expect((await getReservation(single.token))!.actions.cancel.allowed).toBe(true);
  expect(await cancelReservation(single.token)).toMatchObject({ refundAmount: 12000 });
  expect(await getReservation(single.token)).toMatchObject({ status: "cancelled", pin: "" });
  expect(await quote("orlik-husarska", "2026-12-16T18:00:00Z", 1)).toHaveProperty("priceGrosze");
  const schoolBooking = await paid("sala-husarska", "2026-12-19T09:00:00Z");
  const [record] = await db.select().from(facility).where(eq(facility.slug, "sala-husarska"));
  const [admin] = await db.select().from(staffUser).where(eq(staffUser.schoolId, record.schoolId));
  await withCtx({ db, now: demoNow }, ctx => putSetting(ctx, { facilityId: record.id, key: "blokady_szkoly", value: [{ from: "2026-12-19T09:00", to: "2026-12-19T14:00", note_public: "Dzień otwarty" }], expectedVersion: 1, actor: { id: admin.id, role: "school_admin", schoolId: record.schoolId } }));
  const conflict = (await getReservation(schoolBooking.token))!.occurrences[0];
  const refunded = await refundReservationOccurrence(schoolBooking.token, conflict.id);
  expect(refunded).not.toHaveProperty("error");
  expect(await getReservation(schoolBooking.token)).toMatchObject({ status: "cancelled", pin: "", occurrences: [{ status: "refunded" }] });
});

test("nearby proposals: same kind of facility, free for the whole requested time, never the one picked", async () => {
  const { findNearby } = await import("@/src/server/portal");
  // 19.12 Orlik Husarska is closed all day for maintenance; Orlik Kraśnicka is ~1.6 km away.
  const wanted = "2026-12-19T15:00:00Z";
  expect((await getAvailability("orlik-husarska"))!.find(d => d.date === "2026-12-19")!.slots.every(s => s.state === "maintenance")).toBe(true);
  const found = await findNearby("orlik-husarska", wanted, 2);
  if ("error" in found) throw new Error(found.message);
  expect(found).toEqual([expect.objectContaining({ slug: "orlik-krasnicka", typeLabel: "Orlik", start: "2026-12-19T15:00:00.000Z", end: "2026-12-19T17:00:00.000Z", slots: 2 })]);
  expect(found[0].distanceKm).toBeGreaterThan(0); expect(found[0].distanceKm).toBeLessThan(5);
  expect(found[0].priceGrosze).toBe((await quote("orlik-krasnicka", wanted, 2) as { priceGrosze: number }).priceGrosze);
  // Once the nearby facility is taken for part of that time it is no longer proposed.
  const taken = await createReservation({ slug: "orlik-krasnicka", start: "2026-12-19T16:00:00Z", slots: 1, email: "nearby@example.test", consent: true, idempotencyKey: randomUUID() });
  if ("error" in taken) throw new Error(taken.message);
  expect(await findNearby("orlik-husarska", wanted, 2)).toEqual([]);
  expect(await findNearby("orlik-husarska", wanted, 1)).toHaveLength(1);
  // The only pool has no facility of the same kind to offer.
  expect(await findNearby("basen-rury", wanted, 1)).toEqual([]);
  expect(await findNearby("missing", wanted, 1)).toMatchObject({ error: "not_found" });
  expect(await findNearby("orlik-husarska", "nonsense", 1)).toMatchObject({ error: "not_aligned" });
  expect(await findNearby("orlik-husarska", wanted, 99)).toMatchObject({ error: "too_many_slots" });
});
