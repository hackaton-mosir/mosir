import { route } from "@/src/server/http";
import { gatewaySessionView } from "@/src/server/dispatch-routes";
export const GET = route({ auth: "dev", handler: (_input, ctx) => gatewaySessionView(ctx, ctx.params.sessionId) });
