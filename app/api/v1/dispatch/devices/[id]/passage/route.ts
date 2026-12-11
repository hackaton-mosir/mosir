import { route } from "@/src/server/http";
import { routeId } from "@/src/server/dispatch-routes";
import { PassageRequestSchema } from "@/src/contracts/api";
import { setPassageMode } from "@/src/modules/access";
export const POST = route({ auth: "operator", body: PassageRequestSchema, handler: async (input, ctx) => {
  await setPassageMode(ctx, routeId(ctx.params.id), input.until ? new Date(input.until) : null, input.reason);
  return new Response(null, { status: 204 });
} });
