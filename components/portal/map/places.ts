import { warsawParts } from "@/lib/format";
import type { Coords } from "@/lib/portal/location";
import type { Listing } from "@/lib/portal/types";

/** One map marker: facilities that share a school entrance. */
export interface Place extends Coords {
  readonly key: string;
  readonly slugs: readonly string[];
  readonly hourlyFromGrosze: number;
  readonly freeToday: boolean;
  readonly label: string;
}
export type Bounds = [[number, number], [number, number]];

const COORD_PRECISION = 1e4;
const EARTH_RADIUS_KM = 6371;
const round = (n: number) => Math.round(n * COORD_PRECISION) / COORD_PRECISION;
const pad = (n: number) => String(n).padStart(2, "0");
const localDate = (iso: string) => { const p = warsawParts(iso); return `${p.year}-${pad(p.month)}-${pad(p.day)}`; };
const hourly = (l: Listing) => Math.round(l.priceFromGrosze * 60 / l.facility.slotMinutes);

export function groupPlaces(listings: readonly Listing[]): Place[] {
  const groups = new Map<string, Listing[]>();
  for (const listing of listings) {
    const key = `${listing.school.id}|${listing.facility.address}`;
    groups.set(key, [...(groups.get(key) ?? []), listing]);
  }
  return [...groups].map(([key, items]) => ({
    key,
    slugs: items.map((l) => l.slug),
    lat: round(items.reduce((sum, l) => sum + l.facility.coords.lat, 0) / items.length),
    lng: round(items.reduce((sum, l) => sum + l.facility.coords.lng, 0) / items.length),
    hourlyFromGrosze: Math.min(...items.map(hourly)),
    freeToday: items.some((l) => l.nextFree.some((s) => localDate(s.start) === l.today)),
    label: items.length > 1 ? `${items[0].school.name}: ${items.map((l) => l.title).join(", ")}` : items[0].title,
  }));
}

export function boundsOf(points: readonly Coords[]): Bounds | undefined {
  if (!points.length) return undefined;
  const lats = points.map((p) => p.lat), lngs = points.map((p) => p.lng);
  return [[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]];
}

export function distanceKm(a: Coords, b: Coords): number {
  const rad = (d: number) => d * Math.PI / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}
