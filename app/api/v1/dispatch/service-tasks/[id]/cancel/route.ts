import { route } from "@/src/server/http";
import { routeId } from "@/src/server/dispatch-routes";
import { CancelServiceTaskRequestSchema } from "@/src/contracts/api";
import { cancelServiceTask } from "@/src/modules/dispatch";
export const POST = route({ auth: "operator", body: CancelServiceTaskRequestSchema, handler: async (input, ctx) => {
  await cancelServiceTask(ctx, routeId(ctx.params.id), input.reason);
  return new Response(null, { status: 204 });
} });
