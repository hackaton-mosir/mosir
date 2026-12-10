import { z } from "zod";
import { AmountSchema, IdSchema } from "./common";

/** Verify the signature over the raw body before parsing this payload. */
export const PaymentWebhookRequestSchema = z.object({
  eventId: IdSchema, externalId: IdSchema, status: z.enum(["paid", "failed"]),
  amount: AmountSchema, currency: z.literal("PLN"),
}).strict();
export type PaymentWebhookRequest = z.infer<typeof PaymentWebhookRequestSchema>;
