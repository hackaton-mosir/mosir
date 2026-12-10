import { describe, expect, it } from "vitest";
import {
  formatAmount,
  formatCountdown,
  formatDateRange,
  formatDay,
  formatDistance,
  formatPrice,
  formatTime,
  warsawParts,
} from "./format";

describe("formatAmount (U-F1)", () => {
  it.each([
    [12050, "120,50 zł"], [12000, "120 zł"], [0, "0 zł"],
    [1, "0,01 zł"], [-12050, "-120,50 zł"],
  ])("formats %i grosze as %s", (grosze, expected) => {
    expect(formatAmount(grosze).replace(/\s/g, " ")).toBe(expected);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, 120.5, Number.MAX_SAFE_INTEGER + 1])(
    "rejects invalid integer grosze: %s", (amount) => {
      expect(() => formatAmount(amount)).toThrow("Nieprawidłowa kwota w groszach");
    },
  );
});

describe("formatDateRange", () => {
  it("formats a same-day range in Warsaw time from UTC input", () => {
    expect(formatDateRange("2026-12-15T18:00:00Z", "2026-12-15T19:00:00Z")).toBe(
      "wt 15 gru, 19:00–20:00",
    );
  });

  it("includes the end day when range crosses midnight", () => {
    expect(formatDateRange("2026-12-15T22:30:00Z", "2026-12-16T00:30:00Z")).toBe(
      "wt 15 gru, 23:30–śr 16 gru, 01:30",
    );
  });

  it("respects summer time offset", () => {
    expect(formatTime("2026-07-01T17:00:00Z")).toBe("19:00");
  });
});

describe("formatDay", () => {
  it("uses Polish short weekday and month without dots", () => {
    expect(formatDay("2026-12-19T09:00:00+01:00")).toBe("sb 19 gru");
  });
});

describe("warsawParts", () => {
  it("throws on invalid date", () => {
    expect(() => warsawParts("not-a-date")).toThrow("Nieprawidłowa data");
  });
});

describe("formatPrice", () => {
  it("formats whole złoty amounts", () => {
    expect(formatPrice(120).replace(/\s/g, " ")).toBe("120 zł");
  });

  it("groups thousands", () => {
    expect(formatPrice(1440).replace(/\s/g, " ")).toBe("1440 zł");
  });

  it("rejects non-finite amounts", () => {
    expect(() => formatPrice(Number.NaN)).toThrow();
  });
});

describe("formatDistance", () => {
  it("uses metres below 1 km", () => {
    expect(formatDistance(0.45)).toBe("450 m");
  });

  it("uses Polish decimal comma", () => {
    expect(formatDistance(1.2)).toBe("1,2 km");
  });
});

describe("formatCountdown", () => {
  it("pads minutes and seconds", () => {
    expect(formatCountdown(754)).toBe("12:34");
  });

  it("clamps negative values to zero", () => {
    expect(formatCountdown(-5)).toBe("00:00");
  });
});
