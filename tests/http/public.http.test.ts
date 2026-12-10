import { expect, test } from "vitest";
import { newId } from "@/src/core/ids";
import { FacilitiesResponseSchema, FacilityDetailResponseSchema, AvailabilityResponseSchema } from "@/src/contracts/api";
import { GET as facilities } from "@/app/api/v1/facilities/route";
import { GET as detail } from "@/app/api/v1/facilities/[slug]/route";
import { GET as availability } from "@/app/api/v1/facilities/[slug]/availability/route";
import { POST as reserve } from "@/app/api/v1/reservations/route";
import { httpSetup, params, request, reserveHttp, responseBody, singleInput } from "./helpers";

httpSetup();

test("public catalog uses published model, current prices and UTC next slots, with the pool unavailable", async () => {
  const catalog = FacilitiesResponseSchema.parse(await responseBody(await facilities(request("facilities"))));
  expect(catalog.items).toHaveLength(5);
  const pitch = catalog.items.find((item) => item.slug === "orlik-husarska")!;
  expect(pitch).toMatchObject({ bookable: true, priceFromPerHour: 8000, school: { name: "Szkoła Podstawowa nr 31", district: "Czechów" } });
  expect(pitch.nextFree).toHaveLength(3);
  expect(pitch.nextFree.every((slot) => slot.state === "free" && slot.start > catalog.serverNow)).toBe(true);
  expect(catalog.items.find((item) => item.type === "basen")).toMatchObject({ bookable: false, nextFree: [] });
  const filtered = FacilitiesResponseSchema.parse(await responseBody(await facilities(request("facilities?type=sala&date=2026-12-19"))));
  expect(filtered.items).toHaveLength(2);
  expect(filtered.items.every((item) => item.type === "sala" && item.nextFree.every((slot) => slot.start.startsWith("2026-12-19")))).toBe(true);
  const room = FacilityDetailResponseSchema.parse(await responseBody(await detail(request("facilities/sala-husarska"), params({ slug: "sala-husarska" }))));
  expect(room.slug).toBe("sala-husarska");
  expect(room.bookingTypes).toEqual(["single", "recurring"]);
  expect(room.entryPath).toHaveLength(3);
  expect(room).toMatchObject({ slotMinutes: 90, holdMinutes: 15, leadMinutes: 30 });
});

test("unknown facilities and invalid availability inputs produce safe 4xx responses", async () => {
  expect(await responseBody(await detail(request("facilities/missing"), params({ slug: "missing" })), 404)).toMatchObject({ error: "not_found" });
  for (const query of ["from=2026-12-15&days=15", "from=not-a-date", "from=2026-12-15&days=0"]) {
    expect(await responseBody(await availability(request(`facilities/orlik-husarska/availability?${query}`), params({ slug: "orlik-husarska" })), 400)).toMatchObject({ error: "validation_failed" });
  }
  const fourteen = AvailabilityResponseSchema.parse(await responseBody(await availability(request("facilities/orlik-husarska/availability?from=2026-12-15&days=14"), params({ slug: "orlik-husarska" }))));
  expect(fourteen.days).toHaveLength(14);
  expect(await responseBody(await facilities(request("facilities?type=unknown")), 400)).toMatchObject({ error: "validation_failed" });
});

test("reservation requires a UUID idempotency header and strict valid JSON before writing", async () => {
  const missingOrInvalid: Record<string, string>[] = [{}, { "Idempotency-Key": "invalid" }];
  for (const headers of missingOrInvalid) {
    expect(await responseBody(await reserve(request("reservations", "POST", singleInput(), headers)), 400)).toMatchObject({ error: "validation_failed" });
  }
  expect(await responseBody(await reserve(request("reservations", "POST", { ...singleInput(), email: "invalid" }, { "Idempotency-Key": newId() })), 400)).toMatchObject({ error: "validation_failed" });
  const malformed = new Request("http://localhost:3000/api/v1/reservations", { method: "POST", body: "{", headers: { "Idempotency-Key": newId() } });
  expect(await responseBody(await reserve(malformed), 400)).toMatchObject({ error: "validation_failed" });
  await reserveHttp();
});

test("two requests for the same slot yield one 201 and one slot_taken; idempotent retry preserves links", async () => {
  const key = newId();
  const held = await reserveHttp(singleInput(), key);
  const retry = await reserveHttp(singleInput(), key);
  expect(retry).toMatchObject({ reservationId: held.reservationId, manageUrl: held.manageUrl, paymentUrl: held.paymentUrl, amount: held.amount });
  expect(await responseBody(await reserve(request("reservations", "POST", singleInput({ email: "second@example.test" }), { "Idempotency-Key": newId() })), 409)).toMatchObject({ error: "slot_taken" });
});

test("public mutations enforce school priority and disable pool sales", async () => {
  expect(await responseBody(await reserve(request("reservations", "POST", singleInput({ start: "2026-12-16T10:00:00Z" }), { "Idempotency-Key": newId() })), 422)).toMatchObject({ error: "school_time" });
  expect(await responseBody(await reserve(request("reservations", "POST", singleInput({ facilitySlug: "basen-rury" }), { "Idempotency-Key": newId() })), 422)).toMatchObject({ error: "type_not_allowed" });
});

test("concurrent HTTP holds for one slot commit exactly one reservation", async () => {
  const responses = await Promise.all(["one@example.test", "two@example.test"].map((email) =>
    reserve(request("reservations", "POST", singleInput({ email }), { "Idempotency-Key": newId() })),
  ));
  expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
  expect(await responses.find((response) => response.status === 409)!.json()).toMatchObject({ error: "slot_taken" });
});

test("reservation creation is limited to ten requests per IP per hour", async () => {
  const ip = newId(), key = newId();
  for (let attempt = 0; attempt < 10; attempt++) await reserveHttp(singleInput(), key, { "x-forwarded-for": ip });
  expect(await responseBody(await reserve(request("reservations", "POST", singleInput(), { "Idempotency-Key": key, "x-forwarded-for": ip })), 429)).toMatchObject({ error: "rate_limited" });
});
