import { route } from "@/src/server/http";
import { manageIncidents } from "@/src/modules/incidents";
export const GET = route({ auth: "manage-token", handler: (_input, ctx) => manageIncidents(ctx, ctx.params.token) });
