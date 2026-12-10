import { describe, expect, it } from "vitest";
import { selectionTotal, toggleSlot } from "./selection";
import type { Slot, SlotState } from "./types";

const slot = (id: string, state: SlotState = "free", price = 100): Slot => ({
  id,
  start: "2026-12-15T17:00:00Z",
  end: "2026-12-15T18:00:00Z",
  state,
  price,
});

const SLOTS: readonly Slot[] = [
  slot("a"),
  slot("b"),
  slot("c"),
  slot("d", "taken"),
  slot("e"),
];

describe("toggleSlot", () => {
  it("selects a single free slot", () => {
    expect(toggleSlot([], "a", SLOTS, 2)).toEqual(["a"]);
  });

  it("ignores slots that are not free", () => {
    expect(toggleSlot(["a"], "d", SLOTS, 2)).toEqual(["a"]);
  });

  it("extends selection with an adjacent slot up to the limit", () => {
    expect(toggleSlot(["a"], "b", SLOTS, 2)).toEqual(["a", "b"]);
  });

  it("starts a new selection when the limit is reached", () => {
    expect(toggleSlot(["a", "b"], "c", SLOTS, 2)).toEqual(["c"]);
  });

  it("starts a new selection for a non-adjacent slot", () => {
    expect(toggleSlot(["a"], "c", SLOTS, 3)).toEqual(["c"]);
  });

  it("removes an edge slot when clicked again", () => {
    expect(toggleSlot(["a", "b"], "a", SLOTS, 2)).toEqual(["b"]);
  });

  it("resets to the clicked slot when it is in the middle", () => {
    expect(toggleSlot(["a", "b", "c"], "b", SLOTS, 3)).toEqual(["b"]);
  });

  it("does not mutate the input", () => {
    const input = Object.freeze(["a"]);
    toggleSlot(input, "b", SLOTS, 2);
    expect(input).toEqual(["a"]);
  });
});

describe("selectionTotal", () => {
  it("sums prices of selected slots", () => {
    expect(selectionTotal(["a", "b"], SLOTS)).toBe(200);
  });
});
