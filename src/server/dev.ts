import { and, count, desc, eq, gt } from "drizzle-orm";
import { db, type DbExecutor, type Db } from "@/src/core/db";
import { now, wallNowMs } from "@/src/core/clock";
import { getEnv } from "@/src/core/env";
import { DomainError } from "@/src/core/errors";
import { truncateAll } from "@/src/db/truncate";
import { runSeed } from "@/src/db/seed";
import { job, facility, engineClock } from "@/src/db/schema/core";
import { reservation } from "@/src/db/schema/booking";
import { credentialAssignment } from "@/src/db/schema/access";
import { devMailbox } from "@/src/db/schema/notify";
// Server adapters may use pure domain helpers; app routes only import this facade.
import { shortCode } from "@/src/modules/booking/domain/shortCode";
export { setClock, advance } from "@/src/core/clock";

export const DEMO_NOW = "2026-12-15T16:00:00.000Z";
export async function clockView(database: DbExecutor = db) {
  const current = await now(database);
  const [offset] = await database.select({ offsetMs: engineClock.offsetMs }).from(engineClock).where(eq(engineClock.id, 1));
  return { now: current.toISOString(), offsetMinutes: (offset?.offsetMs ?? 0) / 60_000 };
}
/** Reset bypasses forward-only setClock intentionally; the old world was truncated. */
export async function resetDemo(database: Db = db): Promise<{ now: string }> {
  if (getEnv().DEV_MODULES !== "1") throw new DomainError("not_found");
  await truncateAll(database);
  await runSeed(database);
  await database.insert(engineClock).values({ id: 1, offsetMs: new Date(DEMO_NOW).getTime() - wallNowMs() })
    .onConflictDoUpdate({ target: engineClock.id, set: { offsetMs: new Date(DEMO_NOW).getTime() - wallNowMs() } });
  return { now: DEMO_NOW };
}
export async function devState(database: DbExecutor = db) {
  const current = await now(database);
  // DbExecutor may be a transaction: pg@9 disallows concurrent queries on its one connection.
  const pendingJobs = await database.select({ id: job.id, type: job.type, runAt: job.runAt, attempts: job.attempts }).from(job).where(eq(job.status, "pending")).orderBy(job.runAt, job.id);
  const holds = await database.select({ id: reservation.id, facilitySlug: facility.slug, holdExpiresAt: reservation.holdExpiresAt })
      .from(reservation).innerJoin(facility, eq(facility.id, reservation.facilityId))
      .where(and(eq(reservation.status, "held"), gt(reservation.holdExpiresAt, current))).orderBy(reservation.holdExpiresAt);
  const assignments = await database.select({ value: count() }).from(credentialAssignment).where(eq(credentialAssignment.status, "to_install"));
  const failed = await database.select({ value: count() }).from(job).where(eq(job.status, "failed"));
  return { pendingJobs: pendingJobs.map((item) => ({ ...item, runAt: item.runAt.toISOString() })),
    activeHolds: holds.map((item) => ({ shortCode: shortCode(item.id), facilitySlug: item.facilitySlug, holdExpiresAt: item.holdExpiresAt!.toISOString() })),
    assignmentsToInstall: assignments[0].value, failedJobs: failed[0].value };
}
export async function mailbox(database: DbExecutor = db) {
  const messages = await database.select({ id: devMailbox.id, to: devMailbox.to, subject: devMailbox.subject,
    body: devMailbox.body, sentAt: devMailbox.sentAt }).from(devMailbox).orderBy(desc(devMailbox.sentAt), desc(devMailbox.id));
  return { messages: messages.map((message) => ({ ...message, sentAt: message.sentAt.toISOString() })) };
}
