export interface Coords { readonly lat: number; readonly lng: number }
interface Location {
  readonly district: string; readonly distanceKm: number;
  readonly mapPin: { readonly x: number; readonly y: number };
  /** WGS84 entrance position used by the live map. */
  readonly coords: Coords;
}

/** Pilot facility positions; `mapPin` keeps the illustrative home map, `coords` drives /mapa. */
const LOCATIONS: Record<string, Location> = {
  "orlik-husarska": { district: "Czechów", distanceKm: 0.8, mapPin: { x: 58, y: 42 }, coords: { lat: 51.23489, lng: 22.49762 } },
  "orlik-krasnicka": { district: "Rury", distanceKm: 1.2, mapPin: { x: 30, y: 60 }, coords: { lat: 51.24553, lng: 22.51397 } },
  "sala-husarska": { district: "Czechów", distanceKm: 0.8, mapPin: { x: 62, y: 46 }, coords: { lat: 51.23541, lng: 22.49851 } },
  "sala-rury": { district: "Rury", distanceKm: 2.4, mapPin: { x: 24, y: 72 }, coords: { lat: 51.22912, lng: 22.53031 } },
  "basen-rury": { district: "Rury", distanceKm: 2.5, mapPin: { x: 20, y: 76 }, coords: { lat: 51.22871, lng: 22.52958 } },
};
const LUBLIN_CENTER: Coords = { lat: 51.2465, lng: 22.5684 };

/** Approximate centres of Lublin districts; a facility belongs to the nearest one. */
export const LUBLIN_DISTRICTS: readonly { readonly name: string; readonly center: Coords }[] = [
  { name: "Śródmieście", center: { lat: 51.2480, lng: 22.5590 } },
  { name: "Stare Miasto", center: { lat: 51.2490, lng: 22.5700 } },
  { name: "Czechów", center: { lat: 51.2660, lng: 22.5470 } },
  { name: "Czuby", center: { lat: 51.2210, lng: 22.5200 } },
  { name: "Rury", center: { lat: 51.2340, lng: 22.5300 } },
  { name: "Węglin", center: { lat: 51.2330, lng: 22.4960 } },
  { name: "Konstantynów", center: { lat: 51.2510, lng: 22.5130 } },
  { name: "Sławin", center: { lat: 51.2700, lng: 22.5180 } },
  { name: "Sławinek", center: { lat: 51.2580, lng: 22.5070 } },
  { name: "Kalinowszczyzna", center: { lat: 51.2560, lng: 22.5850 } },
  { name: "Tatary", center: { lat: 51.2560, lng: 22.6050 } },
  { name: "Bronowice", center: { lat: 51.2400, lng: 22.6000 } },
  { name: "Dziesiąta", center: { lat: 51.2260, lng: 22.5720 } },
  { name: "Wrotków", center: { lat: 51.2170, lng: 22.5500 } },
  { name: "Felin", center: { lat: 51.2270, lng: 22.6240 } },
  { name: "Ponikwoda", center: { lat: 51.2720, lng: 22.5900 } },
  { name: "Czechów Północny", center: { lat: 51.2780, lng: 22.5450 } },
  { name: "Wieniawa", center: { lat: 51.2460, lng: 22.5420 } },
];

const EARTH_RADIUS_KM = 6371;
const toRad = (deg: number) => (deg * Math.PI) / 180;

export function distanceKm(a: Coords, b: Coords): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

export function nearestDistrict(coords: Coords): string {
  return LUBLIN_DISTRICTS.reduce((best, d) => (distanceKm(coords, d.center) < distanceKm(coords, best.center) ? d : best)).name;
}

/** Bounding box of the illustrative home map (percent coordinates). */
const MAP_BOX = { north: 51.29, south: 51.2, west: 22.46, east: 22.66 } as const;
const clampPct = (value: number) => Math.min(95, Math.max(5, Math.round(value)));

function fromCoords(coords: Coords): Location {
  return {
    district: nearestDistrict(coords),
    distanceKm: Math.round(distanceKm(LUBLIN_CENTER, coords) * 10) / 10,
    mapPin: {
      x: clampPct(((coords.lng - MAP_BOX.west) / (MAP_BOX.east - MAP_BOX.west)) * 100),
      y: clampPct(((MAP_BOX.north - coords.lat) / (MAP_BOX.north - MAP_BOX.south)) * 100),
    },
    coords,
  };
}

/** Pilot table first (curated demo values), then the facility's own CMS coordinates. */
export function locationFor(slug: string, coords?: Coords | null): Location {
  const pilot = LOCATIONS[slug];
  if (pilot) return pilot;
  if (coords) return fromCoords(coords);
  return { district: "Lublin", distanceKm: 0, mapPin: { x: 50, y: 50 }, coords: LUBLIN_CENTER };
}
