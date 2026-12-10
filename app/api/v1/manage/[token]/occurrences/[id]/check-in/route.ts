import { route } from "@/src/server/http";
import { confirmCondition } from "@/src/server/incidents";
export const POST = route({ auth: "manage-token", handler: (_input, ctx) => confirmCondition(ctx, ctx.req, ctx.params.token, ctx.params.id) });
