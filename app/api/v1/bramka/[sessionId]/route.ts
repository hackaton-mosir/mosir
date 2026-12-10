import { checkoutId } from "@/src/server/checkout";
import { route } from "@/src/server/http";
import { gatewaySessionView } from "@/src/server/dispatch-routes";
export const GET = route({ auth: "public", handler: (_input, ctx) => gatewaySessionView(ctx, checkoutId(ctx.params.sessionId)) });
