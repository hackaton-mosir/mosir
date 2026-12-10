import { describe, expect, it } from "vitest";
import { instantToLocal, localToInstant } from "@/src/core/time";
import { grantWindow } from "./windows";

const zone = "Europe/Warsaw";
const period = {
  start: localToInstant("2026-12-15", "19:00", zone),
  end: localToInstant("2026-12-15", "20:00", zone),
};

describe("grant windows", () => {
  it("U-A3 extends start by -10 and end by +5 minutes without changing input", () => {
    const window = grantWindow(period);
    expect(instantToLocal(window.start, zone).time).toBe("18:50");
    expect(instantToLocal(window.end, zone).time).toBe("20:05");
    expect(instantToLocal(period.start, zone).time).toBe("19:00");
  });
  it("accepts custom buffers, including zero", () => {
    expect(grantWindow(period, 0, 0)).toEqual(period);
    const window = grantWindow(period, 15, 20);
    expect(instantToLocal(window.start, zone).time).toBe("18:45");
    expect(instantToLocal(window.end, zone).time).toBe("20:20");
  });
  it("uses elapsed minutes across a DST jump", () => {
    const window = grantWindow({
      start: localToInstant("2027-03-28", "03:00", zone),
      end: localToInstant("2027-03-28", "04:00", zone),
    });
    expect(instantToLocal(window.start, zone).time).toBe("01:50");
    expect(instantToLocal(window.end, zone).time).toBe("04:05");
  });
  it("rejects reversed periods and negative or nonfinite buffers", () => {
    expect(() => grantWindow({ start: period.end, end: period.start })).toThrow(RangeError);
    expect(() => grantWindow(period, -1)).toThrow(RangeError);
    expect(() => grantWindow(period, 10, Infinity)).toThrow(RangeError);
  });
});
