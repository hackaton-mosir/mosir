import { describe, expect, it } from "vitest";
import {
  addLocalDays,
  eachLocalDay,
  instantToLocal,
  isInDstWindow,
  localToInstant,
  overlaps,
  weekdayOf,
} from "./time";

describe("time", () => {
  it("U-T1: zima, 19:00 w Warszawie to 18:00Z", () => {
    expect(localToInstant("2026-12-15", "19:00").toISOString()).toBe("2026-12-15T18:00:00.000Z");
  });

  it("U-T2: lato, 18:00 w Warszawie to 16:00Z", () => {
    expect(localToInstant("2027-04-06", "18:00").toISOString()).toBe("2027-04-06T16:00:00.000Z");
  });

  it("U-T3: eachLocalDay przez obie zmiany czasu zwraca każdą datę raz", () => {
    const spring = eachLocalDay("2027-03-27", "2027-03-29");
    expect(spring).toEqual(["2027-03-27", "2027-03-28", "2027-03-29"]);
    const autumn = eachLocalDay("2027-10-30", "2027-11-01");
    expect(autumn).toEqual(["2027-10-30", "2027-10-31", "2027-11-01"]);
  });

  it("U-T4: okno DST 02:00–03:00", () => {
    expect(isInDstWindow("02:30")).toBe(true);
    expect(isInDstWindow("02:00")).toBe(false);
    expect(isInDstWindow("03:00")).toBe(false);
  });

  it("instantToLocal odwraca localToInstant i zna dzień tygodnia ISO", () => {
    const local = instantToLocal(new Date("2026-12-15T18:00:00Z"));
    expect(local).toMatchObject({ date: "2026-12-15", time: "19:00", weekday: 2 });
    expect(weekdayOf("2026-12-20")).toBe(7);
    expect(addLocalDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("U-S1: przedziały półotwarte", () => {
    const at = (h: number) => new Date(Date.UTC(2026, 11, 15, h));
    expect(overlaps(at(19), at(20), at(20), at(21))).toBe(false);
    expect(overlaps(at(19), at(21), at(20), at(21))).toBe(true);
    expect(overlaps(at(19), at(20), at(19), at(20))).toBe(true);
  });
});
