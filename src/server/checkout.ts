import { DomainError } from "@/src/core/errors";
import { validCheckoutToken } from "@/src/modules/payments/checkout-token";
import { routeId } from "./dispatch-routes";

export function checkoutId(value: string) {
  const [id, token, extra] = value.split(".");
  if (!token || extra !== undefined || !validCheckoutToken(id, token)) throw new DomainError("not_found");
  return routeId(id);
}
