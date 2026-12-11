import type { Slot, SlotState } from "@/lib/portal/types";

/** How far a resident is assumed willing to go instead of the facility they picked. */
export const NEARBY_RADIUS_KM = 5;
export const NEARBY_LIMIT = 3;

export interface Interval { readonly start: string; readonly end: string }

/** Another facility of the same kind, with its slots for the day of the interval. */
export interface NearbyCandidate {
  readonly slug: string; readonly title: string; readonly schoolName: string;
  readonly district: string; readonly typeLabel: string;
  /** Distance from the facility the user picked, not from the city centre. */
  readonly distanceKm: number;
  readonly maxSlots: number;
  readonly slots: readonly Slot[];
}

export interface NearbyAlternative {
  readonly slug: string; readonly title: string; readonly schoolName: string;
  readonly district: string; readonly typeLabel: string; readonly distanceKm: number;
  readonly start: string; readonly end: string; readonly slots: number; readonly priceGrosze: number;
}

/** A blocked slot is worth a nearby proposal; too_soon is blocked everywhere at once. */
export function isNearbyWorthy(state: SlotState): boolean {
  return state === "taken" || state === "school" || state === "maintenance" || state === "closed";
}

/**
 * Consecutive free slots covering exactly `[start, end)`, or null.
 * Slot lengths may differ from the original facility as long as the boundaries line up.
 */
export function coverInterval(slots: readonly Slot[], interval: Interval): readonly Slot[] | null {
  const start = Date.parse(interval.start), end = Date.parse(interval.end);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  const first = slots.findIndex((slot) => Date.parse(slot.start) === start);
  if (first < 0) return null;
  const covered: Slot[] = [];
  let cursor = start;
  for (const slot of slots.slice(first)) {
    if (cursor >= end) break;
    if (Date.parse(slot.start) !== cursor || slot.state !== "free") return null;
    covered.push(slot);
    cursor = Date.parse(slot.end);
  }
  return cursor === end ? covered : null;
}

/** Nearest facilities free for the whole interval; school time is never offered because it is never free. */
export function findNearbyAlternatives(
  candidates: readonly NearbyCandidate[],
  interval: Interval,
  options: { readonly radiusKm?: number; readonly limit?: number } = {},
): readonly NearbyAlternative[] {
  const radiusKm = options.radiusKm ?? NEARBY_RADIUS_KM;
  const limit = options.limit ?? NEARBY_LIMIT;
  return [...candidates]
    .filter((candidate) => candidate.distanceKm <= radiusKm)
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .flatMap((candidate): NearbyAlternative[] => {
      const covered = coverInterval(candidate.slots, interval);
      if (!covered || covered.length > candidate.maxSlots) return [];
      const { slug, title, schoolName, district, typeLabel, distanceKm } = candidate;
      return [{ slug, title, schoolName, district, typeLabel, distanceKm, start: covered[0].start, end: covered[covered.length - 1].end, slots: covered.length,
        priceGrosze: covered.reduce((total, slot) => total + slot.priceGrosze, 0) }];
    })
    .slice(0, limit);
}
