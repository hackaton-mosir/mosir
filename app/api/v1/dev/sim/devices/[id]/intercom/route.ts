import { route } from "@/src/server/http";
import { routeId } from "@/src/server/dispatch-routes";
import { IntercomRequestSchema } from "@/src/contracts/api";
import { simIntercom } from "@/src/modules/access";
export const POST = route({ auth: "dev", body: IntercomRequestSchema, handler: async (_input, ctx) => {
  await simIntercom(ctx, routeId(ctx.params.id));
  return new Response(null, { status: 204 });
} });
