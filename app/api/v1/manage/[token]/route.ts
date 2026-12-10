import { manageView } from "@/src/modules/booking";
import { route } from "@/src/server/http";

export const GET = route({ auth: "manage-token", handler: (_input, ctx) => manageView(ctx, ctx.params.token) });
