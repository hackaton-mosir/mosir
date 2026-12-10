import { describe, expect, it } from "vitest";
import { getSeriesPreview, seriesSummary } from "./series";

describe("getSeriesPreview", () => {
  const preview = getSeriesPreview();

  it("contains only Tuesdays and Thursdays", () => {
    const weekdays = new Set(preview.map((o) => new Date(o.start).getUTCDay()));
    expect([...weekdays].sort()).toEqual([2, 4]);
  });

  it("marks exactly two dates as blocked by school", () => {
    expect(preview.filter((o) => o.state === "school")).toHaveLength(2);
  });
});

describe("seriesSummary", () => {
  it("charges only for free occurrences", () => {
    const summary = seriesSummary(getSeriesPreview());
    expect(summary.blockedCount).toBe(3);
    expect(summary.total).toBe(summary.freeCount * 130);
  });
});
