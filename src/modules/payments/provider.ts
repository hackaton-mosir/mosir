import type { Instant } from "@/src/core/time";
export type WebhookResult = { externalId: string; eventId: string; status: "paid" | "failed"; amount: number };
export interface PaymentProvider {
  id: "mock" | "payu" | "p24";
  createSession(input: { paymentId: string; amount: number; currency: "PLN"; expiresAt: Instant; returnUrl: string; webhookUrl: string; description: string }): Promise<{ externalId: string; redirectUrl: string }>;
  verifyWebhook(req: { rawBody: string; headers: Headers }): WebhookResult;
  cancelSession(externalId: string): Promise<void>;
  refund(externalId: string, amount: number, reason: string): Promise<{ refundExternalId: string }>;
}
