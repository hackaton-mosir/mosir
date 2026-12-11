import { expect, test, vi } from "vitest";
import { revalidateTag } from "next/cache";
import { eq } from "drizzle-orm";
import { advance, now } from "@/src/core/clock";
import { runDueJobs } from "@/src/core/jobs";
import { accessGrant, calendarEntry, credentialAssignment, devMailbox, eventLog, reservation } from "@/src/db/schema";
import { CancelResponseSchema, DispatchFeedResponseSchema, FacilityDetailResponseSchema, SettingsResponseSchema, WeekViewSchema } from "@/src/contracts/api";
import { PanelFacilitiesResponseSchema } from "@/components/panel/api";
import { GET as facilities } from "@/app/api/v1/panel/facilities/route";
import { GET as settings } from "@/app/api/v1/panel/facilities/[id]/settings/route";
import { PUT as update } from "@/app/api/v1/panel/facilities/[id]/settings/[key]/route";
import { GET as week } from "@/app/api/v1/panel/facilities/[id]/reservations/route";
import { GET as events } from "@/app/api/v1/panel/facilities/[id]/events/route";
import { POST as staffCancel } from "@/app/api/v1/panel/reservations/[id]/cancel/route";
import { GET as detail } from "@/app/api/v1/facilities/[slug]/route";
import { GET as dispatchFeed } from "@/app/api/v1/dispatch/feed/route";
import { httpSetup, loginHttp, manageHttp, params, payHttp, request, reserveHttp, responseBody, singleInput, tokenOf } from "./helpers";

const fixture = httpSetup();
const { db } = fixture;

test("staff authentication and facility ownership apply to settings, reservations and events", async () => {
  expect(await responseBody(await facilities(request("panel/facilities")), 401)).toMatchObject({ error: "unauthorized" });
  const director = await loginHttp(fixture.seed.users.sp31);
  const own = PanelFacilitiesResponseSchema.parse(await responseBody(await facilities(request("panel/facilities", "GET", undefined, { cookie: director }))));
  expect(own.items.map((item) => item.slug).sort()).toEqual(["orlik-husarska", "sala-husarska"]);
  const operator = await loginHttp(fixture.seed.users.operator);
  expect(PanelFacilitiesResponseSchema.parse(await responseBody(await facilities(request("panel/facilities", "GET", undefined, { cookie: operator })))).items).toHaveLength(5);
  const id = fixture.seed.facilities["sala-rury"];
  for (const [handler, path] of [[settings, "settings"], [week, "reservations?from=2026-12-15&to=2026-12-22"], [events, "events"]] as const) {
    expect(await responseBody(await handler(request(`panel/facilities/${id}/${path}`, "GET", undefined, { cookie: director }), params({ id })), 403)).toMatchObject({ error: "forbidden" });
  }
  expect(await responseBody(await settings(request("panel/facilities/invalid/settings", "GET", undefined, { cookie: director }), params({ id: "invalid" })), 404)).toMatchObject({ error: "not_found" });
});

test("settings enforce owner, expectedVersion, current price and editable flags", async () => {
  const id = fixture.seed.facilities["sala-husarska"];
  const director = await loginHttp(fixture.seed.users.sp31);
  const operator = await loginHttp(fixture.seed.users.operator);
  const result = SettingsResponseSchema.parse(await responseBody(await settings(request(`panel/facilities/${id}/settings`, "GET", undefined, { cookie: director }), params({ id }))));
  expect(result.items.every((item) => item.editable === (item.owner === "school"))).toBe(true);
  expect(result.calendar).toEqual({
    timezone: "Europe/Warsaw",
    schoolWeekly: [{ days: [1, 2, 3, 4, 5], from: "08:00", to: "15:00" }],
    keys: { schoolBlocks: ["blokady_szkoly"], maintenance: "przerwy_serwisowe", schoolDaysOff: "dni_wolne_od_szkoly", operatorHours: "godziny_dostepnosci" },
  });
  const price = result.items.find((item) => item.key === "cennik")!;
  const input = { value: [{ days: [1, 2, 3, 4, 5, 6, 7], from: "08:30", to: "22:30", price_per_hour: 12300 }], expectedVersion: price.version };
  const path = `panel/facilities/${id}/settings/cennik`;
  vi.mocked(revalidateTag).mockClear();
  expect(await responseBody(await update(request(path, "PUT", input, { cookie: operator }), params({ id, key: "cennik" })), 403)).toMatchObject({ error: "forbidden" });
  expect(revalidateTag).not.toHaveBeenCalled();
  expect(await responseBody(await update(request(path, "PUT", input, { cookie: director }), params({ id, key: "cennik" })))).toMatchObject({ version: price.version + 1, conflicts: 0 });
  expect(revalidateTag).toHaveBeenCalledExactlyOnceWith("facility-catalog", { expire: 0 });
  const publicView = FacilityDetailResponseSchema.parse(await responseBody(await detail(request("facilities/sala-husarska"), params({ slug: "sala-husarska" }))));
  expect(publicView.priceFromPerHour).toBe(12300);
  expect(await responseBody(await update(request(path, "PUT", input, { cookie: director }), params({ id, key: "cennik" })), 409)).toMatchObject({ error: "setting_version_conflict" });
  expect(await responseBody(await update(request(path, "PUT", { expectedVersion: 0 }, { cookie: director }), params({ id, key: "cennik" })), 400)).toMatchObject({ error: "validation_failed" });
  const block = result.items.find((item) => item.key === "blokady_szkoly")!;
  expect(await responseBody(await update(request(path, "PUT", { value: block.value, expectedVersion: block.version }, { cookie: operator }), params({ id, key: "blokady_szkoly" })), 403)).toMatchObject({ error: "forbidden" });
  expect(await responseBody(await update(request(path, "PUT", input, { cookie: director, origin: "https://external.example" }), params({ id, key: "cennik" })), 403)).toMatchObject({ error: "forbidden" });
});

test("plan extra_fields and extra_schedules become settings the director edits without publishing the plan", async () => {
  const id = fixture.seed.facilities["orlik-krasnicka"];
  const director = await loginHttp(fixture.seed.users.lo9);
  const result = SettingsResponseSchema.parse(await responseBody(await settings(request(`panel/facilities/${id}/settings`, "GET", undefined, { cookie: director }), params({ id }))));
  const limit = result.items.find((item) => item.key === "pole_dzienny_limit")!;
  expect(limit).toMatchObject({ type: "number", owner: "school", editable: true, value: 2 });
  const path = `panel/facilities/${id}/settings/pole_dzienny_limit`;
  expect(await responseBody(await update(request(path, "PUT", { value: 3, expectedVersion: limit.version }, { cookie: director }), params({ id, key: "pole_dzienny_limit" })))).toMatchObject({ version: limit.version + 1 });

  const pool = fixture.seed.facilities["basen-rury"];
  const pools = SettingsResponseSchema.parse(await responseBody(await settings(request(`panel/facilities/${pool}/settings`, "GET", undefined, { cookie: director }), params({ id: pool }))));
  const lifeguards = pools.items.find((item) => item.key === "grafik_ratownicy")!;
  expect(lifeguards).toMatchObject({ type: "date_blocks", label: "Dyżury ratowników", owner: "operator", editable: true, value: [] });
  // Legacy DSL ownership is metadata: the school manages these extra schedules too.
  const schedulePath = `panel/facilities/${pool}/settings/grafik_ratownicy`;
  const scheduleInput = { value: [], expectedVersion: lifeguards.version };
  const operator = await loginHttp(fixture.seed.users.operator);
  expect(await responseBody(await update(request(schedulePath, "PUT", scheduleInput, { cookie: operator }), params({ id: pool, key: "grafik_ratownicy" })), 403)).toMatchObject({ error: "forbidden" });
  expect(await responseBody(await update(request(schedulePath, "PUT", scheduleInput, { cookie: director }), params({ id: pool, key: "grafik_ratownicy" })))).toMatchObject({ version: lifeguards.version + 1 });
});

test("week view serializes occurrences and contains no customer details", async () => {
  const held = await reserveHttp();
  const id = fixture.seed.facilities["orlik-husarska"];
  const cookie = await loginHttp(fixture.seed.users.sp31);
  const view = WeekViewSchema.parse(await responseBody(await week(request(`panel/facilities/${id}/reservations?from=2026-12-15&to=2026-12-22`, "GET", undefined, { cookie }), params({ id }))));
  expect(view.occurrences).toHaveLength(1);
  expect(view.occurrences[0]).toMatchObject({ id: held.occurrences[0].id, reservationId: held.reservationId, cancellable: false, paymentStatus: "pending", start: held.occurrences[0].start });
  expect(JSON.stringify(view)).not.toContain("resident@example.test");
  expect(await responseBody(await week(request(`panel/facilities/${id}/reservations?from=2026-12-22&to=2026-12-15`, "GET", undefined, { cookie }), params({ id })), 400)).toMatchObject({ error: "validation_failed" });
});

test("event feed uses business time > since, is capped and ordered by business time/id, and omits payloads", async () => {
  const id = fixture.seed.facilities["orlik-husarska"];
  const cookie = await loginHttp(fixture.seed.users.sp31);
  await advance(60, db);
  const at = await now(db);
  await db.insert(eventLog).values(Array.from({ length: 205 }, (_, i) => ({
    type: "lock.opened", payload: { pin: "654321", email: "private@example.test", index: i },
    facilityId: id, occurredAt: at, correlationId: "http-test",
  })));
  const since = new Date(+at - 1).toISOString();
  const feed = DispatchFeedResponseSchema.parse(await responseBody(await events(request(`panel/facilities/${id}/events?since=${since}`, "GET", undefined, { cookie }), params({ id }))));
  expect(feed.events).toHaveLength(200);
  expect(feed.events.every((event) => event.at === at.toISOString() && event.text === "Zamek otwarty.")).toBe(true);
  expect(feed.events.map((event) => Number(event.id))).toEqual(feed.events.map((event) => Number(event.id)).sort((a, b) => b - a));
  expect(JSON.stringify(feed)).not.toMatch(/654321|private@example.test/);
  const exact = DispatchFeedResponseSchema.parse(await responseBody(await events(request(`panel/facilities/${id}/events?since=${at.toISOString()}`, "GET", undefined, { cookie }), params({ id }))));
  expect(exact.events).toEqual([]);
});

test("operator cancels a paid reservation with full refund, released slot, revoked access and private journal copy", async () => {
  const held = await reserveHttp(singleInput({ facilitySlug: "sala-rury", start: "2026-12-15T17:00:00Z" }));
  await payHttp(db, held.paymentUrl);
  expect((await manageHttp(tokenOf(held))).actions.cancel.allowed).toBe(false);
  const id = held.reservationId;
  const operator = await loginHttp(fixture.seed.users.operator);
  const reason = "Awaria instalacji — prywatna notatka operatora";
  const path = `panel/reservations/${id}/cancel`;
  const result = CancelResponseSchema.parse(await responseBody(await staffCancel(request(path, "POST", { reason, occurrenceIds: [held.occurrences[0].id] }, { cookie: operator }), params({ id }))));
  expect(result.refundAmount).toBe(held.amount);
  await runDueJobs(await now(db), { db });
  expect((await manageHttp(tokenOf(held))).payment).toEqual({ status: "refunded", refundedAmount: held.amount });
  expect((await db.select().from(accessGrant))[0].status).toBe("revoked");
  expect((await db.select().from(credentialAssignment)).every((item) => item.status === "removed")).toBe(true);
  expect((await db.select().from(calendarEntry).where(eq(calendarEntry.layer, 1))).every((item) => !item.active)).toBe(true);
  expect((await db.select().from(reservation))[0]).toMatchObject({ status: "cancelled", cancelReason: reason });
  expect((await db.select().from(eventLog).where(eq(eventLog.type, "reservation.cancelled")))[0]).toMatchObject({ actor: { kind: "staff", id: fixture.seed.users.operator }, payload: { reason, by: "staff" } });
  expect((await db.select().from(devMailbox)).some((item) => item.subject.includes("Rezerwacja anulowana"))).toBe(true);
  const facilityId = fixture.seed.facilities["sala-rury"];
  const journal = DispatchFeedResponseSchema.parse(await responseBody(await events(request(`panel/facilities/${facilityId}/events`, "GET", undefined, { cookie: operator }), params({ id: facilityId }))));
  const feed = DispatchFeedResponseSchema.parse(await responseBody(await dispatchFeed(request("dispatch/feed", "GET", undefined, { cookie: operator }))));
  for (const data of [journal, feed]) {
    expect(data.events.some((item) => item.type === "reservation.cancelled")).toBe(true);
    expect(JSON.stringify(data)).not.toContain(reason);
  }
  expect(await responseBody(await staffCancel(request(path, "POST", { reason }, { cookie: operator }), params({ id })), 409)).toMatchObject({ error: "wrong_status" });
  const replacement = await reserveHttp(singleInput({ facilitySlug: "sala-rury", start: "2026-12-15T17:00:00Z" }));
  expect(replacement.reservationId).not.toBe(id);
});

test("director may cancel only their own school's reservations", async () => {
  const held = await reserveHttp();
  await payHttp(db, held.paymentUrl);
  const id = held.reservationId;
  const path = `panel/reservations/${id}/cancel`;
  const otherDirector = await loginHttp(fixture.seed.users.lo9);
  expect(await responseBody(await staffCancel(request(path, "POST", { reason: "Awaria" }, { cookie: otherDirector }), params({ id })), 403)).toMatchObject({ error: "forbidden" });
  expect((await manageHttp(tokenOf(held))).reservation.status).toBe("confirmed");
  const director = await loginHttp(fixture.seed.users.sp31);
  expect(await responseBody(await staffCancel(request(path, "POST", { reason: "Awaria" }, { cookie: director }), params({ id })))).toMatchObject({ refundAmount: held.amount });
  expect((await db.select().from(eventLog).where(eq(eventLog.type, "reservation.cancelled")))[0].actor).toEqual({ kind: "staff", id: fixture.seed.users.sp31 });
});

test("staff cancellation requires authentication, reason, valid selection and same origin", async () => {
  const held = await reserveHttp();
  await payHttp(db, held.paymentUrl);
  const id = held.reservationId;
  const path = `panel/reservations/${id}/cancel`;
  const operator = await loginHttp(fixture.seed.users.operator);
  expect(await responseBody(await staffCancel(request(path, "POST", { reason: "Awaria" }), params({ id })), 401)).toMatchObject({ error: "unauthorized" });
  for (const body of [{}, { reason: "" }, { reason: " \n " }, { reason: "x".repeat(1001) }, { reason: "Awaria", occurrenceIds: [] }, { reason: "Awaria", occurrenceIds: ["invalid"] }]) {
    expect(await responseBody(await staffCancel(request(path, "POST", body, { cookie: operator }), params({ id })), 400)).toMatchObject({ error: "validation_failed" });
  }
  expect(await responseBody(await staffCancel(request(path, "POST", { reason: "Awaria" }, { cookie: operator, origin: "https://external.example" }), params({ id })), 403)).toMatchObject({ error: "forbidden" });
  expect(await responseBody(await staffCancel(request(path, "POST", { reason: "Awaria" }, { cookie: operator }), params({ id: "invalid" })), 404)).toMatchObject({ error: "not_found" });
  expect(await responseBody(await staffCancel(request(path, "POST", { reason: "Awaria", occurrenceIds: [fixture.seed.facilities["sala-rury"]] }, { cookie: operator }), params({ id })), 404)).toMatchObject({ error: "not_found" });
  expect((await manageHttp(tokenOf(held))).reservation.status).toBe("confirmed");
});

test("all built-in settings are school-managed; operator and other schools cannot write", async () => {
  const id = fixture.seed.facilities["orlik-husarska"];
  const own = await loginHttp(fixture.seed.users.sp31);
  const operator = await loginHttp(fixture.seed.users.operator);
  const other = await loginHttp(fixture.seed.users.lo9);
  const read = async (cookie: string) => SettingsResponseSchema.parse(await responseBody(await settings(request(`panel/facilities/${id}/settings`, "GET", undefined, { cookie }), params({ id }))));
  expect((await read(operator)).items.every(item => !item.editable)).toBe(true);
  for (const item of (await read(own)).items) {
    expect(item).toMatchObject({ owner: "school", editable: true });
    const path = `panel/facilities/${id}/settings/${item.key}`;
    const body = { value: item.value, expectedVersion: item.version };
    for (const cookie of [operator, other]) {
      expect(await responseBody(await update(request(path, "PUT", body, { cookie }), params({ id, key: item.key })), 403)).toMatchObject({ error: "forbidden" });
    }
    expect(await responseBody(await update(request(path, "PUT", body, { cookie: own }), params({ id, key: item.key })))).toMatchObject({ version: item.version + 1 });
  }
});
