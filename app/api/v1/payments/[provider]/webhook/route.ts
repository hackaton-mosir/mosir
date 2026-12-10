import { route } from "@/src/server/http";
import { receivePaymentWebhook } from "@/src/server/dispatch-routes";
export const POST = route({ auth: "public", rawBody: true, transaction: false, handler: async (rawBody, env) => {
  await receivePaymentWebhook(env.params.provider, rawBody, env.req.headers);
  return { ok: true };
} });
