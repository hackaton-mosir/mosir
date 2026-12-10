import { describe, expect, it } from "vitest";
import { instantToLocal } from "@/src/core/time";
import { buildBlocks, diffBlocks, type BuildBlocksInput } from "./blocks";

const input: BuildBlocksInput = {
  dateFrom: "2026-12-21", dateTo: "2026-12-27", zone: "Europe/Warsaw",
  schoolSchedule: [{ days: [1, 2, 3, 4, 5], from: "08:00", to: "15:00" }],
  schoolFreeDays: ["2026-12-23", "2026-12-24", "2026-12-25"],
  schoolBlocks: [], maintenanceBlocks: [],
};

describe("desired calendar blocks", () => {
  it("U-S6 skips school-free days and weekends", () => {
    const blocks = buildBlocks(input);
    expect(blocks.map((block) => instantToLocal(block.start, input.zone).date))
      .toEqual(["2026-12-21", "2026-12-22"]);
    expect(blocks.map((block) => instantToLocal(block.start, input.zone).time)).toEqual(["08:00", "08:00"]);
    expect(blocks.map((block) => instantToLocal(block.end, input.zone).time)).toEqual(["15:00", "15:00"]);
  });
  it("keeps explicit blocks on school-free days, their source ids and public notes", () => {
    const blocks = buildBlocks({ ...input, schoolSchedule: [],
      schoolBlocks: [{ id: "school", from: "2026-12-23T09:00", to: "2026-12-23T14:00",
        note_internal: "Private", note_public: "Open day" }],
      maintenanceBlocks: [{ id: "service", from: "2026-12-24T08:00", to: "2026-12-24T15:00" }],
    });
    expect(blocks.map(({ sourceKey, kind, publicNote }) => ({ sourceKey, kind, publicNote })))
      .toEqual([{ sourceKey: "block:school", kind: "school", publicNote: "Open day" },
        { sourceKey: "block:service", kind: "maintenance", publicNote: null }]);
    expect(JSON.stringify(blocks)).not.toContain("Private");
  });
  it("includes intersecting blocks without clipping, excludes half-open boundary touches", () => {
    const blocks = buildBlocks({ ...input, schoolSchedule: [], schoolBlocks: [
      { id: "before", from: "2026-12-20T08:00", to: "2026-12-21T00:00" },
      { id: "cross", from: "2026-12-20T08:00", to: "2026-12-21T09:00" },
      { id: "after", from: "2026-12-28T00:00", to: "2026-12-28T09:00" },
    ] });
    expect(blocks).toHaveLength(1);
    expect(instantToLocal(blocks[0].start, input.zone).date).toBe("2026-12-20");
  });
  it("diff inserts/deletes by source and UTC endpoints, preserving existing identities", () => {
    const desired = buildBlocks(input);
    const existing = desired.map((block, index) => ({ ...block, id: String(index) }));
    expect(diffBlocks(desired, existing)).toEqual({ toInsert: [], toDelete: [] });
    expect(diffBlocks([desired[0]], existing)).toEqual({ toInsert: [], toDelete: [existing[1]] });
    expect(diffBlocks(desired, [existing[0]])).toEqual({ toInsert: [desired[1]], toDelete: [] });
    const moved = { ...desired[0], end: desired[1].end };
    expect(diffBlocks([moved], [existing[0]])).toEqual({ toInsert: [moved], toDelete: [existing[0]] });
  });
  it("keeps stable source keys when weekly days change order", () => {
    expect(buildBlocks({ ...input, schoolSchedule: [{ ...input.schoolSchedule[0], days: [5, 4, 3, 2, 1] }] }))
      .toEqual(buildBlocks(input));
  });
  it("rejects UTC datetimes and nonpositive explicit blocks", () => {
    const block = { id: "x", from: "2026-12-23T09:00", to: "2026-12-23T09:00" };
    expect(() => buildBlocks({ ...input, schoolBlocks: [block] })).toThrow(RangeError);
    expect(() => buildBlocks({ ...input, schoolBlocks: [{ ...block, from: `${block.from}Z` }] }))
      .toThrow(RangeError);
    expect(buildBlocks({ ...input, dateFrom: "2027-01-01" })).toEqual([]);
  });
});
