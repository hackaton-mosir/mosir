import { PlanCheckRequestSchema } from "@/src/contracts/api";
import { route } from "@/src/server/http";
import { checkPanelPlan } from "@/src/server/panel-plan";

export const POST = route({ auth: { permission: "plan.validate" }, body: PlanCheckRequestSchema,
  handler: (input, ctx) => checkPanelPlan(ctx, ctx.params.id, input.yaml, ctx.session) });
