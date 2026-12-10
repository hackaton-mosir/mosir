import { addMinutes, type Instant } from "@/src/core/time";

export type LightInput = {
  /** Caller supplies confirmed, active occurrences only. */
  occurrences: readonly { start: Instant; end: Instant }[];
  now: Instant;
  beforeMinutes?: number;
  afterMinutes?: number;
};
export type LightState = { on: boolean; boundaries: Instant[] };

/** Recompute current desired state at every future boundary; no imperative off commands. */
export function evaluateLights(input: LightInput): LightState {
  const before = input.beforeMinutes ?? 10;
  const after = input.afterMinutes ?? 5;
  if (!Number.isFinite(before) || before < 0 || !Number.isFinite(after) || after < 0 ||
    !Number.isFinite(input.now.getTime())) throw new RangeError("Invalid light evaluation parameters");
  const windows = input.occurrences.map((period) => {
    if (!(period.start < period.end)) throw new RangeError("Occurrence must have positive duration");
    return { start: addMinutes(period.start, -before), end: addMinutes(period.end, after) };
  });
  const on = windows.some((window) => window.start <= input.now && input.now < window.end);
  const timestamps = windows.flatMap((window) => [window.start.getTime(), window.end.getTime()]);
  const boundaries = [...new Set(timestamps)].filter((time) => time > input.now.getTime())
    .sort((a, b) => a - b).map((time) => new Date(time));
  return { on, boundaries };
}
