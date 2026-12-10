import type { Ctx } from "@/src/core/ctx";
import type { MailKind } from "./templates";

export type EnqueueOptions = { occurrenceIds?: string[]; runAt?: Date; occurrenceStart?: string; key?: string };

/** Dedupe key of a reservation mail; also the provider idempotency key, so a retried job never sends twice. */
export const mailKey = (kind: MailKind, reservationId: string, key?: string) => `mail:${kind}:${reservationId}${key ? `:${key}` : ""}`;

/** Mail is always rendered and sent by the `notify.send` job after commit; the payload never holds a PIN or token. */
export async function enqueueMail(ctx: Ctx, kind: MailKind, reservationId: string, opts: EnqueueOptions = {}): Promise<void> {
  await ctx.schedule({ type: "notify.send", payload: { kind, reservationId,
    ...(opts.occurrenceIds ? { occurrenceIds: opts.occurrenceIds } : {}), ...(opts.occurrenceStart ? { occurrenceStart: opts.occurrenceStart } : {}),
    ...(opts.key ? { key: opts.key } : {}) },
  runAt: opts.runAt ?? ctx.now, dedupeKey: mailKey(kind, reservationId, opts.key) });
}
