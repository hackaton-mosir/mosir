import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { getEnv } from "@/src/core/env";
import { DomainError } from "@/src/core/errors";
import { wallNowMs } from "@/src/core/clock";

const SessionSchema = z.object({
  userId: z.uuid(), role: z.enum(["operator", "school_admin"]),
  schoolId: z.uuid().nullable(), exp: z.number().int().positive(),
}).strict();
export type Session = z.infer<typeof SessionSchema>;
export type SessionUser = Omit<Session, "exp">;
export const SESSION_MAX_AGE = 12 * 60 * 60;
type CookieRequest = Request & { cookies?: { get(name: string): { value: string } | undefined } };

function signature(payload: string): Buffer {
  return createHmac("sha256", getEnv().SESSION_SECRET).update(payload).digest();
}
export function encodeSession(user: SessionUser): string {
  const session = SessionSchema.parse({ ...user, exp: Math.floor(wallNowMs() / 1000) + SESSION_MAX_AGE });
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  return `${payload}.${signature(payload).toString("base64url")}`;
}
export function decodeSession(value: string | undefined): Session | null {
  if (!value || value.length > 2048) return null;
  const parts = value.split(".");
  if (parts.length !== 2 || !parts.every((part) => /^[\w-]+$/.test(part))) return null;
  const [payload, mac] = parts;
  const supplied = Buffer.from(mac, "base64url");
  const expected = signature(payload);
  if (supplied.toString("base64url") !== mac || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
  try {
    const parsed = SessionSchema.safeParse(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")));
    return parsed.success && parsed.data.exp > Math.floor(wallNowMs() / 1000) ? parsed.data : null;
  } catch { return null; }
}
/** NextRequest cookies in production; Cookie header fallback keeps native Request tests possible. */
export function readSession(req: CookieRequest): Session | null {
  const cookie = req.cookies?.get("session")?.value ?? req.headers.get("cookie")
    ?.split(";").map((part) => part.trim()).find((part) => part.startsWith("session="))?.slice(8);
  return decodeSession(cookie);
}
export function requireStaff(req: Request, roles?: readonly Session["role"][]): Session {
  const session = readSession(req);
  if (!session) throw new DomainError("unauthorized");
  if (roles && !roles.includes(session.role)) throw new DomainError("forbidden");
  return session;
}
export function sessionCookie(req: Request, value: string, maxAge = SESSION_MAX_AGE): string {
  const hostname = new URL(req.url).hostname;
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
  return `session=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${local ? "" : "; Secure"}`;
}
