import type { Slot } from "./types";

/**
 * Zaznaczanie sąsiednich wolnych slotów, maksymalnie `maxSlots`.
 * Zwraca nową listę identyfikatorów (bez mutacji wejścia).
 */
export function toggleSlot(
  selected: readonly string[],
  slotId: string,
  slots: readonly Slot[],
  maxSlots: number,
): readonly string[] {
  const index = slots.findIndex((s) => s.id === slotId);
  if (index === -1 || slots[index].state !== "free") return selected;

  const indices = selected
    .map((id) => slots.findIndex((s) => s.id === id))
    .filter((i) => i !== -1)
    .sort((a, b) => a - b);

  if (indices.length === 0) return [slotId];

  const first = indices[0];
  const last = indices[indices.length - 1];

  if (indices.includes(index)) {
    if (index === first) return idsFor(slots, first + 1, last);
    if (index === last) return idsFor(slots, first, last - 1);
    return [slotId];
  }

  const isAdjacent = (index === first - 1 && slots[index].end === slots[first].start) || (index === last + 1 && slots[last].end === slots[index].start);
  if (isAdjacent && indices.length < maxSlots) {
    return idsFor(slots, Math.min(first, index), Math.max(last, index));
  }
  return [slotId];
}

function idsFor(slots: readonly Slot[], from: number, to: number): readonly string[] {
  if (to < from) return [];
  return slots.slice(from, to + 1).map((s) => s.id);
}

export function selectionTotal(selected: readonly string[], slots: readonly Slot[]): number {
  return slots.filter((s) => selected.includes(s.id)).reduce((sum, s) => sum + s.price, 0);
}
