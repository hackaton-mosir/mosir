import { route } from "@/src/server/http";
import { uploadDamage } from "@/src/server/incidents";
export const POST = route({ auth: "manage-token", handler: (_input, ctx) => uploadDamage(ctx, ctx.req, ctx.params.token, ctx.params.id) });
