import { describe, expect, it } from "vitest";
import { dayLabel, dayLabelLong, monthLabel, plural, rangeLabel, shortDate, WEEKDAYS_SHORT } from "./labels";

describe("calendar date labels (Polish)", () => {
  it("names the month in the nominative with the year", () => {
    expect(monthLabel("2026-12")).toBe("grudzień 2026");
    expect(monthLabel("2027-01")).toBe("styczeń 2027");
    expect(monthLabel("2026-09")).toBe("wrzesień 2026");
  });

  it("names the day with the genitive month and no leading zero", () => {
    expect(dayLabel("2026-12-05")).toBe("5 grudnia");
    expect(dayLabel("2027-03-31")).toBe("31 marca");
    expect(dayLabel("2026-08-01")).toBe("1 sierpnia");
  });

  it("adds the weekday for long labels, Monday through Sunday", () => {
    expect(dayLabelLong("2026-12-14")).toBe("poniedziałek, 14 grudnia");
    expect(dayLabelLong("2026-12-15")).toBe("wtorek, 15 grudnia");
    expect(dayLabelLong("2026-12-19")).toBe("sobota, 19 grudnia");
    expect(dayLabelLong("2026-12-20")).toBe("niedziela, 20 grudnia");
  });

  it("shortens a date to DD.MM keeping leading zeros", () => {
    expect(shortDate("2026-12-05")).toBe("05.12");
    expect(shortDate("2027-01-31")).toBe("31.01");
  });

  it("collapses a one-day range and joins a longer one with an en dash", () => {
    expect(rangeLabel("2026-12-19", "2026-12-19")).toBe("19 grudnia");
    expect(rangeLabel("2026-12-19", "2026-12-21")).toBe("19 grudnia – 21 grudnia");
  });

  it("lists weekday abbreviations starting on Monday", () => {
    expect(WEEKDAYS_SHORT).toEqual(["Pn", "Wt", "Śr", "Cz", "Pt", "Sb", "Nd"]);
  });
});

describe("plural (Polish noun forms)", () => {
  const form = (n: number) => plural(n, "termin", "terminy", "terminów");

  it.each([[1, "termin"], [2, "terminy"], [3, "terminy"], [4, "terminy"]])("%i takes the singular/few form %s", (n, expected) => {
    expect(form(n)).toBe(expected);
  });

  it.each([0, 5, 6, 10, 11, 20, 25, 100])("%i takes the many form", (n) => {
    expect(form(n)).toBe("terminów");
  });

  it.each([12, 13, 14, 112, 113, 114])("%i (teens) takes the many form despite ending in 2-4", (n) => {
    expect(form(n)).toBe("terminów");
  });

  it.each([22, 23, 24, 32, 102, 104])("%i takes the few form", (n) => {
    expect(form(n)).toBe("terminy");
  });

  it.each([21, 31, 101])("%i takes the many form (singular applies only to exactly 1)", (n) => {
    expect(form(n)).toBe("terminów");
  });
});
