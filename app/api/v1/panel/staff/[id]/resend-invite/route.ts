import { routeId } from "@/src/server/dispatch-routes";
import { route } from "@/src/server/http";
import { resendInvite } from "@/src/server/staff-accounts";
export const POST = route({ auth: { permission: "staff.manage" }, handler: async (_input, ctx) => {
  await resendInvite(ctx, routeId(ctx.params.id)); return {};
} });
