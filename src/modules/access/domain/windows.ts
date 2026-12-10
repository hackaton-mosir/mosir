import { addMinutes, type Instant } from "@/src/core/time";

export type GrantWindow = { start: Instant; end: Instant };

/** Half-open [start - beforeMinutes, end + afterMinutes). Defaults to 10/5 min. */
export function grantWindow(
  period: GrantWindow, beforeMinutes = 10, afterMinutes = 5,
): GrantWindow {
  if (!(period.start < period.end) ||
    !Number.isFinite(beforeMinutes) || beforeMinutes < 0 ||
    !Number.isFinite(afterMinutes) || afterMinutes < 0) throw new RangeError("Invalid grant window");
  return { start: addMinutes(period.start, -beforeMinutes), end: addMinutes(period.end, afterMinutes) };
}
