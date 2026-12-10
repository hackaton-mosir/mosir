import { z } from "zod";

/** Wire timestamps are UTC; local calendar dates and wall times stay separate. */
export const UtcInstantSchema = z.iso.datetime();
export const LocalDateSchema = z.iso.date();
export const LocalTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const AmountSchema = z.number().int().nonnegative();
export const IdSchema = z.string().min(1);
export const ServerTimeShape = { serverNow: UtcInstantSchema };
export const EmptyRequestSchema = z.object({}).strict();
export type EmptyRequest = z.infer<typeof EmptyRequestSchema>;
export const BookingTypeSchema = z.enum(["single", "recurring"]);
export const ReservationStatusSchema = z.enum([
  "held", "confirmed", "expired", "cancelled", "completed",
]);
export const OccurrenceStatusSchema = z.enum([
  "active", "completed", "cancelled", "conflicted", "rebooked", "refunded",
]);
export const PaymentStatusSchema = z.enum([
  "pending", "paid", "expired", "failed", "refunded", "partially_refunded",
]);
export const IntervalShape = { start: UtcInstantSchema, end: UtcInstantSchema };
export const IntervalSchema = z.object(IntervalShape);
export type BookingType = z.infer<typeof BookingTypeSchema>;
export type ReservationStatus = z.infer<typeof ReservationStatusSchema>;
export type OccurrenceStatus = z.infer<typeof OccurrenceStatusSchema>;
export type PaymentStatus = z.infer<typeof PaymentStatusSchema>;
