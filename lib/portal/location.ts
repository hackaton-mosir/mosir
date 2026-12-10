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

export function locationFor(slug: string): Location {
  return LOCATIONS[slug] ?? { district: "Lublin", distanceKm: 0, mapPin: { x: 50, y: 50 }, coords: LUBLIN_CENTER };
}
