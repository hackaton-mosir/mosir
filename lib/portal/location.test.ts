import { describe, expect, test } from "vitest";
import { distanceKm, locationFor, nearestDistrict } from "./location";

describe("locationFor", () => {
  test("keeps curated pilot positions even when the database has coordinates", () => {
    const location = locationFor("orlik-husarska", { lat: 51.3, lng: 22.6 });
    expect(location.district).toBe("Czechów");
    expect(location.coords).toEqual({ lat: 51.23489, lng: 22.49762 });
  });

  test("uses database coordinates for catalogue facilities", () => {
    const coords = { lat: 51.2215, lng: 22.5205 };
    const location = locationFor("orlik-sp-38", coords);
    expect(location.coords).toEqual(coords);
    expect(location.district).toBe("Czuby");
    expect(location.distanceKm).toBeGreaterThan(0);
    expect(location.mapPin.x).toBeGreaterThanOrEqual(5);
    expect(location.mapPin.y).toBeLessThanOrEqual(95);
  });

  test("falls back to the city centre without coordinates", () => {
    expect(locationFor("unknown", null)).toMatchObject({ district: "Lublin", distanceKm: 0 });
  });
});

describe("geo helpers", () => {
  test("distance between Lublin landmarks is about right", () => {
    // Plac Litewski -> Czuby roughly 4 km apart.
    expect(distanceKm({ lat: 51.2484, lng: 22.5592 }, { lat: 51.221, lng: 22.52 })).toBeCloseTo(4, 0);
  });

  test("nearest district picks the closest centre", () => {
    expect(nearestDistrict({ lat: 51.2665, lng: 22.5475 })).toBe("Czechów");
  });
});
