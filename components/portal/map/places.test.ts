import { describe, expect, it } from "vitest";
import { boundsOf, distanceKm, groupPlaces } from "./places";
import type { Listing } from "@/lib/portal/types";

const slot = (start: string) => ({ id: start, start, end: start, state: "free" as const, priceGrosze: 4000, price: 40 });
function listing(slug: string, address: string, lat: number, lng: number, priceFromGrosze: number, slotMinutes = 60, starts = ["2026-12-15T17:00:00Z"]): Listing {
  return {
    slug, facilityId: slug, title: slug, typeLabel: "Orlik", priceFromGrosze, today: "2026-12-15", description: "",
    bookingTypes: ["single"], cancelUntilHours: 24, holdMinutes: 15, accessBeforeMinutes: 10, accessAfterMinutes: 10,
    school: { id: `s-${address}`, name: "SP", district: "Rury" }, nextFree: starts.map(slot),
    facility: { slug, address, coords: { lat, lng }, slotMinutes } as Listing["facility"],
  };
}

describe("groupPlaces", () => {
  it("merges facilities sharing a school address into one place with the cheapest hourly price", () => {
    const places = groupPlaces([
      listing("orlik", "Husarska 7", 51.2349, 22.4976, 8000),
      listing("sala", "Husarska 7", 51.2355, 22.4986, 3000, 30),
      listing("basen", "Wiejska 1", 51.229, 22.53, 9000),
    ]);
    expect(places).toHaveLength(2);
    expect(places[0]).toMatchObject({ slugs: ["orlik", "sala"], hourlyFromGrosze: 6000, lat: 51.2352, lng: 22.4981 });
    expect(places[1].slugs).toEqual(["basen"]);
  });

  it("flags a place as free today only when a facility has a free slot on the Warsaw-local today", () => {
    const [tonight, tomorrow] = groupPlaces([
      listing("a", "A", 51, 22, 100, 60, ["2026-12-15T22:30:00Z"]),
      listing("b", "B", 51, 22, 100, 60, ["2026-12-15T23:30:00Z"]),
    ]);
    expect(tonight.freeToday).toBe(true);
    expect(tomorrow.freeToday).toBe(false);
  });
});

describe("boundsOf", () => {
  it("returns south-west and north-east corners", () => {
    expect(boundsOf([{ lat: 51.2, lng: 22.6 }, { lat: 51.3, lng: 22.5 }])).toEqual([[22.5, 51.2], [22.6, 51.3]]);
  });
  it("returns undefined for no points", () => {
    expect(boundsOf([])).toBeUndefined();
  });
});

describe("distanceKm", () => {
  it("measures great-circle distance across Lublin", () => {
    expect(distanceKm({ lat: 51.2465, lng: 22.5684 }, { lat: 51.2349, lng: 22.4976 })).toBeCloseTo(5.11, 1);
  });
});
