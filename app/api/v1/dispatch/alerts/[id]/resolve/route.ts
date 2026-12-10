import { route } from "@/src/server/http";
import { routeId } from "@/src/server/dispatch-routes";
import { EmptyRequestSchema } from "@/src/contracts/api";
import { resolveAlert } from "@/src/modules/dispatch";
export const POST = route({ auth: "operator", body: EmptyRequestSchema, handler: async (_input, ctx) => {
  await resolveAlert(ctx, routeId(ctx.params.id), ctx.session!.userId);
  return new Response(null, { status: 204 });
} });
