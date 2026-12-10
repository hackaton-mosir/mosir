/** Presentation positions for the pilot's illustrative map, retained from the Ride design. */
const LOCATIONS: Record<string, { district: string; distanceKm: number; mapPin: { x: number; y: number } }> = {
  "orlik-husarska": { district: "Czechów", distanceKm: 0.8, mapPin: { x: 58, y: 42 } },
  "orlik-krasnicka": { district: "Rury", distanceKm: 1.2, mapPin: { x: 30, y: 60 } },
  "sala-husarska": { district: "Czechów", distanceKm: 0.8, mapPin: { x: 62, y: 46 } },
  "sala-rury": { district: "Rury", distanceKm: 2.4, mapPin: { x: 24, y: 72 } },
  "basen-rury": { district: "Rury", distanceKm: 2.5, mapPin: { x: 20, y: 76 } },
};
export function locationFor(slug: string) {
  return LOCATIONS[slug] ?? { district: "Lublin", distanceKm: 0, mapPin: { x: 50, y: 50 } };
}
