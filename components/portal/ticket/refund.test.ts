import { describe, expect, it } from "vitest";
import { refundPreviewGrosze } from "./refund";

const now = Date.parse("2026-12-10T12:00:00Z");
const startIn = (hours: number) => new Date(now + hours * 3_600_000).toISOString();

describe("demo refund preview", () => {
  it.each([[48, 12001], [24, 12001], [23.999, 6000], [2, 6000], [1.999, 0], [0, 0], [-1, 0]])("%s hours before start gives %s grosze", (hours, refund) => {
    expect(refundPreviewGrosze(startIn(hours), 12001, now)).toBe(refund);
  });
});
