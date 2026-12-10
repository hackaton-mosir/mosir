export { hold } from "./app/hold";
export { seriesPreview } from "./app/series";
export { expireDue, onPaymentSucceeded, holdExpired, occurrenceEnded, onCalendarConflict } from "./app/lifecycle";
export { manageView, weekView, currentAndNext, reservationContact } from "./app/queries";
export { cancel } from "./app/cancel";
export { findByToken } from "./db";
export { setConfirmationStep, setTicketProvider, setPaymentStatusProvider } from "./app/ports";
export type { ConfirmationStep, TicketProvider, PaymentStatusProvider } from "./app/ports";
import { onPaymentSucceeded, holdExpired, occurrenceEnded, onCalendarConflict } from "./app/lifecycle";
export const bookingModule = { name: "booking", events: { "payment.succeeded": onPaymentSucceeded, "calendar.conflict_detected": onCalendarConflict },
  jobs: { "booking.hold_expired": holdExpired, "booking.occurrence_ended": occurrenceEnded } };
