import { checkoutToken } from "../checkout-token";
import { and, eq } from "drizzle-orm";
import { db, type DbExecutor } from "@/src/core/db";
import { now, wallNowMs } from "@/src/core/clock";
import { getEnv } from "@/src/core/env";
import { DomainError } from "@/src/core/errors";
import { mockGatewaySession } from "@/src/db/schema";
import { PaymentWebhookRequestSchema } from "@/src/contracts/api/payments";
import { logger } from "@/src/core/logger";
import { signWebhook, verifyWebhookSignature } from "../domain";
import type { PaymentProvider } from "../provider";

export type WebhookSender = (url: string, rawBody: string, headers: Headers) => Promise<void>;
const sendHttp: WebhookSender = async (url, body, headers) => {
  const response = await fetch(url, { method: "POST", body, headers });
  if (!response.ok) throw new Error(`Gateway webhook failed: ${response.status}`);
};
export function createMockProvider(database: DbExecutor = db): PaymentProvider {
  return {
    id: "mock",
    async createSession(input) {
      // Payment id is the gateway's idempotency key, including after a lost response.
      const id = input.paymentId, externalId = `mock_${id}`;
      await database.insert(mockGatewaySession).values({ id, externalId, amount: input.amount, expiresAt: input.expiresAt, returnUrl: input.returnUrl, webhookUrl: input.webhookUrl }).onConflictDoNothing();
      const path = getEnv().DEV_MODULES === "1" ? `/dev/bramka/${id}` : `/bramka/${id}.${checkoutToken(id)}`;
      return { externalId, redirectUrl: getEnv().APP_URL + path };
    },
    verifyWebhook({ rawBody, headers }) {
      if (!verifyWebhookSignature(getEnv().MOCK_GATEWAY_SECRET, rawBody, headers.get("X-Mock-Signature"), Math.floor(wallNowMs() / 1000))) {
        logger.warn("Rejected mock webhook signature");
        throw new DomainError("invalid_signature");
      }
      try { return PaymentWebhookRequestSchema.parse(JSON.parse(rawBody)); }
      catch { throw new DomainError("validation_failed"); }
    },
    async cancelSession(externalId) {
      await database.update(mockGatewaySession).set({ status: "cancelled" }).where(and(eq(mockGatewaySession.externalId, externalId), eq(mockGatewaySession.status, "pending")));
    },
    async refund(externalId, amount, reason) {
      const [session] = await database.select().from(mockGatewaySession).where(eq(mockGatewaySession.externalId, externalId));
      if (!session) throw new DomainError("not_found");
      if (amount <= 0 || amount > session.amount || !reason) throw new DomainError("validation_failed");
      await database.update(mockGatewaySession).set({ status: "refunded" }).where(eq(mockGatewaySession.id, session.id));
      return { refundExternalId: `mock_refund_${externalId}_${amount}_${reason}` };
    },
  };
}
export const mockProvider = createMockProvider();
export async function getGatewaySession(sessionId: string, database: DbExecutor = db) {
  const [session] = await database.select().from(mockGatewaySession).where(eq(mockGatewaySession.id, sessionId));
  if (!session) throw new DomainError("not_found");
  return { id: session.id, amount: session.amount, status: session.status, expiresAt: session.expiresAt.toISOString(), returnUrl: session.returnUrl, description: "Rezerwacja Sport po dzwonku" };
}
async function deliver(sessionId: string, database: DbExecutor, sender: WebhookSender) {
  const [session] = await database.select().from(mockGatewaySession).where(eq(mockGatewaySession.id, sessionId));
  if (!session) throw new DomainError("not_found");
  if (!["paid", "failed", "refunded"].includes(session.status)) throw new DomainError("wrong_status");
  const rawBody = JSON.stringify({ eventId: `evt_${session.id}_${session.status === "failed" ? "failed" : "paid"}`, externalId: session.externalId, status: session.status === "failed" ? "failed" : "paid", amount: session.amount, currency: "PLN" });
  const headers = new Headers({ "Content-Type": "application/json", "X-Mock-Signature": signWebhook(getEnv().MOCK_GATEWAY_SECRET, rawBody, Math.floor(wallNowMs() / 1000)) });
  await sender(session.webhookUrl, rawBody, headers);
}
async function finish(sessionId: string, status: "paid" | "failed", database: DbExecutor, sender: WebhookSender) {
  const [session] = await database.select().from(mockGatewaySession).where(eq(mockGatewaySession.id, sessionId));
  if (!session) throw new DomainError("not_found");
  if (session.expiresAt <= await now(database)) {
    if (session.status === "pending") await database.update(mockGatewaySession).set({ status: "expired" }).where(and(eq(mockGatewaySession.id, sessionId), eq(mockGatewaySession.status, "pending")));
    throw new DomainError("hold_expired");
  }
  if (session.status !== "pending" && session.status !== status) throw new DomainError("wrong_status");
  if (session.status === "pending") await database.update(mockGatewaySession).set({ status }).where(and(eq(mockGatewaySession.id, sessionId), eq(mockGatewaySession.status, "pending")));
  await deliver(sessionId, database, sender);
}
export const gatewayPay = (id: string, database: DbExecutor = db, sender: WebhookSender = sendHttp) => finish(id, "paid", database, sender);
export const gatewayFail = (id: string, database: DbExecutor = db, sender: WebhookSender = sendHttp) => finish(id, "failed", database, sender);
export const gatewayResendWebhook = (id: string, database: DbExecutor = db, sender: WebhookSender = sendHttp) => deliver(id, database, sender);
