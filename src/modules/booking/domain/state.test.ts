import { describe, expect, it } from "vitest";
import {
  transitionOccurrence, transitionReservation,
  type OccurrenceState, type OccurrenceEvent, type ReservationState, type ReservationEvent,
} from "./state";

describe("reservation state machine", () => {
  it.each<[ReservationState, ReservationEvent, ReservationState]>([
    ["held", "pay", "confirmed"], ["held", "expire", "expired"],
    ["confirmed", "complete", "completed"], ["confirmed", "cancel", "cancelled"],
  ])("%s + %s → %s", (state, event, expected) => {
    expect(transitionReservation(state, event)).toBe(expected);
  });
  it("U-R3 refuses expired → confirmed", () => {
    expect(transitionReservation("expired", "pay")).toEqual({ error: "wrong_status" });
  });
  it.each<ReservationState>(["expired", "completed", "cancelled"])("keeps terminal state %s terminal", (state) => {
    for (const event of ["pay", "expire", "complete", "cancel"] as const) {
      expect(transitionReservation(state, event)).toEqual({ error: "wrong_status" });
    }
  });
  it("rejects cancelling held or expiring confirmed reservations", () => {
    expect(transitionReservation("held", "cancel")).toEqual({ error: "wrong_status" });
    expect(transitionReservation("confirmed", "expire")).toEqual({ error: "wrong_status" });
  });
});

describe("occurrence state machine", () => {
  it.each<[OccurrenceState, OccurrenceEvent, OccurrenceState]>([
    ["active", "complete", "completed"], ["active", "cancel", "cancelled"],
    ["active", "conflict", "conflicted"], ["conflicted", "rebook", "rebooked"],
    ["conflicted", "refund", "refunded"],
  ])("%s + %s → %s", (state, event, expected) => {
    expect(transitionOccurrence(state, event)).toBe(expected);
  });
  it.each<OccurrenceState>(["completed", "cancelled", "rebooked", "refunded"])(
    "U-R3 never reactivates terminal occurrence %s", (state) => {
      for (const event of ["complete", "cancel", "conflict", "rebook", "refund"] as const) {
        expect(transitionOccurrence(state, event)).toEqual({ error: "wrong_status" });
      }
    },
  );
  it("rejects direct refund/rebook of an active occurrence", () => {
    expect(transitionOccurrence("active", "refund")).toEqual({ error: "wrong_status" });
    expect(transitionOccurrence("active", "rebook")).toEqual({ error: "wrong_status" });
  });
});
