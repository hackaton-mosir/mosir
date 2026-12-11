import type { ManageView } from "@/src/contracts/api/reservations";
import type { SlotDto } from "@/src/contracts/api/facilities";
import { ERROR_MESSAGES, type ErrorCode } from "@/src/contracts/errors";
import type { Reservation, Slot, PortalError } from "./types";

export const PAYMENT_HOLD_MINUTES = 15;
export function slotModel(slot: SlotDto): Slot {
  return { ...slot, id: slot.start, priceGrosze: slot.amount ?? 0, price: (slot.amount ?? 0) / 100 };
}
export function reservationModel(view: ManageView, token: string, facilityId: string, slotMinutes: number): Reservation {
  // Replaced/refunded occurrences remain in the history, never become the main ticket.
  const first = view.occurrences.find(o => o.status === "active") ?? view.occurrences.find(o => o.status === "conflicted") ?? view.occurrences[0];
  const window = view.ticket?.windows[0];
  return { id: view.reservation.id, token, facilityId, slug: view.reservation.facility.slug,
    anonymised: view.reservation.anonymised, type: view.reservation.type, status: view.reservation.status, email: "",
    start: first?.start ?? view.serverNow, end: first?.end ?? view.serverNow,
    slots: first ? Math.round((Date.parse(first.end) - Date.parse(first.start)) / (slotMinutes * 60_000)) : 1,
    priceGrosze: view.reservation.amount, holdExpiresAt: view.reservation.holdExpiresAt ?? "",
    pin: window ? view.ticket!.pin : "", validFrom: window?.from ?? "", validTo: window?.to ?? "",
    entryPath: view.ticket?.entryPath ?? [], paymentStatus: view.payment.status,
    serverNow: view.serverNow, occurrences: view.occurrences, windows: view.ticket?.windows ?? [],
    actions: view.actions, expiredReason: view.reservation.expiredReason, refundedAmount: view.payment.refundedAmount };
}
/** Compute at response receipt, then retain the offset while ticking locally. */
export function countdownDeadline(expiresAt: string, serverNow: string, receivedAt: number): number {
  const offset = Date.parse(serverNow) - receivedAt;
  return Date.parse(expiresAt) - offset;
}
const MESSAGES: Partial<Record<ErrorCode, string>> = {
  too_many_slots: "Wybierz dozwoloną liczbę sąsiednich slotów.",
  too_many_holds: "Masz już zbyt wiele nieopłaconych rezerwacji. Opłać je albo poczekaj, aż wygasną.",
  too_soon: "Na ten termin jest już za późno. Wybierz późniejszą godzinę.",
  too_far: "Ten termin wykracza poza kalendarz rezerwacji.",
  too_few_occurrences: "Wybierz więcej wolnych terminów w serii.",
  maintenance: "Obiekt jest w tym czasie zamknięty na przerwę techniczną.",
  too_late: "Minął termin anulowania lub zmiany rezerwacji.",
  amount_mismatch: "Ten termin ma inną cenę. Wybierz termin w tej samej cenie albo anuluj rezerwację i zarezerwuj nowy.",
};
export function portalError(code: ErrorCode): PortalError {
  const message = MESSAGES[code] ?? ERROR_MESSAGES[code];
  const field = code === "invalid_email" ? "email" : code === "terms_required" ? "consent" : undefined;
  return { error: code, message, details: field ? { [field]: message } : {} };
}
