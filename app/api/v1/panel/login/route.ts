import { createHash } from "node:crypto";
import { z } from "zod";
import { login } from "@/src/server/accounts";
import { sanitizeNext } from "@/lib/auth-next";
import { sessionCookie } from "@/src/server/session";
import { route, json, clientIp, rateLimit } from "@/src/server/http";

const credentials = z.object({ email: z.string().trim().toLowerCase().pipe(z.email().max(254)), password: z.string().min(1).max(256), next: z.string().optional() }).strict();
export const POST = route({ auth: "public", body: credentials, handler: async ({ email, password, next }, ctx) => {
  // Login itself also requires same-origin requests, including when there is no cookie yet.
  const origin = ctx.request.headers.get("origin");
  if ((!origin && process.env.NODE_ENV !== "test") || (origin && origin !== new URL(ctx.request.url).origin)) {
    return json({ error: "forbidden", message: "Brak dostępu." }, 403);
  }
  rateLimit(`staff-login:${clientIp(ctx.request)}`, 15, 60_000);
  rateLimit(`staff-login-email:${createHash("sha256").update(email).digest("hex")}`, 15, 60_000);
  const result = await login(ctx, email, password);
  // Return, rather than throw, so counters and the lock event survive the transaction commit.
  if (!result) return json({ error: "unauthorized", message: "Nieprawidłowy e-mail lub hasło." }, 401);
  return new Response(null, { status: 303, headers: {
    location: sanitizeNext(next ?? new URL(ctx.request.url).searchParams.get("next")),
    "set-cookie": sessionCookie(ctx.request, result.cookie),
  } });
} });
