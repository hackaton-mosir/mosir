import { z } from "zod";
import { DomainError } from "@/src/core/errors";
import { route, clientIp, rateLimit } from "@/src/server/http";
import { setStaffPassword } from "@/src/server/staff-accounts";
import { sessionCookie } from "@/src/server/session";
export const POST = route({ auth: "public", body: z.object({ token: z.string().regex(/^[\w-]{43}$/), password: z.string().max(256) }).strict(),
  handler: async ({ token, password }, ctx) => {
    const origin = ctx.request.headers.get("origin");
    if ((!origin && process.env.NODE_ENV !== "test") || (origin && origin !== new URL(ctx.request.url).origin)) throw new DomainError("forbidden");
    rateLimit(`staff-password:${clientIp(ctx.request)}`, 15, 60_000);
    const cookie = await setStaffPassword(ctx, token, password);
    return Response.json({ ok: true }, { headers: { "set-cookie": sessionCookie(ctx.request, cookie) } });
  } });
