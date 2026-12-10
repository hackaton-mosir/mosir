import { expect, it } from "vitest";
import { deviceLabel } from "./device-label";

it("zamienia identyfikatory urządzeń na polskie nazwy", () => {
  expect(deviceLabel("gate_lock")).toBe("Kłódka bramy");
  expect(deviceLabel("new_device")).toBe("new device");
});
