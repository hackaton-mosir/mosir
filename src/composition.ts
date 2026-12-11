import { getEnv } from "@/src/core/env";
import { installModules, registerModule } from "@/src/core/modules";
import {
  bookingModule, confirmedSchedule, currentAndNext, manageTokenFor, reservationContact,
  reservationFacilityId, setConfirmationStep,
  setPaymentStatusProvider, setTicketProvider as setBookingTicketProvider,
} from "@/src/modules/booking";
import { calendarModule, setCalendarPricing } from "@/src/modules/calendar";
import { quoteFor } from "@/src/modules/pricing";
import { confirmationStep, eraseReservationPaymentLinks, paymentStatus, paymentsModule } from "@/src/modules/payments";
import { accessModule, ticket, serviceAccessPoints } from "@/src/modules/access";
import {
  dispatchModule, setCurrentAndNextProvider, setReservationFacilityProvider, setScheduleProvider, setServiceAccessPointsProvider,
} from "@/src/modules/dispatch";
import {
  eraseReservationMessages, notifyModule, setManageTokenProvider, setReservationContactProvider, setTicketProvider as setNotifyTicketProvider,
} from "@/src/modules/notify";

import { planRulesModule } from "@/src/server/plan-rules";

export { registerModule } from "@/src/core/modules";
export type { ModuleRegistration } from "@/src/core/modules";

/**
 * Jedyne miejsce, które zna wszystkie moduły (docs/plan-pracy.md sekcja 2.4).
 * Kolejność rejestracji to kolejność handlerów dla zdarzeń obsługiwanych przez kilka modułów:
 * reservation.confirmed → access (grant, PIN) przed notify (bilet), potem dispatch (światło).
 */
registerModule(calendarModule);
registerModule(bookingModule);
registerModule(paymentsModule);
registerModule(accessModule);
registerModule(notifyModule);
registerModule(dispatchModule);
// Last: plan rules react after the system's own handlers (grant, ticket, lights) have run.
registerModule(planRulesModule);
// Erasure follows ownership boundaries and commits atomically with reservation.email = null.
registerModule({ name: "reservation-privacy", events: {
  "reservation.anonymised": async (ctx, { reservationId }) => {
    await eraseReservationMessages(ctx, reservationId);
    await eraseReservationPaymentLinks(ctx, reservationId);
  },
} });

// Porty: moduły niżej w grafie nie importują modułów wyżej.
setCalendarPricing((model, values, period) => {
  const result = quoteFor(model, values, period);
  return "amount" in result ? result.amount : null;
});
setConfirmationStep(confirmationStep);
setPaymentStatusProvider((ctx, reservationId) => paymentStatus(ctx, reservationId));
setBookingTicketProvider((ctx, reservationId) => ticket(ctx, reservationId));
setManageTokenProvider(manageTokenFor);
setNotifyTicketProvider(async (db, reservationId) => (await ticket(db, reservationId)) ?? null);
setReservationContactProvider(async (db, reservationId) => {
  const contact = await reservationContact(db, reservationId).catch(() => null);
  if (!contact) return null;
  return {
    email: contact.email, shortCode: contact.shortCode, amount: contact.amount,
    facilityName: contact.facility.name, address: contact.facility.address, facilityId: contact.facility.id,
    recurring: contact.recurring, cancelReason: contact.cancelReason,
    occurrences: contact.occurrences
      .filter((o) => o.status === "active")
      .map((o) => ({ start: o.startsAt.toISOString(), end: o.endsAt.toISOString() })),
    allOccurrences: contact.occurrences.map((o) => ({ id: o.id, start: o.startsAt.toISOString(), end: o.endsAt.toISOString() })),
  };
});

setScheduleProvider(confirmedSchedule);
setReservationFacilityProvider(reservationFacilityId);
setCurrentAndNextProvider((db, facilityId, now) => currentAndNext(db, facilityId, now));
setServiceAccessPointsProvider(serviceAccessPoints);

/** Wołane w adapterze HTTP i w workerze. Nie otwiera połączenia z bazą. */
export function bootstrap(): void {
  getEnv();
  installModules();
}
