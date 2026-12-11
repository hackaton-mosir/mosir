import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { withCtx, type Ctx } from "@/src/core/ctx";
import type { Db, DbExecutor } from "@/src/core/db";
import { getEnv } from "@/src/core/env";
import { newId } from "@/src/core/ids";
import { lockKeys } from "@/src/core/locks";
import { DomainError } from "@/src/core/errors";
import { logger } from "@/src/core/logger";
import type { EventHandler } from "@/src/core/events";
import { occurrence, payment, refund, mockGatewaySession } from "@/src/db/schema";
import type { PaymentProvider } from "../provider";
import { createMockProvider } from "../providers/mock";
import { requestRefund } from "./refunds";

export const confirmationStep = {
  async start(ctx: Ctx, input: { reservationId: string; amount: number; holdExpiresAt: Date }): Promise<void> {
    const id = newId();
    await ctx.tx.insert(payment).values({ id, reservationId: input.reservationId, provider: "mock", amount: input.amount, expiresAt: input.holdExpiresAt });
    await ctx.emit("payment.created", { paymentId: id, reservationId: input.reservationId, amount: input.amount }, { subjectId: input.reservationId });
  },
};
/**
 * Płatność do (ponownej) próby: najnowsza `pending`, a po odrzuconej przez bramkę (`failed`)
 * nowa `pending` z tą samą kwotą i terminem, dopóki trwa hold. Tylko jedna próba naraz.
 */
async function retryablePayment(database: Db, reservationId: string) {
  return withCtx({ db: database }, async (ctx) => {
    await lockKeys(ctx, [`payment-reservation:${reservationId}`]);
    const [latest] = await ctx.tx.select().from(payment).where(eq(payment.reservationId, reservationId)).orderBy(desc(payment.createdAt), desc(payment.id)).limit(1);
    if (!latest || latest.expiresAt <= ctx.now) return null;
    if (latest.status === "pending") return latest;
    if (latest.status !== "failed") return null;
    const id = newId();
    const [created] = await ctx.tx.insert(payment).values({ id, reservationId, provider: latest.provider, amount: latest.amount, expiresAt: latest.expiresAt }).returning();
    await ctx.emit("payment.created", { paymentId: id, reservationId, amount: latest.amount }, { subjectId: reservationId });
    return created;
  });
}
/** Called only after the hold commits. Network failure leaves a retryable pending payment. */
export async function createPaymentSession(database: Db, reservationId: string, options: { returnUrl?: string } = {}): Promise<{ paymentUrl: string } | null> {
  const returnUrl = options.returnUrl ?? "/";
  const parsedReturnUrl = new URL(returnUrl, getEnv().APP_URL);
  if (parsedReturnUrl.origin !== new URL(getEnv().APP_URL).origin) throw new DomainError("validation_failed", { field: "returnUrl" });
  const record = await retryablePayment(database, reservationId);
  if (!record) return null;
  try {
    const session = await createMockProvider(database).createSession({ paymentId: record.id, amount: record.amount, currency: "PLN", expiresAt: record.expiresAt, returnUrl, webhookUrl: `${getEnv().INTERNAL_APP_URL ?? getEnv().APP_URL}/api/v1/payments/mock/webhook`, description: "Rezerwacja Sport po dzwonku" });
    await database.update(payment).set({ externalId: session.externalId }).where(and(eq(payment.id, record.id), eq(payment.status, "pending")));
    return { paymentUrl: session.redirectUrl };
  } catch { return null; }
}
export async function processWebhook(database: Db, provider: PaymentProvider, rawBody: string, headers: Headers): Promise<void> {
  const result = provider.verifyWebhook({ rawBody, headers });
  await withCtx({ db: database }, async ctx => {
    const [record] = await ctx.tx.select().from(payment).where(and(eq(payment.provider, provider.id), eq(payment.externalId, result.externalId))).for("update");
    if (!record) throw new DomainError("not_found");
    if (record.amount !== result.amount) {
      logger.warn("Mock webhook amount mismatch", { paymentId: record.id, expected: record.amount, received: result.amount });
      throw new DomainError("amount_mismatch");
    }
    if (["paid", "partially_refunded", "refunded"].includes(record.status)) return;
    if (result.status === "failed") {
      const changed = await ctx.tx.update(payment).set({ status: "failed" }).where(and(eq(payment.id, record.id), eq(payment.status, "pending"))).returning();
      if (changed.length) await ctx.emit("payment.failed", { paymentId: record.id, reservationId: record.reservationId, amount: record.amount });
      return;
    }
    await lockKeys(ctx, [`payment-reservation:${record.reservationId}`]);
    const [other] = await ctx.tx.select().from(payment).where(and(eq(payment.reservationId, record.reservationId), ne(payment.id, record.id), inArray(payment.status, ["paid", "partially_refunded", "refunded"])));
    const reason = other ? "duplicate" : record.status === "expired" || record.expiresAt <= ctx.now ? "late_payment" : undefined;
    // The unique paid-payment index excludes this settled duplicate while its refund is queued.
    const changed = await ctx.tx.update(payment).set({ status: other ? "partially_refunded" : "paid", paidAt: ctx.now }).where(and(eq(payment.id, record.id), eq(payment.status, record.status))).returning();
    if (!changed.length) return;
    if (reason) {
      await requestRefund(ctx, { paymentId: record.id, reservationId: record.reservationId, occurrenceIds: [], amount: record.amount, reason });
      return;
    }
    await ctx.emit("payment.succeeded", { paymentId: record.id, reservationId: record.reservationId, amount: record.amount }, { subjectId: record.reservationId });
  });
}
export const onReservationExpired: EventHandler<"reservation.expired"> = async (ctx, input) => {
  const rows = await ctx.tx.update(payment).set({ status: "expired" }).where(and(eq(payment.reservationId, input.reservationId), eq(payment.status, "pending"))).returning();
  for (const row of rows) {
    await ctx.emit("payment.expired", { paymentId: row.id, reservationId: row.reservationId, amount: row.amount });
    await ctx.schedule({ type: "payments.cancel_session", payload: { paymentId: row.id }, runAt: ctx.now, dedupeKey: `cancel-session:${row.id}` });
  }
};
export const onPaymentRejected: EventHandler<"reservation.payment_rejected"> = async (ctx, input) => {
  const [record] = await ctx.tx.select().from(payment).where(eq(payment.id, input.paymentId));
  if (record) await requestRefund(ctx, { ...input, occurrenceIds: [], amount: record.amount });
};
export const onCancelled: EventHandler<"reservation.cancelled"> = async (ctx, input) => {
  const items = input.occurrenceIds.length ? await ctx.tx.select().from(occurrence).where(and(eq(occurrence.reservationId, input.reservationId), inArray(occurrence.id, input.occurrenceIds))) : [];
  await requestRefund(ctx, { reservationId: input.reservationId, occurrenceIds: input.occurrenceIds, amount: items.reduce((sum, r) => sum + r.priceAmount, 0), reason: input.reason || "cancelled" });
};
export async function cancelSessionJob(ctx: Ctx, payload: Record<string, unknown>) {
  const [record] = await ctx.tx.select().from(payment).where(eq(payment.id, String(payload.paymentId)));
  if (record?.externalId) await createMockProvider(ctx.tx).cancelSession(record.externalId);
}
export async function paymentStatus(database: DbExecutor | Ctx, reservationId: string) {
  const executor = "tx" in database ? database.tx : database;
  const rows = await executor.select().from(payment).where(eq(payment.reservationId, reservationId)).orderBy(desc(payment.createdAt));
  if (!rows.length) return { status: "pending" as const, refundedAmount: 0 };
  const allRefunds = await executor.select().from(refund).where(inArray(refund.paymentId, rows.map(r => r.id)));
  const duplicateIds = new Set(allRefunds.filter(r => r.reason === "duplicate").map(r => r.paymentId));
  const record = rows.find(r => r.status === "paid") ?? rows.find(r => ["partially_refunded", "refunded"].includes(r.status) && !duplicateIds.has(r.id)) ?? rows[0];
  if (!record) return { status: "pending" as const, refundedAmount: 0 };
  const refunds = allRefunds.filter(r => r.paymentId === record.id && r.status === "succeeded");
  return { status: record.status, refundedAmount: refunds.reduce((sum, r) => sum + r.amount, 0) };
}

/** Keep financial history, remove the customer capability stored by the mock provider. */
export async function eraseReservationPaymentLinks(ctx: Ctx, reservationId: string): Promise<void> {
  await refreshReservationPaymentLinks(ctx, reservationId, "/");
}

/** Recovery rotates the capability; even an already-open mock checkout must return to the new link. */
export async function refreshReservationPaymentLinks(ctx: Ctx, reservationId: string, returnUrl: string): Promise<void> {
  const sessions = ctx.tx.select({ externalId: payment.externalId }).from(payment).where(eq(payment.reservationId, reservationId));
  await ctx.tx.update(mockGatewaySession).set({ returnUrl }).where(inArray(mockGatewaySession.externalId, sessions));
}
