import { describe, expect, it } from "vitest";
import {
  holdSeconds,
  localDate,
  mondayOf,
  onLocalDay,
  shiftDate,
} from "./calendar-values";

describe("Warsaw calendar presentation", () => {
  it("chooses the business week instead of the browser week, including midnight", () => {
    expect(localDate("2026-12-20T23:30:00Z")).toBe("2026-12-21");
    expect(mondayOf("2026-12-20T23:30:00Z")).toBe("2026-12-21");
    expect(mondayOf("2026-12-20T12:00:00Z")).toBe("2026-12-14");
    expect(shiftDate("2026-12-28", 7)).toBe("2027-01-04");
    expect(shiftDate("2027-03-28", 1)).toBe("2027-03-29");
  });

  it("treats a midnight block end as exclusive", () => {
    const start = "2026-12-18T23:00:00Z";
    const end = "2026-12-19T23:00:00Z";
    expect(onLocalDay(start, end, "2026-12-19")).toBe(true);
    expect(onLocalDay(start, end, "2026-12-20")).toBe(false);
  });

  it("counts against serverNow even when the demo clock differs from the device", () => {
    const receivedAt = Date.parse("2026-12-10T10:00:00Z");
    expect(
      holdSeconds(
        "2026-12-15T17:15:00Z",
        "2026-12-15T17:00:00Z",
        receivedAt,
        receivedAt + 5000,
      ),
    ).toBe(895);
    expect(
      holdSeconds(
        "2026-12-15T17:15:00Z",
        "2026-12-15T17:00:00Z",
        receivedAt,
        receivedAt + 1_000_000,
      ),
    ).toBe(0);
  });
});
