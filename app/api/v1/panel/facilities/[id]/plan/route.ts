import { route } from "@/src/server/http";
import { panelPlan } from "@/src/server/panel-plan";

export const GET = route({ auth: "staff", handler: (_input, ctx) => panelPlan(ctx, ctx.params.id, ctx.session) });
