export const EVENT_LOG_RETENTION_DAYS = 400;
export const RETENTION_SWEEP_INTERVAL_MS = 24 * 60 * 60 * 1000;

/** Elapsed UTC days, anchored to the engine clock; retain rows exactly at cutoff. */
export function eventLogCutoff(now: Date, days = EVENT_LOG_RETENTION_DAYS): Date {
  if (!Number.isSafeInteger(days) || days < 1) throw new RangeError("Retention days must be a positive integer");
  return new Date(+now - days * RETENTION_SWEEP_INTERVAL_MS);
}
