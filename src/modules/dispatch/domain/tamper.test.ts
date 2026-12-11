import { expect, it } from "vitest";
import { describeEvent } from "./events";
it("describes tampering as a critical incident without exposing payload details", () => {
  expect(describeEvent({ type: "device.tampered", payload: { reason: "secret" } })).toEqual({ text: "Naruszenie zamka", severity: "error" });
  expect(describeEvent({ type: "alert.opened", payload: { type: "TAMPER" } })).toEqual({ text: "Alarm: naruszenie zamka", severity: "error" });
});
