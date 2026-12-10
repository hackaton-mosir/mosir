import { eq } from "drizzle-orm";
import type { DbExecutor } from "@/src/core/db";
import { DomainError } from "@/src/core/errors";
import { staffUser, school } from "@/src/db/schema/core";
import { encodeSession, type SessionUser } from "./session";

export async function listAccounts(database: DbExecutor) {
  const rows = await database.select({ id: staffUser.id, name: staffUser.name, role: staffUser.role, schoolName: school.name })
    .from(staffUser).leftJoin(school, eq(staffUser.schoolId, school.id)).orderBy(staffUser.name);
  return { accounts: rows.map(({ schoolName, ...row }) => ({ ...row, ...(schoolName ? { schoolName } : {}) })) };
}
export async function loginAccount(database: DbExecutor, userId: string): Promise<{ user: SessionUser; cookie: string }> {
  const [account] = await database.select({ userId: staffUser.id, role: staffUser.role, schoolId: staffUser.schoolId })
    .from(staffUser).where(eq(staffUser.id, userId));
  if (!account) throw new DomainError("not_found");
  return { user: account, cookie: encodeSession(account) };
}
