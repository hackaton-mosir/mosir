import { createHmac } from "node:crypto";
import { and, eq, like, lte, or } from "drizzle-orm";
import type { Ctx } from "@/src/core/ctx";
import { wallNow } from "@/src/core/clock";
import { getEnv } from "@/src/core/env";
import { newId } from "@/src/core/ids";
import { lockKeys } from "@/src/core/locks";
import { recoveryLimit } from "@/src/db/schema/recovery";
import { recoveryEmailHash } from "@/src/modules/booking";

/** Durable fixed windows, serialized across app instances. Limited requests stay neutral (202). */
export async function requestReservationLinks(ctx: Ctx, email: string, ip: string): Promise<void> {
  const emailHash = recoveryEmailHash(email);
  const ipHash = createHmac("sha256", getEnv().TOKEN_PEPPER).update(`recovery:ip:${ip}`).digest("hex");
  const buckets = [{ key: `email:${emailHash}`, max: 5 }, { key: `ip:${ipHash}`, max: 20 }];
  await lockKeys(ctx, buckets.map((b) => `recovery-limit:${b.key}`));
  const now = wallNow();
  await ctx.tx.delete(recoveryLimit).where(and(lte(recoveryLimit.expiresAt, now),
    or(like(recoveryLimit.key, "email:%"), like(recoveryLimit.key, "ip:%"))));
  let allowed = true;
  for (const bucket of buckets) {
    const [existing] = await ctx.tx.select().from(recoveryLimit).where(eq(recoveryLimit.key, bucket.key));
    if (existing && existing.count >= bucket.max) { allowed = false; continue; }
    await ctx.tx.insert(recoveryLimit).values({ key: bucket.key, count: 1, expiresAt: new Date(+now + 60 * 60_000) })
      .onConflictDoUpdate({ target: recoveryLimit.key, set: { count: (existing?.count ?? 0) + 1 } });
  }
  if (!allowed) return;
  const requestId = newId();
  // Enqueue equally for known and unknown e-mails. Resolve bookings only in the worker.
  await ctx.schedule({ type: "notify.reservation_links", payload: { emailHash, requestId }, runAt: ctx.now,
    dedupeKey: `recovery:${requestId}` });
}
