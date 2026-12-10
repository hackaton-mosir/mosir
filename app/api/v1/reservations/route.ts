import { CreateReservationRequestSchema } from "@/src/contracts/api";
import { route, json } from "@/src/server/http";
import { createReservation } from "@/src/server/public";

export const POST = route({ auth: "public", body: CreateReservationRequestSchema, transaction: false,
  handler: async (input, ctx) => json(await createReservation(ctx.req, input), 201) });
