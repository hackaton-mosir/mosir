import { describe, expect, it } from "vitest";
import { instantToLocal, localToInstant } from "@/src/core/time";
import { evaluateLights } from "./lights";

const zone = "Europe/Warsaw";
const at = (time: string) => localToInstant("2026-12-15", time, zone);
const occurrences = [
  { start: at("19:00"), end: at("20:00") },
  { start: at("20:00"), end: at("21:00") },
];

describe("state-driven lights", () => {
  it("I-D4 stays on at 20:05 between back-to-back bookings and switches off at 21:05", () => {
    expect(evaluateLights({ occurrences, now: at("20:05") }).on).toBe(true);
    expect(evaluateLights({ occurrences, now: at("21:04") }).on).toBe(true);
    expect(evaluateLights({ occurrences, now: at("21:05") }).on).toBe(false);
    expect(evaluateLights({ occurrences, now: at("21:06") }).on).toBe(false);
  });
  it("turns on exactly at start minus ten minutes", () => {
    expect(evaluateLights({ occurrences, now: at("18:49") }).on).toBe(false);
    expect(evaluateLights({ occurrences, now: at("18:50") }).on).toBe(true);
  });
  it("returns sorted unique future boundary instants to schedule evaluation", () => {
    const result = evaluateLights({ occurrences: [...occurrences].reverse(), now: at("18:00") });
    expect(result.boundaries.map((time) => instantToLocal(time, zone).time))
      .toEqual(["18:50", "19:50", "20:05", "21:05"]);
    const remaining = evaluateLights({ occurrences: [...occurrences, occurrences[0]], now: at("19:50") });
    expect(remaining.boundaries.map((time) => instantToLocal(time, zone).time)).toEqual(["20:05", "21:05"]);
  });
  it("recalculates immediately after removal and handles an empty schedule", () => {
    expect(evaluateLights({ occurrences: [occurrences[0]], now: at("20:05") }).on).toBe(false);
    expect(evaluateLights({ occurrences: [], now: at("20:05") })).toEqual({ on: false, boundaries: [] });
  });
  it("uses configured buffers and keeps gaps dark", () => {
    expect(evaluateLights({ occurrences, now: at("18:50"), beforeMinutes: 0, afterMinutes: 0 }).on).toBe(false);
    expect(evaluateLights({ occurrences, now: at("19:00"), beforeMinutes: 0, afterMinutes: 0 }).on).toBe(true);
    expect(evaluateLights({ occurrences, now: at("21:00"), beforeMinutes: 0, afterMinutes: 0 }).on).toBe(false);
    const separated = [occurrences[0], { start: at("21:00"), end: at("22:00") }];
    expect(evaluateLights({ occurrences: separated, now: at("20:10") }).on).toBe(false);
  });
  it("rejects malformed periods and buffers", () => {
    expect(() => evaluateLights({ occurrences, now: at("20:00"), beforeMinutes: -1 })).toThrow(RangeError);
    expect(() => evaluateLights({ occurrences: [{ start: at("20:00"), end: at("19:00") }], now: at("20:00") }))
      .toThrow(RangeError);
  });
});
