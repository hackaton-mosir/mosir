import { route } from "@/src/server/http";
import { routeId } from "@/src/server/dispatch-routes";
import { EmptyRequestSchema } from "@/src/contracts/api";
import { simTamper } from "@/src/modules/access";
export const POST = route({ auth: "dev", body: EmptyRequestSchema, handler: async (_input, ctx) => {
  await simTamper(ctx, routeId(ctx.params.id));
  return new Response(null, { status: 204 });
} });
