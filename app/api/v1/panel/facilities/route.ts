import { route } from "@/src/server/http";
import { panelFacilities } from "@/src/server/panel";

export const GET = route({ auth: "staff", handler: (_input, ctx) => panelFacilities(ctx, ctx.session) });
