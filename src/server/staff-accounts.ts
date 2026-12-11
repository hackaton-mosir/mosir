import { createHmac } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { Ctx } from "@/src/core/ctx";
import { getEnv } from "@/src/core/env";
import { DomainError } from "@/src/core/errors";
import { newId } from "@/src/core/ids";
import { lockKeys } from "@/src/core/locks";
import { logger } from "@/src/core/logger";
import { staffUser, staffToken, school, recoveryLimit } from "@/src/db/schema";
import { InviteStaff, StaffAssignment, type InviteStaffInput, type StaffAssignmentInput } from "@/src/contracts/staff";
import { sendStaffMail } from "@/src/modules/notify";
import { hashPassword, passwordPolicy } from "./password";
import { consumeStaffToken, issueStaffToken } from "./staff-tokens";
import { encodeSession } from "./session";

function invalid(message: string): never { throw new DomainError("validation_failed", { formErrors: [message] }); }
async function validSchool(ctx: Ctx, schoolId: string | null) {
  if (schoolId && !(await ctx.tx.select({ id: school.id }).from(school).where(eq(school.id, schoolId))).length) invalid("Wybierz istniejącą szkołę.");
}
export async function listStaff(ctx: Ctx) {
  return { items: await ctx.tx.select({ id: staffUser.id, email: staffUser.email, name: staffUser.name, role: staffUser.role,
    schoolId: staffUser.schoolId, disabledAt: staffUser.disabledAt, hasPassword: sql<boolean>`${staffUser.passwordHash} IS NOT NULL` })
    .from(staffUser).orderBy(staffUser.name), schools: await ctx.tx.select().from(school).orderBy(school.name) };
}
/** Used by both operator HTTP and bootstrap CLI. CLI prints the link instead of sending it. */
export async function inviteStaff(ctx: Ctx, raw: InviteStaffInput, options: { sendMail?: boolean } = {}) {
  const input = InviteStaff.parse(raw);
  await lockKeys(ctx, ["staff-management"]);
  await validSchool(ctx, input.schoolId);
  if ((await ctx.tx.select({ id: staffUser.id }).from(staffUser).where(eq(staffUser.email, input.email))).length) invalid("Konto z tym adresem już istnieje.");
  const id = newId();
  await ctx.tx.insert(staffUser).values({ id, ...input, createdAt: ctx.now });
  const issued = await issueStaffToken(ctx, id, "invite", ctx.actor.kind === "staff" ? ctx.actor.id : undefined);
  if (options.sendMail !== false) await sendStaffMail(ctx, input.email, issued.token, issued.id, "invite");
  await ctx.emit("staff.invited", { staffUserId: id }, { subjectId: id });
  return { ...issued, staffUserId: id };
}
export async function resendInvite(ctx: Ctx, id: string) {
  await lockKeys(ctx, ["staff-management"]);
  const [account] = await ctx.tx.select().from(staffUser).where(eq(staffUser.id, id)).for("update");
  if (!account || account.disabledAt) throw new DomainError("not_found");
  if (account.passwordHash) invalid("To konto ma już hasło. Użyj formularza resetu hasła.");
  const issued = await issueStaffToken(ctx, id, "invite", ctx.actor.id);
  await sendStaffMail(ctx, account.email, issued.token, issued.id, "invite");
  await ctx.emit("staff.invite_resent", { staffUserId: id }, { subjectId: id });
}
export async function updateStaff(ctx: Ctx, id: string, change: StaffAssignmentInput | { disabled: boolean }) {
  // Shared lock protects the last operator even if two operators demote each other at once.
  await lockKeys(ctx, ["staff-management"]);
  const [account] = await ctx.tx.select().from(staffUser).where(eq(staffUser.id, id)).for("update");
  if (!account) throw new DomainError("not_found");
  const disabling = "disabled" in change && change.disabled;
  if (disabling && id === ctx.actor.id) invalid("Nie możesz wyłączyć własnego konta.");
  const removingOperator = account.role === "operator" && !account.disabledAt && (disabling || ("role" in change && change.role !== "operator"));
  if (removingOperator) {
    const operators = await ctx.tx.select({ id: staffUser.id }).from(staffUser).where(and(eq(staffUser.role, "operator"), isNull(staffUser.disabledAt)));
    if (operators.length <= 1) invalid("Musi pozostać co najmniej jeden aktywny operator.");
  }
  if ("role" in change) { StaffAssignment.parse(change); await validSchool(ctx, change.schoolId); }
  await ctx.tx.update(staffUser).set({ ...("disabled" in change ? { disabledAt: change.disabled ? ctx.now : null } : change),
    sessionVersion: sql`${staffUser.sessionVersion} + 1` }).where(eq(staffUser.id, id));
  // Neither re-enabling an account nor changing its school resurrects an old password link.
  await ctx.tx.update(staffToken).set({ usedAt: ctx.now }).where(and(eq(staffToken.staffUserId, id), isNull(staffToken.usedAt)));
  await ctx.emit("disabled" in change ? (change.disabled ? "staff.disabled" : "staff.enabled") : "staff.assignment_changed",
    { staffUserId: id }, { subjectId: id });
}
export async function setStaffPassword(ctx: Ctx, token: string, password: string) {
  const policy = passwordPolicy(password);
  if (policy) throw new DomainError("validation_failed", { fieldErrors: { password: [policy] } });
  const { account } = await consumeStaffToken(ctx, token);
  const passwordHash = await hashPassword(password);
  const [updated] = await ctx.tx.update(staffUser).set({ passwordHash, sessionVersion: sql`${staffUser.sessionVersion} + 1`,
    failedLogins: 0, lockedUntil: null, lastLoginAt: ctx.now }).where(eq(staffUser.id, account.id)).returning();
  await ctx.tx.update(staffToken).set({ usedAt: ctx.now }).where(and(eq(staffToken.staffUserId, account.id), isNull(staffToken.usedAt)));
  await ctx.emit("staff.password_set", { staffUserId: account.id }, { subjectId: account.id });
  return encodeSession({ userId: updated.id, sv: updated.sessionVersion });
}
/** Durable per-email hourly window. Unknown and disabled accounts use exactly the same bucket. */
export async function requestStaffReset(ctx: Ctx, email: string) {
  const key = `staff-reset:${createHmac("sha256", getEnv().TOKEN_PEPPER).update(email).digest("hex")}`;
  await lockKeys(ctx, [key]);
  const [bucket] = await ctx.tx.select().from(recoveryLimit).where(eq(recoveryLimit.key, key));
  const current = bucket && bucket.expiresAt > ctx.now ? bucket : null;
  if (current && current.count >= 3) return;
  await ctx.tx.insert(recoveryLimit).values({ key, count: 1, expiresAt: new Date(+ctx.now + 60 * 60_000) })
    .onConflictDoUpdate({ target: recoveryLimit.key, set: { count: (current?.count ?? 0) + 1,
      expiresAt: current?.expiresAt ?? new Date(+ctx.now + 60 * 60_000) } });
  const [account] = await ctx.tx.select().from(staffUser).where(eq(staffUser.email, email)).for("update");
  if (!account || account.disabledAt) return;
  const issued = await issueStaffToken(ctx, account.id, "reset");
  // Transport failure must not disclose whether the address exists. Keep the durable limit.
  try { await sendStaffMail(ctx, account.email, issued.token, issued.id, "reset"); }
  catch { logger.error("staff reset delivery failed", { staffUserId: account.id }); }
  await ctx.emit("staff.password_reset_requested", { staffUserId: account.id }, { subjectId: account.id });
}
