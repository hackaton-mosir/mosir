import { route } from "@/src/server/http";
import { routeId } from "@/src/server/dispatch-routes";
import { ConnectivityRequestSchema } from "@/src/contracts/api";
import { simSetConnectivity } from "@/src/modules/access";
export const POST = route({ auth: "dev", body: ConnectivityRequestSchema, handler: async (input, ctx) => {
  await simSetConnectivity(ctx, routeId(ctx.params.id), input.online);
  return new Response(null, { status: 204 });
} });
