import { expect, it, vi } from "vitest";
import { checkoutToken, validCheckoutToken } from "./checkout-token";

it("binds a checkout capability to exactly one payment", () => {
  vi.stubEnv("DEV_MODULES", "1");
  try {
    const token = checkoutToken("first");
    expect(validCheckoutToken("first", token)).toBe(true);
    expect(validCheckoutToken("second", token)).toBe(false);
    expect(validCheckoutToken("first", "")).toBe(false);
  } finally { vi.unstubAllEnvs(); }
});
