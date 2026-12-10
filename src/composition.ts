import { getEnv } from "@/src/core/env";
import { installModules, registerModule } from "@/src/core/modules";
import {
  bookingModule, manageTokenFor, reservationContact, setConfirmationStep,
  setPaymentStatusProvider, setTicketProvider as setBookingTicketProvider,
} from "@/src/modules/booking";
import { calendarModule, setCalendarPricing } from "@/src/modules/calendar";
import { quoteFor } from "@/src/modules/pricing";
import { confirmationStep, paymentStatus, paymentsModule } from "@/src/modules/payments";
import { accessModule, ticket } from "@/src/modules/access";
import {
  notifyModule, setManageTokenProvider, setReservationContactProvider, setTicketProvider as setNotifyTicketProvider,
} from "@/src/modules/notify";

export { registerModule } from "@/src/core/modules";
export type { ModuleRegistration } from "@/src/core/modules";

/**
 * Jedyne miejsce, które zna wszystkie moduły (docs/plan-pracy.md sekcja 2.4).
 * Kolejność rejestracji to kolejność handlerów dla zdarzeń obsługiwanych przez kilka modułów:
 * reservation.confirmed → access (grant, PIN) przed notify (bilet).
 */
registerModule(calendarModule);
registerModule(bookingModule);
registerModule(paymentsModule);
registerModule(accessModule);
registerModule(notifyModule);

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
    facilityName: contact.facility.name, address: contact.facility.address,
    occurrences: contact.occurrences
      .filter((o) => o.status === "active")
      .map((o) => ({ start: o.startsAt.toISOString(), end: o.endsAt.toISOString() })),
  };
});

/** Wołane w adapterze HTTP i w workerze. Nie otwiera połączenia z bazą. */
export function bootstrap(): void {
  getEnv();
  installModules();
}
