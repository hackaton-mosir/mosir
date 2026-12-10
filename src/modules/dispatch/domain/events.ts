export type EventDescription = { text: string; severity: "info" | "success" | "warning" | "error" };

/** Fixed Polish copy: never echo arbitrary payloads, PINs, emails or operator reasons. */
export function describeEvent(event: { type: string; payload: Record<string, unknown> }): EventDescription {
  switch (event.type) {
    case "credentials.accepted": return { text: "Poprawny kod dostępu", severity: "success" };
    case "credentials.rejected": return { text: "Odrzucono próbę użycia kodu", severity: "warning" };
    case "lock.opened": return { text: event.payload.by === "remote" ? "Operator otworzył zamek zdalnie" : "Otwarto zamek kodem", severity: "success" };
    case "device.online": return { text: "Urządzenie odzyskało połączenie", severity: "success" };
    case "device.offline": return { text: "Urządzenie utraciło połączenie", severity: "warning" };
    case "device.battery_reported": return { text: "Zaktualizowano stan baterii", severity: "info" };
    case "intercom.called": return { text: "Wezwanie z domofonu", severity: "warning" };
    case "alert.opened": return { text: event.payload.type === "BRUTE_FORCE" ? "Alarm: wielokrotne błędne próby dostępu" : event.payload.type === "LOW_BATTERY" ? "Alarm: niski poziom baterii" : "Alarm: urządzenie bez połączenia", severity: event.payload.type === "BRUTE_FORCE" ? "error" : "warning" };
    case "alert.acknowledged": return { text: "Operator przyjął alert", severity: "info" };
    case "alert.resolved": return { text: "Zamknięto alert", severity: "success" };
    case "light.switched": return { text: event.payload.on ? "Włączono oświetlenie" : "Wyłączono oświetlenie", severity: "info" };
    case "reservation.held": return { text: "Utworzono rezerwację oczekującą na płatność", severity: "info" };
    case "reservation.confirmed": return { text: "Potwierdzono rezerwację", severity: "success" };
    case "reservation.expired": return { text: "Rezerwacja wygasła", severity: "warning" };
    case "reservation.cancelled": return { text: "Anulowano rezerwację", severity: "info" };
    case "reservation.conflicted": return { text: "Rezerwacja wymaga zmiany terminu", severity: "warning" };
    case "occurrence.rebooked": return { text: "Przeniesiono termin rezerwacji", severity: "success" };
    case "payment.succeeded": return { text: "Otrzymano płatność", severity: "success" };
    case "payment.failed": return { text: "Płatność odrzucona", severity: "warning" };
    case "payment.refunded": return { text: "Zwrócono płatność", severity: "info" };
    case "job.failed": return { text: "Zadanie systemowe wymaga interwencji", severity: "error" };
    default: return { text: "Zarejestrowano zdarzenie systemowe", severity: "info" };
  }
}
