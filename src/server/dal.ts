import "server-only";
import { cookies } from "next/headers";
import { DomainError } from "@/src/core/errors";
import { decodeSession, resolveStaffSession, type Session } from "./session";

/** Pages must call this inside Suspense; cookies() is a Next 16 request-time API. */
export async function getSessionUser(): Promise<Session | null> {
  return resolveStaffSession(decodeSession((await cookies()).get("session")?.value));
}
export async function requireSessionUser(roles?: readonly Session["role"][]): Promise<Session> {
  const session = await getSessionUser();
  if (!session) throw new DomainError("unauthorized");
  if (roles && !roles.includes(session.role)) throw new DomainError("forbidden");
  return session;
}
