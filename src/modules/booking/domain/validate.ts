import { z } from "zod";
import {
  addLocalDays, addMinutes, instantToLocal, localToInstant,
  type Instant, type LocalTime,
} from "@/src/core/time";
import type { ErrorCode } from "@/src/contracts/errors";

export type HoldValidationInput = {
  type: "single" | "recurring";
  allowedTypes: readonly ("single" | "recurring")[];
  periods: readonly { start: Instant; end: Instant }[];
  slots: number; slotMinutes: number; maxSlots: number;
  now: Instant; zone: string; leadMinutes: number;
  /** Inclusive last local date: local today + horizonDays. Supply the series horizon for recurring. */
  horizonDays: number;
  operatorHours: { days: number[]; from: LocalTime; to: LocalTime }[];
  email: string; termsAccepted: boolean;
  minOccurrences?: number;
  price?: (start: Instant, end: Instant) => number | null;
};
export type HoldValidationResult = { ok: true } | { ok: false; error: ErrorCode };
const fail = (error: ErrorCode): HoldValidationResult => ({ ok: false, error });

export function validateHold(input: HoldValidationInput): HoldValidationResult {
  if (!input.allowedTypes.includes(input.type)) return fail("type_not_allowed");
  if (!z.email().safeParse(input.email).success) return fail("invalid_email");
  if (!input.termsAccepted) return fail("terms_required");
  if (!Number.isInteger(input.slots) || input.slots <= 0 ||
    !Number.isInteger(input.slotMinutes) || input.slotMinutes <= 0) return fail("not_aligned");
  if (input.slots > input.maxSlots) return fail("too_many_slots");
  if (input.type === "single" && input.periods.length !== 1) return fail("validation_failed");
  if (input.type === "recurring" && input.periods.length < (input.minOccurrences ?? 2)) {
    return fail("too_few_occurrences");
  }
  const horizon = addLocalDays(instantToLocal(input.now, input.zone).date, input.horizonDays);
  const earliest = addMinutes(input.now, input.leadMinutes);
  const durationMs = input.slots * input.slotMinutes * 60_000;
  const seen = new Set<number>();
  for (const period of input.periods) {
    if (!Number.isFinite(period.start.getTime()) || !Number.isFinite(period.end.getTime()) ||
      period.end.getTime() - period.start.getTime() !== durationMs) return fail("not_aligned");
    if (seen.has(period.start.getTime())) return fail("validation_failed");
    seen.add(period.start.getTime());
    if (period.start < earliest) return fail("too_soon");
    const local = instantToLocal(period.start, input.zone);
    if (local.date > horizon) return fail("too_far");
    const windows = input.operatorHours.filter((row) => row.days.includes(local.weekday))
      .map((row) => ({
        start: localToInstant(local.date, row.from, input.zone),
        end: localToInstant(local.date, row.to, input.zone),
      })).filter((window) => period.start >= window.start && period.end <= window.end);
    if (windows.length === 0) return fail("outside_operator_hours");
    if (!windows.some((window) =>
      (period.start.getTime() - window.start.getTime()) % (input.slotMinutes * 60_000) === 0,
    )) return fail("not_aligned");
    if (input.price && input.price(period.start, period.end) === null) return fail("no_price");
  }
  return { ok: true };
}
