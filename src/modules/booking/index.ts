export { incidentReservation, incidentOccurrence, incidentPredecessors, incidentBookingDetails } from "./app/incidents";
export { hold } from "./app/hold";
export { seriesPreview } from "./app/series";
export { expireDue, onPaymentSucceeded, holdExpired, occurrenceEnded, onCalendarConflict } from "./app/lifecycle";
export { manageView, weekView, currentAndNext, reservationContact, confirmedSchedule, reservationFacilityId } from "./app/queries";
export { rebook, refundOccurrence, conflictDeadline } from "./app/conflicts";
export { cancel, cancelByStaff } from "./app/cancel";
export { findByToken, manageTokenFor } from "./db";
export { setConfirmationStep, setTicketProvider, setPaymentStatusProvider } from "./app/ports";
export type { ConfirmationStep, TicketProvider, PaymentStatusProvider } from "./app/ports";
import { onPaymentSucceeded, holdExpired, occurrenceEnded, onCalendarConflict } from "./app/lifecycle";
import { scheduleAnonymisation, anonymiseReservation } from "./app/retention";
export { PERSONAL_DATA_RETENTION_DAYS } from "./domain/retention";
import { conflictDeadline } from "./app/conflicts";
export const bookingModule = { name: "booking", events: { "payment.succeeded": onPaymentSucceeded, "calendar.conflict_detected": onCalendarConflict,
    "reservation.expired": scheduleAnonymisation, "reservation.cancelled": scheduleAnonymisation, "occurrence.ended": scheduleAnonymisation },
  jobs: { "booking.anonymise": anonymiseReservation, "booking.hold_expired": holdExpired, "booking.occurrence_ended": occurrenceEnded, "booking.conflict_deadline": conflictDeadline } };

export { recoveryEmailHash, recoverReservationLinks } from "./app/recovery";
export { paidDispatchOccurrences } from "./app/dispatch-kpis";
