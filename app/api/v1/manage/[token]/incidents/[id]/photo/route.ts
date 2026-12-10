import { route } from "@/src/server/http";
import { customerDamagePhoto } from "@/src/server/incidents";
export const GET = route({ auth: "manage-token", handler: (_input, ctx) => customerDamagePhoto(ctx, ctx.params.token, ctx.params.id) });
