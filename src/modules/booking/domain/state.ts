export type ReservationState = "held" | "confirmed" | "completed" | "expired" | "cancelled";
export type ReservationEvent = "pay" | "expire" | "complete" | "cancel";
export type OccurrenceState = "active" | "completed" | "cancelled" | "conflicted" | "rebooked" | "refunded";
export type OccurrenceEvent = "complete" | "cancel" | "conflict" | "rebook" | "refund";
export type WrongStatus = { error: "wrong_status" };

const reservations: Record<ReservationState, Partial<Record<ReservationEvent, ReservationState>>> = {
  held: { pay: "confirmed", expire: "expired" },
  confirmed: { complete: "completed", cancel: "cancelled" },
  completed: {}, expired: {}, cancelled: {},
};
const occurrences: Record<OccurrenceState, Partial<Record<OccurrenceEvent, OccurrenceState>>> = {
  active: { complete: "completed", cancel: "cancelled", conflict: "conflicted", rebook: "rebooked" },
  conflicted: { rebook: "rebooked", refund: "refunded" },
  completed: {}, cancelled: {}, rebooked: {}, refunded: {},
};

/** Complete/cancel events are emitted only after the app checks all occurrences. */
export function transitionReservation(state: ReservationState, event: ReservationEvent): ReservationState | WrongStatus {
  return reservations[state]?.[event] ?? { error: "wrong_status" };
}

export function transitionOccurrence(state: OccurrenceState, event: OccurrenceEvent): OccurrenceState | WrongStatus {
  return occurrences[state]?.[event] ?? { error: "wrong_status" };
}
