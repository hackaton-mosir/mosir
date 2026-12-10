import { describe, expect, it } from "vitest";
import type { FeedEvent, DispatchOverview } from "@/src/contracts/api";
import { feedSince, mergeFeed, sortedAlerts } from "./feed-values";

const event = (id: string, at: string, text = id): FeedEvent => ({
  id,
  at: `2026-12-15T${at}:00.000Z`,
  type: "lock.opened",
  severity: "info",
  text,
});

describe("dispatch polling overlap", () => {
  it("dedupes ids, accepts late events with lower ids, and orders chronologically", () => {
    const previous = [event("100", "17:03"), event("99", "17:01")];
    const incoming = [
      event("98", "17:02"),
      event("100", "17:03", "updated"),
      event("101", "17:04"),
    ];
    const result = mergeFeed(previous, incoming);
    expect(result.map((item) => item.id)).toEqual(["101", "100", "98", "99"]);
    expect(result[1].text).toBe("updated");
    expect(previous[0].text).toBe("100");
    expect(mergeFeed(result, incoming)).toEqual(result);
  });

  it("takes a 30 second overlap from the newest at, even for an unsorted response", () => {
    expect(feedSince([])).toBeUndefined();
    const events = [
      event("a", "17:01"),
      event("b", "17:04"),
      event("c", "17:02"),
    ];
    expect(feedSince(events)).toBe("2026-12-15T17:03:30.000Z");
    expect(feedSince(mergeFeed(events, []))).toBe(feedSince(events));
  });

  it("bounds memory while retaining the latest events and breaks time ties stably", () => {
    const result = mergeFeed(
      [],
      [event("z", "17:03"), event("b", "17:04"), event("a", "17:04")],
      2,
    );
    expect(result.map((item) => item.id)).toEqual(["a", "b"]);
  });

  it("sorts alerts by severity then oldest first without mutating input", () => {
    const alert = (
      id: string,
      severity: "warning" | "error",
      openedAt: string,
    ): DispatchOverview["alerts"][number] => ({
      id,
      severity,
      openedAt,
      type: "LOW_BATTERY",
      facilitySlug: "orlik-husarska",
      deviceName: "Brama",
      status: "open",
    });
    const input = [
      alert("warning", "warning", "2026-12-15T10:00:00Z"),
      alert("new", "error", "2026-12-15T12:00:00Z"),
      alert("old", "error", "2026-12-15T11:00:00Z"),
    ];
    expect(sortedAlerts(input).map((item) => item.id)).toEqual([
      "old",
      "new",
      "warning",
    ]);
    expect(input[0].id).toBe("warning");
  });
});
