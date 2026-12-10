import { z } from "zod";
import { Amount } from "./common";

// POST /api/v1/payments/mock/webhook
// X-Mock-Signature: t=<unix_s>,v1=<hex HMAC_SHA256(MOCK_GATEWAY_SECRET, t + "." + rawBody)>
export const MOCK_SIGNATURE_HEADER = "x-mock-signature";
/** Tolerancja podpisu w sekundach, liczona zegarem ściennym. */
export const SIGNATURE_TOLERANCE_S = 300;

export const MockWebhookBody = z.strictObject({
  eventId: z.string().min(1),
  externalId: z.string().min(1),
  status: z.enum(["paid", "failed"]),
  amount: Amount,
  currency: z.literal("PLN"),
});
export type MockWebhookBody = z.infer<typeof MockWebhookBody>;
