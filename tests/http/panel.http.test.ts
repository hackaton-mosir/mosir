import { expect, test } from "vitest";
import { advance, now } from "@/src/core/clock";
import { eventLog } from "@/src/db/schema";
import { DispatchFeedResponseSchema, FacilityDetailResponseSchema, SettingsResponseSchema, WeekViewSchema } from "@/src/contracts/api";
import { PanelFacilitiesResponseSchema } from "@/components/panel/api";
import { GET as facilities } from "@/app/api/v1/panel/facilities/route";
import { GET as settings } from "@/app/api/v1/panel/facilities/[id]/settings/route";
import { PUT as update } from "@/app/api/v1/panel/facilities/[id]/settings/[key]/route";
import { GET as week } from "@/app/api/v1/panel/facilities/[id]/reservations/route";
import { GET as events } from "@/app/api/v1/panel/facilities/[id]/events/route";
import { POST as staffCancel } from "@/app/api/v1/panel/reservations/[id]/cancel/route";
import { GET as detail } from "@/app/api/v1/facilities/[slug]/route";
import { httpSetup, loginHttp, params, request, reserveHttp, responseBody } from "./helpers";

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
  const price = result.items.find((item) => item.key === "cennik")!;
  const input = { value: [{ days: [1, 2, 3, 4, 5, 6, 7], from: "08:30", to: "22:30", price_per_hour: 12300 }], expectedVersion: price.version };
  const path = `panel/facilities/${id}/settings/cennik`;
  expect(await responseBody(await update(request(path, "PUT", input, { cookie: director }), params({ id, key: "cennik" })), 403)).toMatchObject({ error: "setting_forbidden" });
  expect(await responseBody(await update(request(path, "PUT", input, { cookie: operator }), params({ id, key: "cennik" })))).toMatchObject({ version: price.version + 1, conflicts: 0 });
  const publicView = FacilityDetailResponseSchema.parse(await responseBody(await detail(request("facilities/sala-husarska"), params({ slug: "sala-husarska" }))));
  expect(publicView.priceFromPerHour).toBe(12300);
  expect(await responseBody(await update(request(path, "PUT", input, { cookie: operator }), params({ id, key: "cennik" })), 409)).toMatchObject({ error: "setting_version_conflict" });
  expect(await responseBody(await update(request(path, "PUT", { expectedVersion: 0 }, { cookie: operator }), params({ id, key: "cennik" })), 400)).toMatchObject({ error: "validation_failed" });
  const block = result.items.find((item) => item.key === "blokady_szkoly")!;
  expect(await responseBody(await update(request(path, "PUT", { value: block.value, expectedVersion: block.version }, { cookie: operator }), params({ id, key: "blokady_szkoly" })), 403)).toMatchObject({ error: "setting_forbidden" });
  expect(await responseBody(await update(request(path, "PUT", input, { cookie: operator, origin: "https://external.example" }), params({ id, key: "cennik" })), 403)).toMatchObject({ error: "forbidden" });
});

test("week view serializes occurrences and contains no customer details", async () => {
  const held = await reserveHttp();
  const id = fixture.seed.facilities["orlik-husarska"];
  const cookie = await loginHttp(fixture.seed.users.sp31);
  const view = WeekViewSchema.parse(await responseBody(await week(request(`panel/facilities/${id}/reservations?from=2026-12-15&to=2026-12-22`, "GET", undefined, { cookie }), params({ id }))));
  expect(view.occurrences).toHaveLength(1);
  expect(view.occurrences[0]).toMatchObject({ id: held.occurrences[0].id, paymentStatus: "pending", start: held.occurrences[0].start });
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

test("staff cancellation requires operator and returns 404 while the booking API has no staff cancel use case", async () => {
  const id = fixture.seed.facilities["orlik-husarska"];
  const director = await loginHttp(fixture.seed.users.sp31);
  const operator = await loginHttp(fixture.seed.users.operator);
  expect(await responseBody(await staffCancel(request(`panel/reservations/${id}/cancel`, "POST", {}, { cookie: director }), params({ id })), 403)).toMatchObject({ error: "forbidden" });
  expect(await responseBody(await staffCancel(request(`panel/reservations/${id}/cancel`, "POST", {}, { cookie: operator }), params({ id })), 404)).toMatchObject({ error: "not_found" });
});
