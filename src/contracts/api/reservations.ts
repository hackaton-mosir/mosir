import { z } from "zod";
import { Amount, Email, Iso, LocalDate, LocalTime, Slug, Weekday, WithServerNow } from "./common";

// POST /api/v1/reservations     nagłówek Idempotency-Key: <uuid>
export const IDEMPOTENCY_HEADER = "idempotency-key";

const SingleReservationRequest = z.strictObject({
  type: z.literal("single"),
  facilitySlug: Slug,
  start: Iso,
  slots: z.int().min(1),
  email: Email,
  termsAccepted: z.literal(true),
});

const RecurringReservationRequest = z.strictObject({
  type: z.literal("recurring"),
  facilitySlug: Slug,
  weekdays: z.array(Weekday).min(1).max(7),
  timeFrom: LocalTime,
  slots: z.int().min(1),
  dateFrom: LocalDate,
  dateTo: LocalDate,
  /** Wolne terminy z podglądu, które klient zatwierdził. Inny stan serwera daje `series_changed`. */
  expectedStarts: z.array(Iso).min(1),
  email: Email,
  termsAccepted: z.literal(true),
});

export const CreateReservationRequest = z.discriminatedUnion("type", [
  SingleReservationRequest,
  RecurringReservationRequest,
]);
export type CreateReservationRequest = z.infer<typeof CreateReservationRequest>;

export const CreateReservationResponse = WithServerNow.extend({
  reservationId: z.uuid(),
  shortCode: z.string(),
  status: z.literal("held"),
  holdExpiresAt: Iso,
  amount: Amount,
  occurrences: z.array(z.object({ id: z.uuid(), start: Iso, end: Iso, amount: Amount })),
  /** `/r/<token>` */
  manageUrl: z.string(),
  /** null: bramka nie odpowiedziała; przycisk „Zapłać” na `/r/<token>` tworzy sesję ponownie. */
  paymentUrl: z.string().nullable(),
});
export type CreateReservationResponse = z.infer<typeof CreateReservationResponse>;
