import { describe, expect, it } from "vitest";
import { addMinutes, localToInstant } from "@/src/core/time";
import { validateHold, type HoldValidationInput } from "./validate";

const zone = "Europe/Warsaw";
const at = (time: string, date = "2026-12-15") => localToInstant(date, time, zone);
const input: HoldValidationInput = {
  type: "single", allowedTypes: ["single", "recurring"], periods: [{ start: at("17:00"), end: at("18:30") }],
  slots: 1, slotMinutes: 90, maxSlots: 2, now: at("14:00"), zone, leadMinutes: 30, horizonDays: 30,
  operatorHours: [{ days: [1, 2, 3, 4, 5, 6, 7], from: "15:30", to: "22:00" }],
  email: "trener@example.com", termsAccepted: true,
};
const check = (change: Partial<HoldValidationInput>) => validateHold({ ...input, ...change });

describe("pure hold validation", () => {
  it("accepts alignment to 15:30, not midnight, and a multi-slot period", () => {
    expect(validateHold(input)).toEqual({ ok: true });
    expect(check({ slots: 2, periods: [{ start: at("17:00"), end: at("20:00") }] })).toEqual({ ok: true });
  });
  it("rejects non-grid start, duration and fractional seconds", () => {
    for (const [start, end] of [[at("16:00"), at("17:30")], [at("17:00"), at("18:00")],
      [new Date(at("17:00").getTime() + 1000), new Date(at("18:30").getTime() + 1000)]]) {
      expect(check({ periods: [{ start, end }] })).toEqual({ ok: false, error: "not_aligned" });
    }
  });
  it("rejects nonpositive, fractional or excessive slots", () => {
    for (const slots of [0, -1, 1.5]) expect(check({ slots })).toEqual({ ok: false, error: "not_aligned" });
    expect(check({ slots: 3 })).toEqual({ ok: false, error: "too_many_slots" });
  });
  it("enforces lead time at the millisecond boundary", () => {
    expect(check({ now: at("16:30") })).toEqual({ ok: true });
    expect(check({ now: new Date(at("16:30").getTime() + 1) })).toEqual({ ok: false, error: "too_soon" });
  });
  it("enforces inclusive horizon by facility-local dates, through DST", () => {
    expect(check({ horizonDays: 1, now: at("23:00", "2026-12-14") })).toEqual({ ok: true });
    expect(check({ horizonDays: 0, now: at("23:00", "2026-12-14") })).toEqual({ ok: false, error: "too_far" });
    expect(check({ horizonDays: 1, now: at("23:00", "2027-03-27"),
      periods: [{ start: at("17:00", "2027-03-28"), end: at("18:30", "2027-03-28") }] })).toEqual({ ok: true });
  });
  it("requires the entire period in an operator window on the correct weekday", () => {
    expect(check({ periods: [{ start: at("21:00"), end: at("22:30") }] }))
      .toEqual({ ok: false, error: "outside_operator_hours" });
    expect(check({ operatorHours: [{ days: [1], from: "15:30", to: "22:00" }] }))
      .toEqual({ ok: false, error: "outside_operator_hours" });
    expect(check({ periods: [{ start: at("14:30"), end: at("16:00") }] }))
      .toEqual({ ok: false, error: "outside_operator_hours" });
  });
  it("accepts a booking ending at closing time", () => {
    expect(check({ operatorHours: [{ days: [2], from: "17:00", to: "18:30" }] })).toEqual({ ok: true });
  });
  it("validates email, terms, allowed types and missing prices", () => {
    expect(check({ email: "bad" })).toEqual({ ok: false, error: "invalid_email" });
    expect(check({ termsAccepted: false })).toEqual({ ok: false, error: "terms_required" });
    expect(check({ allowedTypes: [] })).toEqual({ ok: false, error: "type_not_allowed" });
    expect(check({ price: () => null })).toEqual({ ok: false, error: "no_price" });
    expect(check({ price: () => 0 })).toEqual({ ok: true });
  });
  it("requires the configured minimum series count and checks every occurrence", () => {
    expect(check({ type: "recurring", minOccurrences: 2 })).toEqual({ ok: false, error: "too_few_occurrences" });
    const periods = [input.periods[0], { start: at("17:00", "2026-12-17"), end: at("18:30", "2026-12-17") }];
    expect(check({ type: "recurring", periods, minOccurrences: 2 })).toEqual({ ok: true });
    expect(check({ type: "recurring", periods, minOccurrences: 3 })).toEqual({ ok: false, error: "too_few_occurrences" });
    expect(check({ type: "recurring", periods: [periods[0], { start: at("14:00", "2026-12-17"),
      end: at("15:30", "2026-12-17") }] })).toEqual({ ok: false, error: "outside_operator_hours" });
  });
  it("rejects empty singles, duplicate occurrences and invalid instants", () => {
    expect(check({ periods: [] })).toEqual({ ok: false, error: "validation_failed" });
    expect(check({ type: "recurring", periods: [input.periods[0], input.periods[0]] }))
      .toEqual({ ok: false, error: "validation_failed" });
    expect(check({ periods: [{ start: new Date(NaN), end: addMinutes(at("17:00"), 90) }] }))
      .toEqual({ ok: false, error: "not_aligned" });
  });
});
