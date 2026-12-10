import { createHmac, timingSafeEqual } from "node:crypto";
import { getEnv } from "@/src/core/env";

export function checkoutToken(id: string) {
  return createHmac("sha256", getEnv().MOCK_GATEWAY_SECRET).update("checkout:" + id).digest("base64url");
}

export function validCheckoutToken(id: string, token: string) {
  const expected = Buffer.from(checkoutToken(id));
  const supplied = Buffer.from(token);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}
