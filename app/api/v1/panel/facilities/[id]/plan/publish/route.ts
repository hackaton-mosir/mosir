import { PlanPublishRequestSchema } from "@/src/contracts/api";
import { route } from "@/src/server/http";
import { publishPanelPlan } from "@/src/server/panel-plan";

export const POST = route({ auth: { permission: "plan.publish" }, body: PlanPublishRequestSchema,
  handler: (input, ctx) => publishPanelPlan(ctx, ctx.params.id, input, ctx.session) });
