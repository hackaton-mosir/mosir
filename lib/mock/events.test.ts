import { describe, expect, it } from "vitest";
import { MOCK_NOW } from "./clock";
import { EVENTS, READINESS } from "./events";
import { FACILITIES } from "./facilities";

describe("dispatcher event feed", () => {
  it("lists events newest first", () => {
    const times = EVENTS.map((event) => Date.parse(event.at));
    expect(times).toEqual([...times].sort((a, b) => b - a));
  });

  it("never shows an event from the future of the mock clock", () => {
    for (const event of EVENTS) expect(Date.parse(event.at), event.id).toBeLessThanOrEqual(Date.parse(MOCK_NOW));
  });

  it("gives every event a unique id and a non-empty text", () => {
    expect(new Set(EVENTS.map((event) => event.id)).size).toBe(EVENTS.length);
    for (const event of EVENTS) expect(event.text.trim(), event.id).not.toBe("");
  });

  it("uses only the four known severities", () => {
    for (const event of EVENTS) expect(["info", "success", "warning", "error"], event.id).toContain(event.severity);
  });
});

describe("facility readiness", () => {
  it("refers only to facilities that exist", () => {
    const known = FACILITIES.map((facility) => facility.id);
    for (const row of READINESS) expect(known, row.facilityId).toContain(row.facilityId);
  });

  it("reports a facility as ready exactly when nothing is missing", () => {
    for (const row of READINESS) expect(row.ready, row.facilityId).toBe(row.missing.length === 0);
  });

  it("covers each facility at most once", () => {
    expect(new Set(READINESS.map((row) => row.facilityId)).size).toBe(READINESS.length);
  });
});
