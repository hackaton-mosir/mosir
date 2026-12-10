import { route } from "@/src/server/http";
import { routeId } from "@/src/server/dispatch-routes";
import { EmptyRequestSchema } from "@/src/contracts/api";
import { takeServiceTask } from "@/src/modules/dispatch";
export const POST = route({ auth: "operator", body: EmptyRequestSchema, handler: async (_input, ctx) => {
  await takeServiceTask(ctx, routeId(ctx.params.id));
  return new Response(null, { status: 204 });
} });
