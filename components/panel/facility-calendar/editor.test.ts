import { describe, expect, test } from "vitest";
import {
  applyToDates,
  blockRange,
  breakTemplates,
  changedDays,
  changedLayers,
  clip,
  cut,
  listExceptions,
  localBookings,
  newConflicts,
  polishHolidays,
  schoolYear,
  viewDay,
  type Booking,
  type Layers,
  type Plan,
  type ViewContext,
} from "./editor";

const plan: Plan = {
  schoolWeekly: [{ days: [1, 2, 3, 4, 5], from: "08:00", to: "15:00" }],
  operatorHours: [
    { days: [1, 2, 3, 4, 5], from: "15:00", to: "22:30" },
    { days: [6, 7], from: "08:30", to: "22:00" },
  ],
  extraSchool: [],
};
const empty: Layers = { daysOff: [], school: [], maintenance: [] };
// Thursday 17.12.2026, 18:00–19:30 Warsaw (UTC+1).
const booking: Booking = { id: "b1", start: "2026-12-17T17:00:00.000Z", end: "2026-12-17T18:30:00.000Z", status: "active" };
const ctx = (layers: Layers, bookings: Booking[] = [booking]): ViewContext => ({
  plan, layers, bookings: localBookings(bookings), role: "school",
});

describe("day view", () => {
  test("a weekday with lessons is free after school", () => {
    const v = viewDay("2026-12-17", ctx(empty));
    expect(v.tone).toBe("after_lessons");
    expect(v.label).toBe("Lekcje 8:00–15:00");
    expect(v.freeMinutes).toBe(7.5 * 60);
  });

  test("a school day off drops the fixed lesson block", () => {
    const v = viewDay("2026-12-17", ctx({ ...empty, daysOff: ["2026-12-17"] }));
    expect(v.tone).toBe("open");
    expect(v.label).toBe("Dzień wolny od lekcji");
    expect(v.segments).toEqual([]);
  });

  test("a block inside opening hours makes the day partial and collides with bookings", () => {
    const layers = { ...empty, school: [{ id: "s", from: "2026-12-17T17:00", to: "2026-12-17T20:00", note_public: "Jasełka" }] };
    const v = viewDay("2026-12-17", ctx(layers));
    expect(v.tone).toBe("partial");
    expect(v.label).toBe("Szkoła 17:00–20:00");
    expect(v.note).toBe("Jasełka");
    expect(v.conflicts).toEqual(["b1"]);
  });

  test("blocks covering all opening hours make the day busy, by the dominant owner", () => {
    const school = viewDay("2026-12-17", ctx({ ...empty, school: [{ from: "2026-12-17T00:00", to: "2026-12-18T00:00" }] }));
    expect(school.tone).toBe("school");
    const service = viewDay("2026-12-19", ctx({ ...empty, maintenance: [{ from: "2026-12-19T00:00", to: "2026-12-20T00:00" }] }));
    expect(service.tone).toBe("maintenance");
  });

  test("a day without opening hours is closed", () => {
    expect(viewDay("2026-12-17", { ...ctx(empty), plan: { ...plan, operatorHours: [] } }).tone).toBe("closed");
  });

  test("multi-day blocks are clipped to each day, a midnight end counts as 24:00", () => {
    const block = { from: "2026-12-23T18:00", to: "2026-12-25T00:00" };
    expect(clip(block, "2026-12-23")).toEqual({ from: 18 * 60, to: 1440 });
    expect(clip(block, "2026-12-24")).toEqual({ from: 0, to: 1440 });
    expect(clip(block, "2026-12-25")).toBeNull();
  });

  test("bookings are placed by Warsaw time regardless of the process timezone, cancelled ones ignored", () => {
    const days = localBookings([booking, { ...booking, id: "x", status: "cancelled" }]);
    expect(days.get("2026-12-17")).toEqual([{ id: "b1", from: 18 * 60, to: 19.5 * 60 }]);
    // Summer time: 18:00 Warsaw is 16:00 UTC.
    expect(localBookings([{ id: "s", start: "2027-06-01T16:00:00.000Z", end: "2027-06-01T17:30:00.000Z", status: "active" }])
      .get("2027-06-01")).toEqual([{ id: "s", from: 18 * 60, to: 19.5 * 60 }]);
  });
});

describe("editing", () => {
  test("marking days off replaces the school's own blocks on those days only", () => {
    const layers: Layers = { ...empty, school: [{ id: "s", from: "2026-12-22T00:00", to: "2026-12-25T00:00" }] };
    const next = applyToDates(layers, ["2026-12-23"], { type: "free" }, "school");
    expect(next.daysOff).toEqual(["2026-12-23"]);
    expect(next.school.map(({ from, to }) => [from, to])).toEqual([
      ["2026-12-22T00:00", "2026-12-23T00:00"],
      ["2026-12-24T00:00", "2026-12-25T00:00"],
    ]);
    expect(next.school[0].id).toBe("s");
    expect(next.school[1].id).not.toBe("s");
  });

  test("a whole-day range becomes one stored block with the public note", () => {
    const next = applyToDates(empty, ["2027-01-18", "2027-01-19", "2027-01-20"], { type: "busy", kind: "school", note: "Zawody" }, "school");
    expect(next.school).toEqual([expect.objectContaining({ from: "2027-01-18T00:00", to: "2027-01-21T00:00", note_public: "Zawody" })]);
  });

  test("hour blocks replace only the overlapping part of the same owner's blocks", () => {
    const layers: Layers = {
      daysOff: ["2027-01-14"],
      school: [{ id: "s", from: "2027-01-14T16:00", to: "2027-01-14T20:00" }],
      maintenance: [{ id: "m", from: "2027-01-14T06:00", to: "2027-01-14T10:00" }],
    };
    const next = applyToDates(layers, ["2027-01-14"], { type: "busy", kind: "school", from: "18:00", to: "21:00" }, "school");
    expect(next.daysOff).toEqual(["2027-01-14"]);
    expect(next.maintenance).toEqual(layers.maintenance);
    expect(next.school.map(({ from, to }) => [from, to])).toEqual([
      ["2027-01-14T16:00", "2027-01-14T18:00"],
      ["2027-01-14T18:00", "2027-01-14T21:00"],
    ]);
  });

  test("reset restores the weekly plan for the role's own layers", () => {
    const layers: Layers = {
      daysOff: ["2027-01-14"],
      school: [{ id: "s", from: "2027-01-14T16:00", to: "2027-01-14T20:00" }],
      maintenance: [{ id: "m", from: "2027-01-14T06:00", to: "2027-01-14T10:00" }],
    };
    expect(applyToDates(layers, ["2027-01-14"], { type: "reset" }, "school")).toEqual({ daysOff: [], school: [], maintenance: [] });
    expect(() => applyToDates(layers, ["2027-01-14"], { type: "reset" }, "operator")).toThrow();
  });

  test("school edits maintenance too, operators cannot write any layer", () => {
    expect(() => applyToDates(empty, ["2027-01-14"], { type: "free" }, "operator")).toThrow();
    expect(() => applyToDates(empty, ["2027-01-14"], { type: "busy", kind: "school" }, "operator")).toThrow();
    expect(applyToDates(empty, ["2027-01-14"], { type: "busy", kind: "maintenance" }, "school").maintenance).toHaveLength(1);
    expect(() => applyToDates(empty, ["2027-01-14"], { type: "busy", kind: "maintenance" }, "operator")).toThrow();
  });

  test("cut leaves untouched blocks as they are", () => {
    const blocks = [{ id: "a", from: "2027-01-10T10:00", to: "2027-01-10T12:00" }];
    expect(cut(blocks, "2027-01-11T00:00", "2027-01-12T00:00")).toEqual(blocks);
  });
});

describe("diff and conflicts", () => {
  test("only edited settings are saved, and new collisions are reported once", () => {
    const draft = applyToDates(empty, ["2026-12-17"], { type: "busy", kind: "school", from: "17:00", to: "20:00" }, "school");
    expect(changedLayers(empty, draft)).toEqual(["school"]);
    const dates = ["2026-12-16", "2026-12-17", "2026-12-18"];
    expect(changedDays(dates, ctx(empty), ctx(draft))).toEqual(["2026-12-17"]);
    expect(newConflicts(dates, ctx(empty), ctx(draft))).toEqual([{ date: "2026-12-17", ids: ["b1"] }]);
    expect(newConflicts(dates, ctx(draft), ctx(draft))).toEqual([]);
  });

  test("upcoming exceptions group consecutive days off and skip the past", () => {
    const layers: Layers = {
      daysOff: ["2026-12-10", "2026-12-23", "2026-12-24", "2026-12-28"],
      school: [{ id: "s", from: "2026-12-17T17:00", to: "2026-12-17T20:00" }],
      maintenance: [{ id: "m", from: "2026-12-01T00:00", to: "2026-12-02T00:00" }],
    };
    expect(listExceptions(layers, "2026-12-15")).toEqual([
      { type: "block", kind: "school", block: layers.school[0] },
      { type: "dayOff", from: "2026-12-23", to: "2026-12-24" },
      { type: "dayOff", from: "2026-12-28", to: "2026-12-28" },
    ]);
    expect(blockRange({ from: "2026-12-23T00:00", to: "2026-12-26T00:00" })).toEqual({ fromDate: "2026-12-23", toDate: "2026-12-25", hours: null });
  });
});

describe("school calendar", () => {
  test("school year, holidays and statutory breaks", () => {
    expect(schoolYear("2026-12-15")).toMatchObject({ from: "2026-09-01", to: "2027-06-30" });
    expect(schoolYear("2027-07-10").from).toBe("2027-09-01");
    const holidays = polishHolidays(2027);
    expect(holidays["2027-03-28"]).toBe("Wielkanoc");
    expect(holidays["2027-05-27"]).toBe("Boże Ciało");
    expect(breakTemplates({ from: "2026-09-01" })).toEqual([
      { name: "Przerwa świąteczna", from: "2026-12-23", to: "2026-12-31" },
      { name: "Przerwa wiosenna", from: "2027-03-25", to: "2027-03-30" },
    ]);
  });
});
