import { z } from "zod";
import { PIN_PATTERN } from "../access";
import { Amount, Iso, Period, Slug, WithServerNow } from "./common";

export const ReservationStatus = z.enum(["held", "confirmed", "expired", "cancelled", "completed"]);
export type ReservationStatus = z.infer<typeof ReservationStatus>;

export const OccurrenceStatus = z.enum([
  "active",
  "completed",
  "cancelled",
  "conflicted",
  "rebooked",
  "refunded",
]);
export type OccurrenceStatus = z.infer<typeof OccurrenceStatus>;

export const PaymentStatus = z.enum([
  "pending",
  "paid",
  "expired",
  "failed",
  "refunded",
  "partially_refunded",
]);
export type PaymentStatus = z.infer<typeof PaymentStatus>;

// GET /api/v1/manage/[token]
export const ManageView = WithServerNow.extend({
  reservation: z.object({
    id: z.uuid(),
    shortCode: z.string(),
    type: z.enum(["single", "recurring"]),
    status: ReservationStatus,
    expiredReason: z.enum(["no_payment", "school_block"]).optional(),
    facility: z.object({ slug: Slug, name: z.string(), address: z.string() }),
    amount: Amount,
    holdExpiresAt: Iso.optional(),
  }),
  occurrences: z.array(
    z.object({
      id: z.uuid(),
      start: Iso,
      end: Iso,
      amount: Amount,
      status: OccurrenceStatus,
      conflict: z
        .object({ note: z.string(), decideBy: Iso, proposals: z.array(Period).max(3) })
        .optional(),
    }),
  ),
  payment: z.object({ status: PaymentStatus, refundedAmount: Amount }),
  /** Tylko dla `confirmed`. PIN liczony na bieżąco, nigdy nie leży w bazie. Długość ustawia operator. */
  ticket: z
    .object({
      pin: z.string().regex(PIN_PATTERN),
      windows: z.array(z.object({ from: Iso, to: Iso })),
      entryPath: z.array(z.string()),
    })
    .optional(),
  actions: z.object({
    pay: z.boolean(),
    cancel: z.object({
      allowed: z.boolean(),
      until: Iso.optional(),
      refundAmount: Amount.optional(),
    }),
  }),
});
export type ManageView = z.infer<typeof ManageView>;
export type Ticket = NonNullable<ManageView["ticket"]>;

// POST /api/v1/manage/[token]/pay → { paymentUrl }
export const PayResponse = z.object({ paymentUrl: z.string() });
export type PayResponse = z.infer<typeof PayResponse>;

// POST /api/v1/manage/[token]/cancel { occurrenceIds? } → { refundAmount }
export const CancelRequest = z.strictObject({ occurrenceIds: z.array(z.uuid()).min(1).optional() });
export type CancelRequest = z.infer<typeof CancelRequest>;
export const CancelResponse = z.object({ refundAmount: Amount });
export type CancelResponse = z.infer<typeof CancelResponse>;

// POST /api/v1/manage/[token]/occurrences/[id]/rebook { start } → ManageView
export const RebookRequest = z.strictObject({ start: Iso });
export type RebookRequest = z.infer<typeof RebookRequest>;

// POST /api/v1/manage/[token]/occurrences/[id]/refund → ManageView
