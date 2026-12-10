import { describe, expect, it } from "vitest";
import { readSearchFilters, searchHref, searchSummary } from "./query";

const paramsFor = (href: string) => {
  const search = new URL(href, "https://example.test").searchParams;
  return Object.fromEntries([...new Set(search.keys())].map((key) => {
    const values = search.getAll(key);
    return [key, values.length > 1 ? values : values[0]];
  }));
};

describe("portal search links", () => {
  it("opens only Orlik listings from the Polish shortcut", () => {
    expect(readSearchFilters({ typ: "Orlik" }).type).toBe("Orlik");
  });

  it("opens the selected discipline from a home tile", () => {
    expect(readSearchFilters({ dyscyplina: "pływanie" }).discipline).toBe("pływanie");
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
    expect(filters.dateFrom).toBeUndefined();
    expect(filters.timeFrom).toBeUndefined();
  });

  it("returns no matches for a valid restrictive combination and keeps zero as a price limit", () => {
    const filters = readSearchFilters(paramsFor(searchHref({ type: "Orlik", priceMax: 0, dateFrom: "weekend" })));
    expect(filters.priceMax).toBe(0);
    expect(filters.type).toBe("Orlik");
    expect(filters.dateFrom).toBe("weekend");
    expect(searchSummary(filters)).toContain("do 0");
  });
});
