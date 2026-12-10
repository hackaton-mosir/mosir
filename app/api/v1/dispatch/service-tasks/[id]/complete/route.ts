import { route } from "@/src/server/http";
import { routeId } from "@/src/server/dispatch-routes";
import { CompleteServiceTaskRequestSchema } from "@/src/contracts/api";
import { completeServiceTask } from "@/src/modules/dispatch";
export const POST = route({ auth: "operator", body: CompleteServiceTaskRequestSchema, handler: async (input, ctx) => {
  await completeServiceTask(ctx, routeId(ctx.params.id), input.note);
  return new Response(null, { status: 204 });
} });
