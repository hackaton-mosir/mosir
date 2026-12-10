import { expect, it } from "vitest";
import { describeEvent } from "./events";

it("describes incidents and DAMAGE alerts without echoing customer text", () => {
  for (const type of ["incident.checked_in", "incident.damage_reported", "alert.opened"]) {
    expect(describeEvent({ type, payload: { type: "DAMAGE", description: "PRIVATE", photo: "PRIVATE" } }).text).not.toContain("PRIVATE");
  }
  expect(describeEvent({ type: "alert.opened", payload: { type: "DAMAGE" } }).text).toBe("Alarm: zgłoszona szkoda");
});
