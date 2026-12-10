import type { DayAvailability, Quote } from "@/lib/portal/types";

/** Offer the same duration, using only adjacent free slots and their current prices. */
export function reservationAlternatives(days: readonly DayAvailability[], slug: string, count: number): readonly Quote[] {
  if (!Number.isInteger(count) || count < 1) return [];
  const proposals: Quote[] = [];
  for (const day of days) {
    for (let index = 0; index <= day.slots.length - count; index++) {
      const slots = day.slots.slice(index, index + count);
      if (!slots.every((slot, i) => slot.state === "free" && (i === 0 || slots[i - 1].end === slot.start))) continue;
      proposals.push({ slug, slots: count, start: slots[0].start, end: slots.at(-1)!.end, priceGrosze: slots.reduce((sum, slot) => sum + slot.priceGrosze, 0) });
      if (proposals.length === 3) return proposals;
      index += count - 1;
    }
  }
  return proposals;
}
