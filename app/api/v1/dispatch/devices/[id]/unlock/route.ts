import { route } from "@/src/server/http";
import { routeId } from "@/src/server/dispatch-routes";
import { UnlockRequestSchema } from "@/src/contracts/api";
import { remoteUnlock } from "@/src/modules/access";
export const POST = route({ auth: "operator", body: UnlockRequestSchema, handler: async (input, ctx) => {
  await remoteUnlock(ctx, routeId(ctx.params.id), input.reason, ctx.session!.userId);
  return new Response(null, { status: 204 });
} });
