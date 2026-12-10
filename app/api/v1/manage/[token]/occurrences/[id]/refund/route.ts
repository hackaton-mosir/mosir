import { RefundRequestSchema } from "@/src/contracts/api";
import { refundReservationOccurrence } from "@/src/server/manage";
import { route } from "@/src/server/http";

export const POST = route({ auth: "manage-token", body: RefundRequestSchema,
  handler: (_input, ctx) => refundReservationOccurrence(ctx, ctx.params.token, ctx.params.id) });
