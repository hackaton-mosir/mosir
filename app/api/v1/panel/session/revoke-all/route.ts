import { revokeAll } from "@/src/server/accounts";
import { route, json } from "@/src/server/http";
import { sessionCookie } from "@/src/server/session";

export const POST = route({ auth: "staff", handler: async (_input, ctx) => {
  await revokeAll(ctx, ctx.session!.userId);
  const response = await json({});
  response.headers.set("set-cookie", sessionCookie(ctx.request, "", 0));
  return response;
} });
