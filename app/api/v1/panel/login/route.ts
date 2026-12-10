import { z } from "zod";
import { createHash, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { staffUser } from "@/src/db/schema";
import { DomainError } from "@/src/core/errors";
import { loginAccount } from "@/src/server/accounts";
import { sessionCookie } from "@/src/server/session";
import { route, json, clientIp, rateLimit } from "@/src/server/http";

const credentials = z.object({ email: z.email().max(254), password: z.string().min(1).max(256) });
export const POST = route({ auth: "public", body: credentials, handler: async ({ email, password }, ctx) => {
  rateLimit(`staff-login:${clientIp(ctx.request)}`, 15, 60_000);
  const keys: Record<string, string> = JSON.parse(process.env.STAFF_ACCESS_KEYS ?? "{}");
  const expected = Object.hasOwn(keys, email) ? keys[email] : undefined;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  if (!expected || !timingSafeEqual(digest(expected), digest(password))) throw new DomainError("unauthorized");
  const [account] = await ctx.tx.select({ id: staffUser.id }).from(staffUser).where(eq(staffUser.email, email));
  if (!account) throw new DomainError("unauthorized");
  const { user, cookie } = await loginAccount(ctx.tx, account.id);
  const response = await json({ user });
  response.headers.set("set-cookie", sessionCookie(ctx.request, cookie));
  return response;
} });
