import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db, type DbExecutor } from "@/src/core/db";
import { staffUser } from "@/src/db/schema/core";
import { getEnv } from "@/src/core/env";
import { DomainError } from "@/src/core/errors";
import { wallNowMs } from "@/src/core/clock";

const SessionSchema = z.object({
  userId: z.uuid(), sv: z.number().int().positive(), exp: z.number().int().positive(),
}).strict();
export type SessionPayload = z.infer<typeof SessionSchema>;
export type Session = SessionPayload & { role: "operator" | "school_admin"; schoolId: string | null };
export type SessionUser = Omit<Session, "exp">;
export const SESSION_MAX_AGE = 12 * 60 * 60;
type CookieRequest = Request & { cookies?: { get(name: string): { value: string } | undefined } };

function signature(payload: string, secret = getEnv().SESSION_SECRET): Buffer {
  return createHmac("sha256", secret).update(payload).digest();
}
export function encodeSession(user: Pick<SessionPayload, "userId" | "sv">): string {
  const session = SessionSchema.parse({ userId: user.userId, sv: user.sv, exp: Math.floor(wallNowMs() / 1000) + SESSION_MAX_AGE });
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  return `${payload}.${signature(payload).toString("base64url")}`;
}
export function decodeSession(value: string | undefined): SessionPayload | null {
  if (!value || value.length > 2048) return null;
  const parts = value.split(".");
  if (parts.length !== 2 || !parts.every((part) => /^[\w-]+$/.test(part))) return null;
  const [payload, mac] = parts;
  const supplied = Buffer.from(mac, "base64url");
  const secrets = [getEnv().SESSION_SECRET, getEnv().SESSION_SECRET_PREVIOUS].filter((v): v is string => !!v);
  if (supplied.toString("base64url") !== mac || !secrets.some((secret) => {
    const expected = signature(payload, secret);
    return supplied.length === expected.length && timingSafeEqual(supplied, expected);
  })) return null;
  try {
    const parsed = SessionSchema.safeParse(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")));
    return parsed.success && parsed.data.exp > Math.floor(wallNowMs() / 1000) ? parsed.data : null;
  } catch { return null; }
}
/** NextRequest cookies in production; Cookie header fallback keeps native Request tests possible. */
export function readSession(req: CookieRequest): SessionPayload | null {
  const cookie = req.cookies?.get("session")?.value ?? req.headers.get("cookie")
    ?.split(";").map((part) => part.trim()).find((part) => part.startsWith("session="))?.slice(8);
  return decodeSession(cookie);
}
/** Resolve current privileges by PK on every request; signed payloads contain no role or school. */
export async function resolveStaffSession(payload: SessionPayload | null, database: DbExecutor = db): Promise<Session | null> {
  if (!payload) return null;
  const [account] = await database.select({ role: staffUser.role, schoolId: staffUser.schoolId,
    sessionVersion: staffUser.sessionVersion, disabledAt: staffUser.disabledAt }).from(staffUser).where(eq(staffUser.id, payload.userId));
  if (!account || account.disabledAt || account.sessionVersion !== payload.sv) return null;
  return { ...payload, role: account.role, schoolId: account.schoolId };
}
export async function requireStaff(req: Request, roles?: readonly Session["role"][]): Promise<Session> {
  const session = await resolveStaffSession(readSession(req));
  if (!session) throw new DomainError("unauthorized");
  if (roles && !roles.includes(session.role)) throw new DomainError("forbidden");
  return session;
}
export function sessionCookie(req: Request, value: string, maxAge = SESSION_MAX_AGE): string {
  const hostname = new URL(req.url).hostname;
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
  return `session=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${local ? "" : "; Secure"}`;
}
