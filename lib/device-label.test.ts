import { expect, it } from "vitest";
import { deviceLabel } from "./device-label";

it("zamienia identyfikatory urządzeń na polskie nazwy", () => {
  expect(deviceLabel("brama")).toBe("Brama");
  expect(deviceLabel("wejscie_boczne")).toBe("Wejście boczne");
  expect(deviceLabel("new_device")).toBe("new device");
});
