import { describe, expect, it } from "vitest";

import { warsaw } from "./clock";
import { acceptsPin } from "./lock-access";
import { LOCKS } from "./locks";

const date = "2026-12-15";

describe("wgrane kody zamka", () => {
  it("działają od początku okna i wygasają na jego końcu", () => {
    const { codes } = LOCKS[0];
    expect(acceptsPin(codes, "4821", warsaw(date, "18:49"))).toBe(false);
    expect(acceptsPin(codes, "4821", warsaw(date, "18:50"))).toBe(true);
    expect(acceptsPin(codes, "4821", warsaw(date, "20:04"))).toBe(true);
    expect(acceptsPin(codes, "4821", warsaw(date, "20:05"))).toBe(false);
  });

  it("sprawdza tylko kody danego zamka", () => {
    expect(acceptsPin(LOCKS[0].codes, "9034", warsaw(date, "21:00"))).toBe(true);
    expect(acceptsPin(LOCKS[1].codes, "9034", warsaw(date, "21:00"))).toBe(false);
  });
});
