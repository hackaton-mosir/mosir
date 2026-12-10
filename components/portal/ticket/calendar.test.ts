import { describe, expect, it } from "vitest";
import { buildCalendar } from "./calendar";

const event = { id: "reservation-1", name: "Orlik, szkoła; Lublin", address: "Husarska 1\\2\r\nWejście B", start: "2026-12-15T19:00:00+01:00", end: "2026-12-15T20:00:00+01:00" };
const stamp = "2026-12-10T12:00:00.123Z";

describe("calendar download", () => {
  it("exports the actual UTC instants, stable UID, and CRLF calendar framing", () => {
    const calendar = buildCalendar(event, stamp);
    expect(calendar).toContain("DTSTART:20261215T180000Z\r\nDTEND:20261215T190000Z");
    expect(calendar).toContain("DTSTAMP:20261210T120000Z");
    expect(calendar).toContain("UID:reservation-1@sport-po-dzwonku.mosir");
    expect(calendar).toMatch(/^BEGIN:VCALENDAR\r\nVERSION:2.0/);
    expect(calendar.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });
  it("escapes text including line breaks instead of injecting calendar properties", () => {
    const calendar = buildCalendar(event, stamp);
    expect(calendar).toContain("SUMMARY:Orlik\\, szkoła\\; Lublin");
    expect(calendar).toContain("LOCATION:Husarska 1\\\\2\\nWejście B");
    const injected = buildCalendar({ ...event, name: "Orlik\rATTENDEE:evil" }, stamp);
    expect(injected).toContain("SUMMARY:Orlik\\nATTENDEE:evil");
    expect(injected).not.toContain("\r\nATTENDEE:");
  });
  it("folds long UTF-8 lines to 75 octets and preserves text when unfolded", () => {
    const name = "Żółć i szkoła ".repeat(20);
    const calendar = buildCalendar({ ...event, name }, stamp);
    for (const line of calendar.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(calendar.replaceAll("\r\n ", "")).toContain(`SUMMARY:${name}`);
  });
});
