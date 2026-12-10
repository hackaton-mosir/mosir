import { and, eq, inArray, ne } from "drizzle-orm";
import type { Ctx } from "@/src/core/ctx";
import { DomainError } from "@/src/core/errors";
import { newId } from "@/src/core/ids";
import { occurrence, payment, refund } from "@/src/db/schema";
import { createMockProvider } from "../providers/mock";

export type RefundRequest = { paymentId?: string; reservationId: string; occurrenceIds: string[]; amount: number; reason: string };
export async function requestRefund(ctx: Ctx, input: RefundRequest): Promise<string | null> {
  if (!Number.isSafeInteger(input.amount) || input.amount < 0 || !input.reason) throw new DomainError("validation_failed");
  if (input.amount === 0) return null;
  const rows = await ctx.tx.select().from(payment).where(and(eq(payment.reservationId, input.reservationId), input.paymentId ? eq(payment.id, input.paymentId) : inArray(payment.status, ["paid", "partially_refunded"])) ).orderBy(payment.createdAt).for("update");
  const paid = rows[0];
  if (!paid || !["paid", "partially_refunded", "refunded"].includes(paid.status)) return null;
  if (input.occurrenceIds.length) {
    const owned = await ctx.tx.select({ id: occurrence.id }).from(occurrence).where(and(eq(occurrence.reservationId, input.reservationId), inArray(occurrence.id, input.occurrenceIds)));
    if (owned.length !== new Set(input.occurrenceIds).size) throw new DomainError("validation_failed");
  }
  const refunds = await ctx.tx.select().from(refund).where(and(eq(refund.paymentId, paid.id), ne(refund.status, "failed")));
  const key = [...input.occurrenceIds].sort().join(",");
  const existing = refunds.find(r => r.reason === input.reason && [...r.occurrenceIds].sort().join(",") === key && r.amount === input.amount);
  if (existing) return existing.id;
  if (refunds.reduce((sum, r) => sum + r.amount, 0) + input.amount > paid.amount) throw new DomainError("validation_failed", { field: "amount" });
  const id = newId();
  await ctx.tx.insert(refund).values({ id, paymentId: paid.id, occurrenceIds: input.occurrenceIds, amount: input.amount, reason: input.reason });
  await ctx.schedule({ type: "payments.refund", payload: { refundId: id }, runAt: ctx.now, dedupeKey: `refund:${id}` });
  return id;
}
export async function refundJob(ctx: Ctx, payload: Record<string, unknown>) {
  const [record] = await ctx.tx.select().from(refund).where(eq(refund.id, String(payload.refundId))).for("update");
  if (!record || record.status !== "pending") return;
  const [paid] = await ctx.tx.select().from(payment).where(eq(payment.id, record.paymentId)).for("update");
  if (!paid?.externalId) throw new Error("Refund payment has no external session");
  await createMockProvider(ctx.tx).refund(paid.externalId, record.amount, record.reason);
  const changed = await ctx.tx.update(refund).set({ status: "succeeded" }).where(and(eq(refund.id, record.id), eq(refund.status, "pending"))).returning();
  if (!changed.length) return;
  const all = await ctx.tx.select().from(refund).where(and(eq(refund.paymentId, paid.id), eq(refund.status, "succeeded")));
  const total = all.reduce((sum, r) => sum + r.amount, 0);
  await ctx.tx.update(payment).set({ status: total === paid.amount ? "refunded" : "partially_refunded" }).where(and(eq(payment.id, paid.id), eq(payment.status, paid.status)));
  await ctx.emit("payment.refunded", { refundId: record.id, paymentId: paid.id, amount: record.amount, reason: record.reason }, { subjectId: paid.reservationId });
}
