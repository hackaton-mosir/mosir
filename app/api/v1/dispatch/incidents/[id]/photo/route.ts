import { route } from "@/src/server/http";
import { staffDamagePhoto } from "@/src/server/incidents";
export const GET = route({ auth: "staff", handler: (_input, ctx) => staffDamagePhoto(ctx, ctx.params.id, ctx.session) });
