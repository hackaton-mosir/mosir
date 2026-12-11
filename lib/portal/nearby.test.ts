import { describe, expect, it } from "vitest";
import type { Slot } from "./types";
import { coverInterval, findNearbyAlternatives, isNearbyWorthy, NEARBY_LIMIT, type NearbyCandidate } from "./nearby";

const iso = (hour: number, minute = 0) => new Date(Date.UTC(2026, 11, 15, hour, minute)).toISOString();
function slot(hour: number, state: Slot["state"] = "free", priceGrosze = 6000, minutes = 60): Slot {
  const start = iso(hour), end = new Date(Date.parse(start) + minutes * 60_000).toISOString();
  return { id: start, start, end, state, priceGrosze, price: priceGrosze / 100 };
}
function halfHours(fromHour: number, count: number): Slot[] {
  return Array.from({ length: count }, (_, i) => {
    const start = iso(fromHour, i * 30), end = iso(fromHour, i * 30 + 30);
    return { id: start, start, end, state: "free" as const, priceGrosze: 3000, price: 30 };
  });
}
function candidate(slug: string, distanceKm: number, slots: readonly Slot[], maxSlots = 3): NearbyCandidate {
  return { slug, title: slug, schoolName: `Szkoła ${slug}`, district: "Rury", typeLabel: "Orlik", distanceKm, maxSlots, slots };
}
const wanted = { start: iso(17), end: iso(19) };

describe("coverInterval", () => {
  it("returns consecutive free slots that exactly cover the interval", () => {
    expect(coverInterval([slot(16), slot(17), slot(18), slot(19)], wanted)?.map((s) => s.start)).toEqual([iso(17), iso(18)]);
  });
  it("accepts a different slot length when slots line up with the interval", () => {
    expect(coverInterval(halfHours(17, 4), wanted)).toHaveLength(4);
  });
  it.each(["taken", "school", "maintenance", "closed", "too_soon"] as const)("rejects an interval containing a %s slot", (state) => {
    expect(coverInterval([slot(17), slot(18, state)], wanted)).toBeNull();
  });
  it("rejects a gap inside the interval", () => {
    expect(coverInterval([slot(17), slot(19)], wanted)).toBeNull();
  });
  it("rejects slots that do not start exactly at the requested start", () => {
    const offset = [16, 17, 18].map((hour) => ({ ...slot(hour), start: iso(hour, 30), end: iso(hour + 1, 30) }));
    expect(coverInterval(offset, wanted)).toBeNull();
    expect(coverInterval([slot(17, "free", 6000, 90), slot(18, "free", 6000, 30)], wanted)).toBeNull();
  });
  it("rejects an interval that runs past the last slot", () => {
    expect(coverInterval([slot(17)], wanted)).toBeNull();
  });
  it("rejects an empty or inverted interval", () => {
    expect(coverInterval([slot(17)], { start: iso(17), end: iso(17) })).toBeNull();
    expect(coverInterval([slot(17)], { start: "nonsense", end: iso(18) })).toBeNull();
  });
});

describe("findNearbyAlternatives", () => {
  it("proposes only facilities free for the whole interval, nearest first, with their own price", () => {
    const result = findNearbyAlternatives([
      candidate("daleki", 3.1, [slot(17, "free", 8000), slot(18, "free", 8000)]),
      candidate("zajety", 0.4, [slot(17), slot(18, "taken")]),
      candidate("bliski", 1.2, [slot(17), slot(18, "free", 7000)]),
    ], wanted);
    expect(result.map((a) => a.slug)).toEqual(["bliski", "daleki"]);
    expect(result[0]).toMatchObject({ start: iso(17), end: iso(19), slots: 2, priceGrosze: 13000, distanceKm: 1.2 });
    expect(result[1].priceGrosze).toBe(16000);
  });
  it("skips facilities whose booking limit is shorter than the interval", () => {
    expect(findNearbyAlternatives([candidate("krotki", 1, halfHours(17, 4), 2)], wanted)).toEqual([]);
  });
  it("skips facilities outside the radius", () => {
    expect(findNearbyAlternatives([candidate("poza", 9, [slot(17), slot(18)])], wanted, { radiusKm: 5 })).toEqual([]);
  });
  it(`returns at most ${NEARBY_LIMIT} proposals by default`, () => {
    const many = [1, 2, 3, 4, 5].map((km) => candidate(`o${km}`, km, [slot(17), slot(18)]));
    expect(findNearbyAlternatives(many, wanted)).toHaveLength(NEARBY_LIMIT);
  });
  it("does not mutate the candidates", () => {
    const input = [candidate("b", 2, [slot(17), slot(18)]), candidate("a", 1, [slot(17), slot(18)])];
    const before = structuredClone(input);
    findNearbyAlternatives(input, wanted);
    expect(input).toEqual(before);
  });
});

describe("isNearbyWorthy", () => {
  it.each(["taken", "school", "maintenance", "closed"] as const)("offers nearby facilities for a %s slot", (state) => {
    expect(isNearbyWorthy(state)).toBe(true);
  });
  it.each(["free", "too_soon", "past"] as const)("does not for a %s slot", (state) => {
    expect(isNearbyWorthy(state)).toBe(false);
  });
});
