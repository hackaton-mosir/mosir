import { StaffCancelRequestSchema } from "@/src/contracts/api";
import { route } from "@/src/server/http";
import { staffCancellation } from "@/src/server/panel";

export const POST = route({ auth: "staff", body: StaffCancelRequestSchema,
  handler: (input, ctx) => staffCancellation(ctx, ctx.params.id, input, ctx.session) });
