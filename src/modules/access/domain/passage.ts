import { DomainError } from "@/src/core/errors";

export function passageActive(until: Date | null | undefined, now: Date): boolean {
  return !!until && now < until;
}
export function validatePassage(until: Date | null, now: Date, reason: string): void {
  if (!reason.trim() || reason.trim().length > 1000 || (until !== null &&
    (!Number.isFinite(+until) || until <= now || +until - +now > 12 * 60 * 60_000))) {
    throw new DomainError("validation_failed");
  }
}
