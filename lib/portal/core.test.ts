import { beforeEach, describe, expect, it } from "vitest";
import { createPortal, overlaps, type Portal } from "./core";
import type { CreateReservationInput, Result } from "./types";

const START = "2026-12-16T17:00:00.000Z"; // 18:00 Warsaw
const INPUT: CreateReservationInput = { slug: "orlik-husarska", start: START, slots: 1, email: "ania@example.com", consent: true };

function value<T>(result: Result<T>): T {
  if (typeof result === "object" && result !== null && "error" in result) throw new Error(result.error);
  return result as T;
}

describe("portal reservation seam", () => {
  let now: number;
  let portal: Portal;
  const state = () => portal.getAvailability(INPUT.slug)!.flatMap((d) => d.slots).find((s) => s.start === START)!.state;
  beforeEach(() => {
    now = Date.parse("2026-12-15T16:40:00Z");
    portal = createPortal({ now: () => now, store: new Map() });
  });

  it("creates a 15 minute hold, prices it on the server and blocks availability", () => {
    const { token } = value(portal.createReservation(INPUT));
    expect(token).toMatch(/^[\w-]{43}$/);
    expect(portal.getReservation(token)).toMatchObject({ status: "held", priceGrosze: 12000, pin: "", validFrom: "", validTo: "", holdExpiresAt: new Date(now + 900_000).toISOString() });
    expect(state()).toBe("taken");
    expect(portal.searchListings({ query: "Husarska", type: "orlik", dateFrom: "2026-12-16" }).listings.flatMap((l) => l.nextFree).some((s) => s.start === START)).toBe(false);
  });

  it("allows exactly one of two simultaneous attempts", async () => {
    const results = await Promise.all([Promise.resolve().then(() => portal.createReservation(INPUT)), Promise.resolve().then(() => portal.createReservation({ ...INPUT, email: "inna@example.com" }))]);
    expect(results.filter((r) => "token" in r)).toHaveLength(1);
    expect(results.filter((r) => "error" in r)).toEqual([expect.objectContaining({ error: "slot_taken" })]);
  });

  it("checks overlapping multi-slot ranges, including containment", () => {
    value(portal.createReservation({ ...INPUT, start: "2026-12-18T16:00:00Z", slots: 2 }));
    expect(portal.createReservation({ ...INPUT, start: "2026-12-18T17:00:00Z" })).toMatchObject({ error: "slot_taken" });
  });

  it("allows two touching reservations [start,end)", () => {
    value(portal.createReservation({ ...INPUT, start: "2026-12-18T16:00:00Z" }));
    expect(portal.createReservation({ ...INPUT, start: "2026-12-18T17:00:00Z" })).toHaveProperty("token");
  });

  it("keeps the hold until the last millisecond, then lazily expires and releases it", () => {
    const { token } = value(portal.createReservation(INPUT));
    now += 900_000 - 1;
    expect(state()).toBe("taken");
    now += 1;
    expect(state()).toBe("free"); // Availability alone triggers expiry.
    expect(portal.getReservation(token)).toMatchObject({ status: "expired", paymentStatus: "expired", pin: "", validFrom: "", validTo: "" });
    expect(portal.createReservation(INPUT)).toHaveProperty("token");
  });

  it("confirms payment, generates one PIN and uses start−10/end+5 validity", () => {
    const { token } = value(portal.createReservation(INPUT));
    const paid = value(portal.payReservation(token));
    expect(paid).toMatchObject({ status: "confirmed", paymentStatus: "paid", validFrom: "2026-12-16T16:50:00.000Z", validTo: "2026-12-16T18:05:00.000Z" });
    expect(paid.pin).toMatch(/^\d{4}$/);
    now += 900_000;
    expect(portal.payReservation(token)).toEqual(paid);
    expect(portal.rejectPayment(token)).toEqual(paid);
    expect(state()).toBe("taken");
  });

  it("rejects late payment even after another customer has acquired the slot", () => {
    const { token } = value(portal.createReservation(INPUT));
    now += 900_000;
    value(portal.createReservation(INPUT));
    expect(portal.payReservation(token)).toMatchObject({ error: "hold_expired" });
    expect(portal.getReservation(token)?.pin).toBe("");
  });

  it("returns a declined payment to held without extending the deadline", () => {
    const { token } = value(portal.createReservation(INPUT));
    const deadline = portal.getReservation(token)!.holdExpiresAt;
    now += 120_000;
    expect(portal.rejectPayment(token)).toMatchObject({ status: "held", paymentStatus: "failed", pin: "", holdExpiresAt: deadline });
    expect(state()).toBe("taken");
    expect(portal.payReservation(token)).toMatchObject({ status: "confirmed" });
  });

  it("declining after the deadline keeps an expired reservation", () => {
    const { token } = value(portal.createReservation(INPUT));
    now += 900_000;
    expect(portal.rejectPayment(token)).toMatchObject({ error: "hold_expired" });
    expect(portal.getReservation(token)?.status).toBe("expired");
    expect(state()).toBe("free");
  });

  it.each(["", "brak", "a@b", "a b@example.com", "a@b@example.com"])("validates email %j", (email) => {
    expect(portal.createReservation({ ...INPUT, email })).toMatchObject({ error: "invalid_email", details: { email: expect.any(String) } });
    expect(state()).toBe("free");
  });

  it("requires explicit consent and preserves field error names", () => {
    expect(portal.createReservation({ ...INPUT, consent: false })).toMatchObject({ error: "consent_required", details: { consent: expect.any(String) } });
    expect(state()).toBe("free");
  });

  it.each([0, -1, 1.5, 3, NaN, Infinity])("enforces slot count %j", (slots) => {
    expect(portal.createReservation({ ...INPUT, slots })).toMatchObject({ error: "too_many_slots" });
  });

  it("rejects school time through the seam, including a range crossing a school block", () => {
    expect(portal.quote(INPUT.slug, "2026-12-16T09:00:00Z", 1)).toMatchObject({ error: "school_time" });
    expect(portal.quote(INPUT.slug, "2026-12-17T15:00:00Z", 1)).toMatchObject({ error: "school_time" });
    expect(portal.quote("sala-gimnastyczna-sp31", "2026-12-19T08:30:00Z", 1)).toMatchObject({ error: "school_time" });
    expect(portal.quote("sala-gimnastyczna-sp31", "2026-12-17T15:30:00Z", 2)).toMatchObject({ error: "school_time" });
  });

  it("rejects unaligned, maintenance, too soon and pre-existing taken slots", () => {
    expect(portal.quote(INPUT.slug, "2026-12-16T17:30:00Z", 1)).toMatchObject({ error: "not_aligned" });
    expect(portal.quote(INPUT.slug, "2026-12-19T17:00:00Z", 1)).toMatchObject({ error: "maintenance" });
    expect(portal.quote(INPUT.slug, "2026-12-15T16:00:00Z", 1)).toMatchObject({ error: "too_soon" });
    expect(portal.quote(INPUT.slug, "2026-12-16T18:00:00Z", 1)).toMatchObject({ error: "slot_taken" });
    expect(portal.quote(INPUT.slug, "2026-12-16T20:00:00Z", 2)).toMatchObject({ error: "outside_operator_hours" });
  });

  it("uses the real injected clock instead of the frozen mock clock", () => {
    now = Date.parse("2026-12-10T12:00:00Z");
    expect(portal.quote(INPUT.slug, "2026-12-15T16:00:00Z", 1)).toHaveProperty("priceGrosze");
    now = Date.parse(START);
    expect(state()).toBe("too_soon");
  });

  it("closes booking 30 minutes before the start", () => {
    now = Date.parse(START) - 30 * 60_000;
    expect(state()).toBe("free");
    now += 1;
    expect(state()).toBe("too_soon");
    expect(portal.quote(INPUT.slug, START, 1)).toMatchObject({ error: "too_soon" });
  });

  it("issues a PIN as long as the facility operator configured", () => {
    const orlik = value(portal.createReservation(INPUT)).token;
    expect(value(portal.payReservation(orlik)).pin).toMatch(/^\d{4}$/);
    const sala = value(portal.createReservation({ ...INPUT, slug: "sala-ix-lo", start: "2026-12-16T14:00:00.000Z" })).token;
    expect(value(portal.payReservation(sala)).pin).toMatch(/^\d{6}$/);
  });

  it("normalizes equivalent timezone inputs to UTC and prices every adjacent slot", () => {
    expect(portal.quote(INPUT.slug, "2026-12-18T17:00:00+01:00", 2)).toEqual({ slug: INPUT.slug, start: "2026-12-18T16:00:00.000Z", end: "2026-12-18T18:00:00.000Z", slots: 2, priceGrosze: 24000 });
  });

  it("returns null for unknown reads and typed errors for unknown mutations", () => {
    expect(portal.getListing("brak")).toBeNull();
    expect(portal.getAvailability("brak")).toBeNull();
    expect(portal.getReservation("brak")).toBeNull();
    expect(portal.payReservation("brak")).toMatchObject({ error: "not_found" });
    expect(portal.quote("brak", START, 1)).toMatchObject({ error: "not_found" });
  });

  it("does not expose mutable store data to callers", () => {
    const { token } = value(portal.createReservation(INPUT));
    const copy = portal.getReservation(token)!;
    Object.assign(copy, { status: "confirmed", pin: "1234" });
    expect(portal.getReservation(token)).toMatchObject({ status: "held", pin: "" });
  });

  it("searches the live availability and applies price, type, amenities and sort", () => {
    const results = portal.searchListings({ type: "orlik", amenities: ["Oświetlenie"], priceMax: 120, sort: "cheapest" });
    expect(results.total).toBe(2);
    expect(results.listings.every((l) => l.facility.type === "orlik")).toBe(true);
    expect(portal.searchListings({ query: "nieistniejący" })).toEqual({ listings: [], total: 0 });
  });

  it("seeds every state with unique links and blocks S1", () => {
    portal = createPortal({ now: () => now });
    for (const [token, status] of Object.entries({ "k7Q2-4821": "confirmed", "h8L4-1200": "held", "e2X6-0000": "expired", "m3P9-1177": "conflicted", "c5N1-0000": "cancelled" })) {
      expect(portal.getReservation(token)?.status).toBe(status);
    }
    expect(portal.quote(INPUT.slug, "2026-12-15T18:00:00Z", 1)).toMatchObject({ error: "slot_taken" });
    expect(portal.payReservation("m3P9-1177")).toMatchObject({ error: "wrong_status" });
  });
});

describe("half-open overlaps", () => {
  it("handles containment, identity and touching endpoints", () => {
    const a = { start: "2026-12-16T17:00:00Z", end: "2026-12-16T19:00:00Z" };
    expect(overlaps(a, a)).toBe(true);
    expect(overlaps(a, { start: "2026-12-16T17:30:00Z", end: "2026-12-16T18:00:00Z" })).toBe(true);
    expect(overlaps(a, { start: a.end, end: "2026-12-16T20:00:00Z" })).toBe(false);
  });
  it("compares instants across the Warsaw daylight saving transition", () => {
    expect(overlaps({ start: "2026-10-25T02:00:00+02:00", end: "2026-10-25T02:00:00+01:00" }, { start: "2026-10-25T02:00:00+01:00", end: "2026-10-25T03:00:00+01:00" })).toBe(false);
  });
});
