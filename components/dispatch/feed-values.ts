import type { FeedEvent, DispatchOverview } from "@/src/contracts/api";

/** Late commits may arrive out of order. Replace by id, then sort by time. */
export function mergeFeed(
  previous: readonly FeedEvent[],
  incoming: readonly FeedEvent[],
  limit = 200,
): FeedEvent[] {
  const events = new Map(previous.map((event) => [event.id, event]));
  incoming.forEach((event) => events.set(event.id, event));
  return [...events.values()]
    .sort(
      (a, b) => Date.parse(b.at) - Date.parse(a.at) || a.id.localeCompare(b.id),
    )
    .slice(0, limit);
}

export function feedSince(events: readonly FeedEvent[]): string | undefined {
  if (!events.length) return undefined;
  return new Date(
    Math.max(...events.map((event) => Date.parse(event.at))) - 30_000,
  ).toISOString();
}

export function sortedAlerts(
  alerts: DispatchOverview["alerts"],
): DispatchOverview["alerts"] {
  return [...alerts].sort(
    (a, b) =>
      Number(b.severity === "error") - Number(a.severity === "error") ||
      a.openedAt.localeCompare(b.openedAt) ||
      a.id.localeCompare(b.id),
  );
}
