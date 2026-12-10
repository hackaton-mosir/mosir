import { PIN_PATTERN } from "../access";
import { z } from "zod";
import {
  AmountSchema, BookingTypeSchema, EmptyRequestSchema, IdSchema, IntervalSchema,
  IntervalShape, OccurrenceStatusSchema, PaymentStatusSchema, ReservationStatusSchema,
  ServerTimeShape, UtcInstantSchema,
} from "./common";
import { SeriesRequestShape } from "./facilities";

const CustomerShape = {
  facilitySlug: IdSchema, email: z.email(), termsAccepted: z.literal(true),
};
export const CreateReservationRequestSchema = z.discriminatedUnion("type", [
  z.object({
    ...CustomerShape, type: z.literal("single"), start: UtcInstantSchema,
    slots: z.number().int().positive(),
  }).strict(),
  z.object({
    ...CustomerShape, ...SeriesRequestShape, type: z.literal("recurring"),
    expectedStarts: z.array(UtcInstantSchema).min(1),
  }).strict(),
]);
export const IdempotencyKeySchema = z.uuid();
export const ReservationOccurrenceSchema = z.object({
  id: IdSchema, ...IntervalShape, amount: AmountSchema,
});
export const CreateReservationResponseSchema = z.object({
  ...ServerTimeShape, reservationId: IdSchema, shortCode: z.string(),
  status: z.literal("held"), holdExpiresAt: UtcInstantSchema, amount: AmountSchema,
  occurrences: z.array(ReservationOccurrenceSchema),
  manageUrl: z.string(), paymentUrl: z.string().nullable(),
});
export const ManageViewSchema = z.object({
  ...ServerTimeShape,
  reservation: z.object({
    id: IdSchema, shortCode: z.string(), type: BookingTypeSchema,
    status: ReservationStatusSchema, anonymised: z.boolean().optional(),
    expiredReason: z.enum(["no_payment", "school_block"]).optional(),
    facility: z.object({ slug: IdSchema, name: z.string(), address: z.string() }),
    amount: AmountSchema, holdExpiresAt: UtcInstantSchema.optional(),
  }),
  occurrences: z.array(ReservationOccurrenceSchema.extend({
    status: OccurrenceStatusSchema,
    conflict: z.object({
      note: z.string(), decideBy: UtcInstantSchema, proposals: z.array(IntervalSchema),
    }).optional(),
  })),
  payment: z.object({ status: PaymentStatusSchema, refundedAmount: AmountSchema }),
  ticket: z.object({
    pin: z.string().regex(PIN_PATTERN),
    windows: z.array(z.object({ from: UtcInstantSchema, to: UtcInstantSchema })),
    entryPath: z.array(z.string()),
  }).optional(),
  actions: z.object({
    pay: z.boolean(), cancel: z.object({
      allowed: z.boolean(), until: UtcInstantSchema.optional(),
      refundAmount: AmountSchema.optional(),
    }),
  }),
});
export const PayRequestSchema = EmptyRequestSchema;
export const PayResponseSchema = z.object({ ...ServerTimeShape, paymentUrl: z.string() });
export const CancelRequestSchema = z.object({
  occurrenceIds: z.array(IdSchema).min(1).optional(),
}).strict();
export const CancelResponseSchema = z.object({ ...ServerTimeShape, refundAmount: AmountSchema });
export const RebookRequestSchema = z.object({ start: UtcInstantSchema }).strict();
export const RebookResponseSchema = ManageViewSchema;
export const RefundRequestSchema = EmptyRequestSchema;
export const RefundResponseSchema = ManageViewSchema;

export type CreateReservationRequest = z.infer<typeof CreateReservationRequestSchema>;
export type CreateReservationResponse = z.infer<typeof CreateReservationResponseSchema>;
export type ReservationOccurrence = z.infer<typeof ReservationOccurrenceSchema>;
export type ManageView = z.infer<typeof ManageViewSchema>;
export type PayRequest = z.infer<typeof PayRequestSchema>;
export type PayResponse = z.infer<typeof PayResponseSchema>;
export type CancelRequest = z.infer<typeof CancelRequestSchema>;
export type CancelResponse = z.infer<typeof CancelResponseSchema>;
export type RebookRequest = z.infer<typeof RebookRequestSchema>;
export type RebookResponse = z.infer<typeof RebookResponseSchema>;
export type RefundRequest = z.infer<typeof RefundRequestSchema>;
export type RefundResponse = z.infer<typeof RefundResponseSchema>;
