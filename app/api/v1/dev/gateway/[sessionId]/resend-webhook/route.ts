import { route } from "@/src/server/http";
import { routeId } from "@/src/server/dispatch-routes";
import { GatewayActionRequestSchema } from "@/src/contracts/api";
import { gatewayResendWebhook } from "@/src/modules/payments";
export const POST = route({ auth: "dev", body: GatewayActionRequestSchema, transaction: false, handler: async (_input, env) => {
  await gatewayResendWebhook(routeId(env.params.sessionId));
  return new Response(null, { status: 204 });
} });
