import { describe, expect, it } from "vitest";
import { createPortal } from "../../../lib/portal/core";
import { readSearchFilters, searchHref, searchSummary } from "./query";

const portal = () => createPortal({ now: () => Date.parse("2026-12-10T12:00:00Z"), store: new Map() });
const paramsFor = (href: string) => {
  const search = new URL(href, "https://example.test").searchParams;
  return Object.fromEntries([...new Set(search.keys())].map((key) => {
    const values = search.getAll(key);
    return [key, values.length > 1 ? values : values[0]];
  }));
};

describe("portal search links", () => {
  it("opens only Orlik listings from the Polish shortcut", () => {
    const { listings, total } = portal().searchListings(readSearchFilters({ typ: "Orlik" }));
    expect(total).toBeGreaterThan(0);
    expect(listings.every((listing) => listing.facility.type === "orlik")).toBe(true);
  });

  it("opens the selected discipline from a home tile", () => {
    const { listings, total } = portal().searchListings(readSearchFilters({ dyscyplina: "pływanie" }));
    expect(total).toBe(1);
    expect(listings[0].facility.type).toBe("basen");
  });

  it("preserves every filter when changing sort and sharing the URL", () => {
    const initial = readSearchFilters({
      q: "Husarska", typ: "Sala", data: "2026-12-16", godzina: "18:00",
      cena: "120", km: "3", dyscyplina: "koszykówka", udogodnienie: ["Szatnia", "Prysznice"],
    });
    const next = readSearchFilters(paramsFor(searchHref({ ...initial, sort: "cheapest" })));
    expect(next).toEqual({ ...initial, sort: "cheapest" });
  });

  it("tolerates malformed or repeated scalar inputs without breaking the result summary", () => {
    const filters = readSearchFilters({ date_from: "2026-02-31", time_from: "25:90", distance_km: "NaN", price_max: "-10", sort: "unknown", q: ["a", "b"] });
    expect(searchSummary(filters)).toBe("Dowolny dzień");
    expect(portal().searchListings(filters).total).toBeGreaterThan(0);
  });

  it("returns no matches for a valid restrictive combination and keeps zero as a price limit", () => {
    const filters = readSearchFilters(paramsFor(searchHref({ type: "Orlik", priceMax: 0, dateFrom: "weekend" })));
    expect(filters.priceMax).toBe(0);
    expect(portal().searchListings(filters).total).toBe(0);
    expect(searchSummary(filters)).toContain("do 0");
  });
});
