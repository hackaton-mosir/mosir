import { checkoutId } from "@/src/server/checkout";
import { route } from "@/src/server/http";

import { GatewayActionRequestSchema } from "@/src/contracts/api";
import { gatewayFail } from "@/src/modules/payments";
export const POST = route({ auth: "public", body: GatewayActionRequestSchema, transaction: false, handler: async (_input, env) => {
  await gatewayFail(checkoutId(env.params.sessionId));
  return new Response(null, { status: 204 });
} });
