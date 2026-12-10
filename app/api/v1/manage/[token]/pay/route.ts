import { PayRequestSchema } from "@/src/contracts/api";
import { route } from "@/src/server/http";
import { payReservation } from "@/src/server/manage";

export const POST = route({ auth: "manage-token", body: PayRequestSchema, transaction: false,
  handler: (_input, ctx) => payReservation(ctx.req, ctx.params.token) });
