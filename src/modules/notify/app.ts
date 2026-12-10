import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "@/src/core/ctx";
import type { EventHandler } from "@/src/core/events";
import { getEnv } from "@/src/core/env";
import { job } from "@/src/db/schema/core";
import { payment } from "@/src/db/schema/payments";
import { reservationContact, reservationTicket, getMailTransport, getManageTokenProvider } from "./providers";
import { renderMail, type MailKind } from "./templates";

const JobPayloadSchema = z.object({
  kind: z.enum(["manage-link", "ticket", "expired", "conflicted", "cancelled", "refunded", "reminder"]),
  reservationId: z.uuid(), manageToken: z.string().min(1).optional(),
  occurrenceIds: z.array(z.string()).optional(), occurrenceStart: z.string().optional(),
});

/** Called immediately after hold in the same transaction. No event ever receives this token. */
export async function rememberManageToken(ctx: Ctx, reservationId: string, manageToken: string): Promise<void> {
  await ctx.schedule({ type: "notify.send", payload: { kind: "manage-link", reservationId, manageToken }, runAt: ctx.now, dedupeKey: `mail:manage-link:${reservationId}` });
}
async function getManageToken(ctx: Ctx, reservationId: string): Promise<string | undefined> {
  const [stored] = await ctx.tx.select({ payload: job.payload }).from(job).where(and(eq(job.type, "notify.send"),
    sql`${job.payload}->>'reservationId' = ${reservationId}`, sql`${job.payload}->>'manageToken' IS NOT NULL`))
    .orderBy(job.createdAt).limit(1);
  if (typeof stored?.payload.manageToken === "string") return stored.payload.manageToken;
  return (await getManageTokenProvider()?.(ctx.tx, reservationId)) ?? undefined;
}
async function enqueue(ctx: Ctx, kind: MailKind, reservationId: string, opts: {
  occurrenceIds?: string[]; runAt?: Date; occurrenceStart?: string; key?: string;
} = {}): Promise<void> {
  const manageToken = await getManageToken(ctx, reservationId);
  await ctx.schedule({ type: "notify.send", payload: { kind, reservationId, ...(manageToken ? { manageToken } : {}),
    ...(opts.occurrenceIds ? { occurrenceIds: opts.occurrenceIds } : {}), ...(opts.occurrenceStart ? { occurrenceStart: opts.occurrenceStart } : {}) },
    runAt: opts.runAt ?? ctx.now, dedupeKey: `mail:${kind}:${reservationId}${opts.key ? `:${opts.key}` : ""}` });
}
async function reminders(ctx: Ctx, reservationId: string, occurrences: { id: string; start: string }[]): Promise<void> {
  for (const occurrence of occurrences) {
    const runAt = new Date(new Date(occurrence.start).getTime() - 2 * 60 * 60_000);
    if (runAt > ctx.now) await enqueue(ctx, "reminder", reservationId, {
      runAt, occurrenceIds: [occurrence.id], occurrenceStart: occurrence.start, key: occurrence.id,
    });
  }
}
export async function sendNotification(ctx: Ctx, payload: Record<string, unknown>): Promise<void> {
  const data = JobPayloadSchema.parse(payload);
  if (data.kind === "manage-link") return;
  const contact = await reservationContact(ctx.tx, data.reservationId);
  if (!contact?.email) return; // Privacy/anonymisation is checked at send time, never at enqueue time.
  const ticket = data.kind === "ticket" || data.kind === "reminder" ? await reservationTicket(ctx.tx, data.reservationId) : null;
  if ((data.kind === "ticket" || data.kind === "reminder") && !ticket) return;
  const token = data.manageToken ?? await getManageToken(ctx, data.reservationId);
  if (!token) throw new Error("Notify manage link was not registered at hold time");
  const url = `${getEnv().APP_URL.replace(/\/$/, "")}/r/${encodeURIComponent(token)}`;
  const selected = data.occurrenceStart ? { ...contact, occurrences: contact.occurrences.filter((item) =>
    new Date(item.start).getTime() === new Date(data.occurrenceStart!).getTime()) } : contact;
  if (!selected.occurrences.length && data.kind === "reminder") return;
  const rendered = renderMail(data.kind, selected, url, ticket ?? undefined);
  await getMailTransport().send(ctx.tx, { to: contact.email, ...rendered, sentAt: ctx.now });
}
export const onConfirmed: EventHandler<"reservation.confirmed"> = async (ctx, data) => {
  await enqueue(ctx, "ticket", data.reservationId);
  await reminders(ctx, data.reservationId, data.occurrences);
};
export const onExpired: EventHandler<"reservation.expired"> = async (ctx, data) => {
  await ctx.cancelJobs(`mail:reminder:${data.reservationId}`);
  await enqueue(ctx, "expired", data.reservationId);
};
export const onCancelled: EventHandler<"reservation.cancelled"> = async (ctx, data) => {
  for (const id of data.occurrenceIds) await ctx.cancelJobs(`mail:reminder:${data.reservationId}:${id}`);
  await enqueue(ctx, "cancelled", data.reservationId, { occurrenceIds: data.occurrenceIds });
};
export const onConflicted: EventHandler<"reservation.conflicted"> = async (ctx, data) => {
  for (const id of data.occurrenceIds) await ctx.cancelJobs(`mail:reminder:${data.reservationId}:${id}`);
  await enqueue(ctx, "conflicted", data.reservationId, { occurrenceIds: data.occurrenceIds });
};
export const onRebooked: EventHandler<"occurrence.rebooked"> = async (ctx, data) => {
  await ctx.cancelJobs(`mail:reminder:${data.reservationId}:${data.oldOccurrenceId}`);
  await enqueue(ctx, "ticket", data.reservationId, { key: data.newOccurrence.id });
  await reminders(ctx, data.reservationId, [data.newOccurrence]);
};
export const onRefunded: EventHandler<"payment.refunded"> = async (ctx, data) => {
  const [paid] = await ctx.tx.select({ reservationId: payment.reservationId }).from(payment).where(eq(payment.id, data.paymentId));
  if (!paid) throw new Error("Notify refund references missing payment");
  await enqueue(ctx, "refunded", paid.reservationId, { key: data.refundId });
};
