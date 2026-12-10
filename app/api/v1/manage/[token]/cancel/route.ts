import { CancelRequestSchema } from "@/src/contracts/api";
import { cancel } from "@/src/modules/booking";
import { route } from "@/src/server/http";

export const POST = route({ auth: "manage-token", body: CancelRequestSchema,
  handler: (input, ctx) => cancel(ctx, ctx.params.token, input.occurrenceIds) });
