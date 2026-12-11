import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "@/src/core/ctx";
import type { EventHandler } from "@/src/core/events";
import { lockKeys } from "@/src/core/locks";
import { getEnv } from "@/src/core/env";
import { devMailbox } from "@/src/db/schema/notify";
import { payment } from "@/src/db/schema/payments";
import { getFacilityById } from "@/src/modules/plans";
import { reservationContact, reservationTicket, getMailTransport, getManageTokenProvider } from "./providers";
import { renderPlanOverride } from "./dsl";
import { enqueueMail as enqueue, mailKey } from "./queue";
import { renderMail } from "./templates";

const JobPayloadSchema = z.object({
  kind: z.enum(["ticket", "expired", "conflicted", "cancelled", "refunded", "reminder"]),
  reservationId: z.uuid(),
  occurrenceIds: z.array(z.string()).optional(), occurrenceStart: z.string().optional(), key: z.string().optional(),
});

/** Link zarządzania liczony w chwili wysyłki: token nie trafia do bazy, kolejki ani dziennika. */
async function getManageToken(ctx: Ctx, reservationId: string): Promise<string | undefined> {
  return (await getManageTokenProvider()?.(ctx.tx, reservationId)) ?? undefined;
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
  // Serialize rendering/persistence with retention, then read the current contact.
  await lockKeys(ctx, [`reservation-data:${data.reservationId}`]);
  const contact = await reservationContact(ctx.tx, data.reservationId);
  if (!contact?.email) return; // Privacy/anonymisation is checked at send time, never at enqueue time.
  const ticket = data.kind === "ticket" || data.kind === "reminder" ? await reservationTicket(ctx.tx, data.reservationId) : null;
  if ((data.kind === "ticket" || data.kind === "reminder") && !ticket) return;
  const token = await getManageToken(ctx, data.reservationId);
  if (!token) throw new Error("Brak linku zarządzania dla rezerwacji; mail czeka na ponowienie");
  const url = `${getEnv().APP_URL.replace(/\/$/, "")}/r/${encodeURIComponent(token)}`;
  // Cancelled/conflicted occurrences are no longer active: take them by id so the mail says which dates.
  const affected = data.occurrenceIds?.length ? (contact.allOccurrences ?? []).filter((o) => data.occurrenceIds!.includes(o.id))
    .map(({ start, end }) => ({ start, end })) : [];
  const selected = data.occurrenceStart ? { ...contact, occurrences: contact.occurrences.filter((item) =>
    new Date(item.start).getTime() === new Date(data.occurrenceStart!).getTime()) } : affected.length ? { ...contact, occurrences: affected } : contact;
  if (!selected.occurrences.length && data.kind === "reminder") return;
  const standard = renderMail(data.kind, selected, url, ticket ?? undefined);
  // The facility plan (DSL `messages:`) may override ticket, reminder and cancelled.
  const plan = contact.facilityId ? await getFacilityById(ctx.tx, contact.facilityId) : null;
  const rendered = await renderPlanOverride(plan?.model.dsl, data.kind, selected, ticket, url, ctx.now, standard.subject) ?? standard;
  await getMailTransport().send(ctx.tx, { to: contact.email, ...rendered, sentAt: ctx.now,
    idempotencyKey: mailKey(data.kind, data.reservationId, data.key), category: data.kind });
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

/** All rendered mails contain the full manage URL; no reservation FK/schema change needed. */
export async function eraseReservationMessages(ctx: Ctx, reservationId: string): Promise<void> {
  const token = await getManageToken(ctx, reservationId);
  if (!token) throw new Error("Missing manage token during mail erasure");
  await ctx.tx.delete(devMailbox).where(sql`strpos(${devMailbox.body}, ${`/r/${encodeURIComponent(token)}\n`}) > 0`);
}
