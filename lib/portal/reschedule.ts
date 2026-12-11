import type { DayAvailability, Slot } from "@/lib/portal/types";

export interface CurrentTerm { readonly start: string; readonly end: string; readonly amount: number }
export interface RescheduleOption { readonly start: string; readonly end: string }
export interface RescheduleDay { readonly date: string; readonly options: readonly RescheduleOption[] }

const isOwn = (slot: Slot, term: CurrentTerm) => slot.start >= term.start && slot.end <= term.end;
const isUsable = (slot: Slot, term: CurrentTerm) => slot.state === "free" || slot.state === "taken" && isOwn(slot, term);

/**
 * New starts for a paid term: same number of adjacent slots, same total price (no extra charge or refund),
 * never crossing a gap or day. The term's own slots count as free, so it can shift partly over itself.
 */
export function rescheduleOptions(days: readonly DayAvailability[], term: CurrentTerm): readonly RescheduleDay[] {
  const slotMs = days.flatMap((day) => day.slots).map((slot) => Date.parse(slot.end) - Date.parse(slot.start))[0];
  const count = slotMs ? Math.round((Date.parse(term.end) - Date.parse(term.start)) / slotMs) : 0;
  if (count < 1) return [];
  return days.map((day) => ({ date: day.date, options: day.slots.flatMap((first, index) => {
    const run = day.slots.slice(index, index + count);
    if (run.length < count || first.start === term.start) return [];
    if (run.some((slot, i) => !isUsable(slot, term) || i > 0 && slot.start !== run[i - 1].end)) return [];
    if (run.reduce((sum, slot) => sum + slot.priceGrosze, 0) !== term.amount) return [];
    return [{ start: first.start, end: run[count - 1].end }];
  }) })).filter((day) => day.options.length > 0);
}
