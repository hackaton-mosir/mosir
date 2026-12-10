import type { OccurrenceState, ReservationState } from "./state";

export const PERSONAL_DATA_RETENTION_DAYS = 30;
const RETENTION_MS = PERSONAL_DATA_RETENTION_DAYS * 24 * 60 * 60_000;

/** Only terminal reservations qualify; cancelled/replaced future dates never extend retention. */
export function anonymisationDueAt(
  status: ReservationState,
  occurrences: readonly { status: OccurrenceState; endsAt: Date }[],
  terminalAt: Date,
): Date | null {
  if (!["completed", "cancelled", "expired"].includes(status)) return null;
  const completed = occurrences.filter((item) => item.status === "completed");
  const anchor = completed.length ? Math.max(...completed.map((item) => +item.endsAt)) : +terminalAt;
  return new Date(anchor + RETENTION_MS);
}
