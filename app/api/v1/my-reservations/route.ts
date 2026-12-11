import { z } from "zod";
import { route, clientIp } from "@/src/server/http";
import { requestReservationLinks } from "@/src/server/recovery";

export const POST = route({
  auth: "public",
  body: z.object({ email: z.string().trim().max(254).pipe(z.email()) }).strict(),
  handler: async ({ email }, ctx) => {
    await requestReservationLinks(ctx, email, clientIp(ctx.req));
    return Response.json({ message: "Jeśli mamy rezerwacje na ten adres, wyślemy linki do zarządzania rezerwacjami." }, { status: 202 });
  },
});
