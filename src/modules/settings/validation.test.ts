import { describe, expect, it } from "vitest";
import { settingTypes } from "./registry";
import { assignBlockIds, canEdit } from "./validation";

const rule = { days: [1, 2, 3], from: "15:00", to: "18:00" };
const block = { from: "2026-12-17T18:00", to: "2026-12-17T19:30", note_public: "Jasełka" };
describe("settings type registry", () => {
  it("U-L7 rejects overlapping weekly rules on the same day", () => {
    expect(settingTypes.weekly_schedule.validate([rule, { days: [3], from: "17:00", to: "19:00" }]).success).toBe(false);
    expect(settingTypes.weekly_schedule.schema.safeParse([rule, rule]).success).toBe(false);
  });
  it("allows adjacent rules and equal times on different days", () => {
    expect(settingTypes.weekly_schedule.validate([rule, { days: [3], from: "18:00", to: "19:00" }]).success).toBe(true);
    expect(settingTypes.weekly_schedule.validate([rule, { ...rule, days: [4] }]).success).toBe(true);
  });
  it("rejects inverted ranges, invalid times/days, duplicates and extra fields without throwing", () => {
    for (const value of [{ ...rule, to: "14:00" }, { ...rule, from: "99:00" }, { ...rule, days: [8] },
      { ...rule, days: [1, 1] }, { ...rule, extra: true }]) {
      expect(settingTypes.weekly_schedule.validate([value]).success).toBe(false);
    }
  });
  it("validates alignment, allows midnight only at the end", () => {
    expect(settingTypes.weekly_schedule.validate([{ ...rule, from: "15:10" }], { granularity: 15 }).success).toBe(false);
    expect(settingTypes.weekly_schedule.validate([{ ...rule, to: "24:00" }], { granularity: 15 }).success).toBe(true);
    expect(settingTypes.weekly_schedule.validate([rule], { granularity: 0 }).success).toBe(false);
  });
  it("validates prices in integer grosze with nonoverlapping coverage", () => {
    const price = { ...rule, price_per_hour: 12000 };
    expect(settingTypes.price_table.validate([price]).success).toBe(true);
    expect(settingTypes.price_table.validate([{ ...price, price_per_hour: 0 }]).success).toBe(true);
    expect(settingTypes.price_table.validate([price, price]).success).toBe(false);
    for (const amount of [-1, 12.5]) expect(settingTypes.price_table.validate([{ ...price, price_per_hour: amount }]).success).toBe(false);
  });
  it("validates real local dates, local datetimes and block ids", () => {
    expect(settingTypes.date_blocks.validate([block]).success).toBe(true);
    expect(settingTypes.date_blocks.validate([{ ...block, from: block.to }]).success).toBe(false);
    expect(settingTypes.date_blocks.validate([{ ...block, from: "2026-02-30T18:00" }]).success).toBe(false);
    expect(settingTypes.date_blocks.validate([{ ...block, from: `${block.from}Z` }]).success).toBe(false);
    expect(settingTypes.date_blocks.validate([{ ...block, id: "same" }, { ...block, id: "same" }]).success).toBe(false);
    // Overlapping SCHOOL/MAINTENANCE blocks are deliberately valid.
    expect(settingTypes.date_blocks.validate([block, block]).success).toBe(true);
  });
  it("checks block horizon against the injected business date", () => {
    expect(settingTypes.date_blocks.validate([block], { today: "2026-12-15", maxDaysAhead: 1 }).success).toBe(false);
    expect(settingTypes.date_blocks.validate([block], { today: "2026-12-15" }).success).toBe(true);
  });
  it("validates date lists including leap years and duplicate dates", () => {
    expect(settingTypes.date_list.validate(["2028-02-29"]).success).toBe(true);
    expect(settingTypes.date_list.validate(["2027-02-29"]).success).toBe(false);
    expect(settingTypes.date_list.validate(["2026-12-24", "2026-12-24"]).success).toBe(false);
  });
  it("validates durations against declared inclusive limits", () => {
    for (const value of [5, 15, 30]) expect(settingTypes.duration.validate(value, { min: 5, max: 30 }).success).toBe(true);
    for (const value of [4, 31, 5.5, "15m"]) expect(settingTypes.duration.validate(value, { min: 5, max: 30 }).success).toBe(false);
  });
  it("validates integer numbers against inclusive PIN length limits", () => {
    for (const value of [4, 5, 6, 7, 8]) expect(settingTypes.number.validate(value, { min: 4, max: 8 }).success).toBe(true);
    for (const value of [3, 9, 4.5, "6", NaN, Infinity]) expect(settingTypes.number.validate(value, { min: 4, max: 8 }).success).toBe(false);
  });
  it("exposes the panel component names", () => {
    expect(Object.values(settingTypes).map((type) => type.component)).toEqual(["WeeklySchedule", "DateBlocks", "DateList", "PriceTable", "Number", "Duration"]);
  });
});
describe("setting ownership and stable block identities", () => {
  it("school administrators cannot edit operator price tables", () => {
    expect(canEdit("school_admin", "operator")).toBe(false);
    expect(canEdit("school_admin", "school")).toBe(true);
    expect(canEdit("operator", "operator")).toBe(true);
    expect(canEdit("operator", "school")).toBe(false);
  });
  it("keeps persisted ids, generates server ids for new/forged entries without mutation", () => {
    const previous = [{ ...block, id: "known" }];
    const value = [{ ...block, id: "known", note_public: "Zmiana" }, block, { ...block, id: "forged" }];
    let next = 0;
    const output = assignBlockIds(value, previous, () => `server-${++next}`);
    expect(output.map((b) => b.id)).toEqual(["known", "server-1", "server-2"]);
    expect(previous[0].note_public).toBe("Jasełka");
    expect(value[1]).not.toHaveProperty("id");
  });
  it("rejects duplicate existing ids and colliding server ids", () => {
    const previous = [{ ...block, id: "known" }];
    expect(() => assignBlockIds([previous[0], previous[0]], previous, () => "new")).toThrow();
    expect(() => assignBlockIds([block, block], [], () => "duplicate")).toThrow();
    expect(() => assignBlockIds([block], previous, () => "known")).toThrow();
  });
});
