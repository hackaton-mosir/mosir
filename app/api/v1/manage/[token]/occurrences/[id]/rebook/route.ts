import { RebookRequestSchema } from "@/src/contracts/api";
import { rebookReservation } from "@/src/server/manage";
import { route } from "@/src/server/http";

export const POST = route({ auth: "manage-token", body: RebookRequestSchema,
  handler: (input, ctx) => rebookReservation(ctx, ctx.params.token, ctx.params.id, input.start) });
