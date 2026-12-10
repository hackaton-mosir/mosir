import type { DayAvailability, Quote } from "@/lib/portal/types";

/** Proposals keep the requested duration and never cross a gap or a day boundary. */
export function findAlternativeQuotes(slug: string, days: readonly DayAvailability[], count: number, options: { readonly excludedStart?: string; readonly disjoint?: boolean } = {}): readonly Quote[] {
  if (!Number.isInteger(count) || count < 1) return [];
  const alternatives: Quote[] = [];
  for (const day of days) {
    for (let index = 0; index <= day.slots.length - count; index++) {
      const selected = day.slots.slice(index, index + count);
      if (selected[0].start === options.excludedStart || selected.some((slot, i) => slot.state !== "free" || (i > 0 && slot.start !== selected[i - 1].end))) continue;
      alternatives.push({ slug, start: selected[0].start, end: selected[count - 1].end, slots: count, priceGrosze: selected.reduce((total, slot) => total + slot.priceGrosze, 0) });
      if (alternatives.length === 3) return alternatives;
      if (options.disjoint) index += count - 1;
    }
  }
  return alternatives;
}
