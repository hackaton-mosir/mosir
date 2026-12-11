import { PlanFlowRequestSchema } from "@/src/contracts/api";
import { route } from "@/src/server/http";
import { panelPlanFlow } from "@/src/server/plan-flow";

export const POST = route({ auth: "staff", body: PlanFlowRequestSchema,
  handler: (input, ctx) => panelPlanFlow(ctx, ctx.params.id, input, ctx.session) });
