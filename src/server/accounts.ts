import { eq, isNull, sql } from "drizzle-orm";
import type { DbExecutor } from "@/src/core/db";
import type { Ctx } from "@/src/core/ctx";
import { DomainError } from "@/src/core/errors";
import { staffUser, school } from "@/src/db/schema/core";
import { encodeSession, type SessionUser } from "./session";
import { DUMMY_HASH, verifyPassword } from "./password";

export async function listAccounts(database: DbExecutor) {
  const rows = await database.select({ id: staffUser.id, name: staffUser.name, role: staffUser.role, schoolName: school.name })
    .from(staffUser).leftJoin(school, eq(staffUser.schoolId, school.id)).where(isNull(staffUser.disabledAt)).orderBy(staffUser.name);
  return { accounts: rows.map(({ schoolName, ...row }) => ({ ...row, ...(schoolName ? { schoolName } : {}) })) };
}
export async function loginAccount(database: DbExecutor, userId: string): Promise<{ user: SessionUser; cookie: string }> {
  const [account] = await database.select({ userId: staffUser.id, role: staffUser.role, schoolId: staffUser.schoolId,
    sv: staffUser.sessionVersion, disabledAt: staffUser.disabledAt }).from(staffUser).where(eq(staffUser.id, userId));
  if (!account || account.disabledAt) throw new DomainError("not_found");
  const user = { userId: account.userId, role: account.role, schoolId: account.schoolId, sv: account.sv };
  return { user, cookie: encodeSession(user) };
}
/** Caller must commit failures too: throwing 401 inside this transaction would undo the lockout. */
export async function login(ctx: Ctx, email: string, password: string): Promise<{ user: SessionUser; cookie: string } | null> {
  // Row lock serializes failures, success and concurrent account edits across server instances.
  const [account] = await ctx.tx.select().from(staffUser).where(eq(staffUser.email, email.trim().toLowerCase())).for("update");
  const correct = await verifyPassword(password, account?.passwordHash ?? DUMMY_HASH);
  if (!account || account.disabledAt || !account.passwordHash || (account.lockedUntil && account.lockedUntil > ctx.now)) return null;
  if (!correct) {
    const failures = (account.lockedUntil && account.lockedUntil <= ctx.now ? 0 : account.failedLogins) + 1;
    await ctx.tx.update(staffUser).set({ failedLogins: failures,
      lockedUntil: failures >= 5 ? new Date(+ctx.now + 15 * 60_000) : null }).where(eq(staffUser.id, account.id));
    if (failures === 5) await ctx.emit("staff.login_locked", { staffUserId: account.id }, { subjectId: account.id });
    return null;
  }
  await ctx.tx.update(staffUser).set({ failedLogins: 0, lockedUntil: null, lastLoginAt: ctx.now }).where(eq(staffUser.id, account.id));
  await ctx.emit("staff.logged_in", { staffUserId: account.id }, { subjectId: account.id });
  const user = { userId: account.id, role: account.role, schoolId: account.schoolId, sv: account.sessionVersion };
  return { user, cookie: encodeSession(user) };
}
export async function revokeAll(ctx: Ctx, userId: string): Promise<void> {
  await ctx.tx.update(staffUser).set({ sessionVersion: sql`${staffUser.sessionVersion} + 1` }).where(eq(staffUser.id, userId));
}
