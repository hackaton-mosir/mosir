import { formatDay, formatDistance, formatPrice } from "../../../lib/format";
import type { Discipline, SearchFilters } from "@/lib/portal/types";

export const DISCIPLINES: readonly Discipline[] = ["piłka nożna", "koszykówka", "siatkówka", "badminton", "pływanie", "tenis stołowy"];
export const AMENITIES = ["Szatnia", "Prysznice", "Oświetlenie", "Parking"] as const;
export type SearchParams = Record<string, string | string[] | undefined>;

function validDate(value: string | undefined) {
  if (value === "weekend") return value;
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : undefined;
}

/** Accept API names and the Polish links used by the portal shortcuts. */
export function readSearchFilters(params: SearchParams): SearchFilters {
  const single = (...keys: string[]) => {
    for (const key of keys) if (typeof params[key] === "string") return params[key] as string;
    return undefined;
  };
  const number = (...keys: string[]) => {
    const raw = single(...keys);
    const value = Number(raw);
    return raw?.trim() && Number.isFinite(value) && value >= 0 ? value : undefined;
  };
  const values = (key: string) => typeof params[key] === "string" ? [params[key]] : params[key] ?? [];
  const sort = single("sort");
  const time = single("time_from", "godzina");
  const type = single("type", "typ");
  return {
    query: single("q")?.trim().slice(0, 200) || undefined,
    dateFrom: validDate(single("date_from", "data")),
    timeFrom: time && /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : undefined,
    type: type ? ({ orlik: "Orlik", sala: "Sala", basen: "Basen" }[type.toLocaleLowerCase("pl")] ?? type) : undefined,
    discipline: single("discipline", "dyscyplina", "sport") || undefined,
    priceMax: number("price_max", "cena"),
    distanceKm: number("distance_km", "km"),
    amenities: [...new Set([...values("amenity"), ...values("udogodnienie")])].filter(Boolean),
    sort: sort === "cheapest" || sort === "earliest" ? sort : "nearest_free",
  };
}

/** `base` lets the map tab reuse the same shareable filter URL. */
export function searchHref(filters: SearchFilters, base: "/szukaj" | "/mapa" = "/szukaj"): string {
  const params = new URLSearchParams();
  const fields = {
    q: filters.query, date_from: filters.dateFrom, time_from: filters.timeFrom,
    typ: filters.type, dyscyplina: filters.discipline, price_max: filters.priceMax,
    distance_km: filters.distanceKm, sort: filters.sort,
  };
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  for (const amenity of filters.amenities ?? []) params.append("amenity", amenity);
  return params.size ? `${base}?${params}` : base;
}

export function searchSummary(filters: SearchFilters): string {
  return [
    filters.dateFrom === "weekend" ? "Weekend" : filters.dateFrom ? `Od ${formatDay(`${filters.dateFrom}T12:00:00Z`)}` : "Dowolny dzień",
    filters.timeFrom && `od ${filters.timeFrom}`,
    filters.query && `„${filters.query}”`, filters.type, filters.discipline,
    filters.priceMax !== undefined && `do ${formatPrice(filters.priceMax)}/h`,
    filters.distanceKm !== undefined && `do ${formatDistance(filters.distanceKm)}`,
    ...(filters.amenities ?? []),
  ].filter(Boolean).join(" · ");
}

export function searchDates(start: string): string[] {
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(`${start}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + index);
    return date.toISOString().slice(0, 10);
  });
}
