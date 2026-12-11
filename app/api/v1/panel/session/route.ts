import { route, json, clientIp, rateLimit } from "@/src/server/http";
import { loginAccount } from "@/src/server/accounts";
import { sessionCookie } from "@/src/server/session";
import { CreateSessionRequestSchema } from "@/src/server/dev-contracts";

export const POST = route({ auth: "dev", body: CreateSessionRequestSchema, handler: async ({ userId }, ctx) => {
  rateLimit(`login:${clientIp(ctx.request)}`, 20, 60_000);
  const { user, cookie } = await loginAccount(ctx.tx, userId);
  const response = await json({ user });
  response.headers.set("set-cookie", sessionCookie(ctx.request, cookie));
  return response;
} });
export const DELETE = route({ auth: "public", transaction: false, handler: async (_input, ctx) => {
  const response = await json({});
  response.headers.set("set-cookie", sessionCookie(ctx.request, "", 0));
  return response;
} });
export const GET = route({ auth: "staff", handler: (_input, ctx) => ({ user: { userId: ctx.session!.userId, role: ctx.session!.role } }) });
