export type EventDescription = { text: string; severity: "info" | "success" | "warning" | "error" };

/** Fixed Polish copy: never echo arbitrary payloads, PINs, emails or operator reasons. */
export function describeEvent(event: { type: string; payload: Record<string, unknown> }): EventDescription {
  switch (event.type) {
    case "incident.checked_in": return { text: "Klient potwierdził stan obiektu", severity: "success" };
    case "incident.damage_reported": return { text: "Zgłoszono szkodę na obiekcie", severity: "warning" };
    case "credentials.accepted": return { text: "Poprawny kod dostępu", severity: "success" };
    case "credentials.rejected": return { text: "Odrzucono próbę użycia kodu", severity: "warning" };
    case "lock.opened": return { text: event.payload.by === "passage" ? "Otwarto zamek w trybie stałego otwarcia" : event.payload.by === "remote" ? "Operator otworzył zamek zdalnie" : "Otwarto zamek kodem", severity: "success" };
    case "device.tampered": return { text: "Naruszenie zamka", severity: "error" };
    case "lock.passage_changed": return { text: event.payload.until ? "Włączono tryb stałego otwarcia" : "Zakończono tryb stałego otwarcia", severity: "info" };
    case "device.online": return { text: "Urządzenie odzyskało połączenie", severity: "success" };
    case "device.offline": return { text: "Urządzenie utraciło połączenie", severity: "warning" };
    case "device.battery_reported": return { text: "Zaktualizowano stan baterii", severity: "info" };
    case "intercom.called": return { text: "Wezwanie z domofonu", severity: "warning" };
    case "alert.opened": return { text: event.payload.type === "TAMPER" ? "Alarm: naruszenie zamka" : event.payload.type === "DAMAGE" ? "Alarm: zgłoszona szkoda" : event.payload.type === "BRUTE_FORCE" ? "Alarm: wielokrotne błędne próby dostępu" : event.payload.type === "LOW_BATTERY" ? "Alarm: niski poziom baterii" : "Alarm: urządzenie bez połączenia", severity: (event.payload.type === "BRUTE_FORCE" || event.payload.type === "TAMPER") ? "error" : "warning" };
    case "alert.acknowledged": return { text: "Operator przyjął alert", severity: "info" };
    case "alert.resolved": return { text: "Zamknięto alert", severity: "success" };
    case "service_task.created": return { text: "Utworzono zadanie serwisowe", severity: "warning" };
    case "service_task.taken": return { text: "Operator przyjął zadanie serwisowe", severity: "info" };
    case "service_task.completed": return { text: "Zakończono zadanie serwisowe", severity: "success" };
    case "service_task.cancelled": return { text: "Anulowano zadanie serwisowe", severity: "info" };
    case "light.switched": return { text: event.payload.on ? "Włączono oświetlenie" : "Wyłączono oświetlenie", severity: "info" };
    case "reservation.held": return { text: "Utworzono rezerwację oczekującą na płatność", severity: "info" };
    case "reservation.confirmed": return { text: "Potwierdzono rezerwację", severity: "success" };
    case "reservation.anonymised": return { text: "Zanonimizowano dane osobowe rezerwacji", severity: "info" };
    case "reservation.expired": return { text: "Rezerwacja wygasła", severity: "warning" };
    case "reservation.cancelled": return { text: "Anulowano rezerwację", severity: "info" };
    case "reservation.conflicted": return { text: "Rezerwacja wymaga zmiany terminu", severity: "warning" };
    case "occurrence.rebooked": return { text: "Przeniesiono termin rezerwacji", severity: "success" };
    case "payment.succeeded": return { text: "Otrzymano płatność", severity: "success" };
    case "payment.failed": return { text: "Płatność odrzucona", severity: "warning" };
    case "payment.refunded": return { text: "Zwrócono płatność", severity: "info" };
    case "reservation.payment_rejected": return { text: "Płatność po terminie: zlecono zwrot", severity: "warning" };
    case "occurrence.ended": return { text: "Zakończył się termin rezerwacji", severity: "info" };
    case "payment.created": return { text: "Utworzono płatność", severity: "info" };
    case "payment.expired": return { text: "Płatność wygasła", severity: "info" };
    case "access.granted": return { text: "Przygotowano dostęp do obiektu", severity: "info" };
    case "access.activated": return { text: "Aktywowano kod dostępu", severity: "success" };
    case "access.revoked": return { text: "Unieważniono kod dostępu", severity: "info" };
    case "access.service_code_issued": return { text: "Operator wydał kod serwisowy na 30 minut do jednego punktu dostępu", severity: "info" };
    case "access.code_installed": return { text: "Wgrano kod na zamek", severity: "info" };
    case "access.code_removed": return { text: "Usunięto kod z zamka", severity: "info" };
    case "settings.changed": return { text: "Zmieniono ustawienia obiektu", severity: "info" };
    case "secret.changed": return { text: "Zmieniono sekret integracji obiektu", severity: "info" };
    case "calendar.conflict_detected": return { text: "Nowa blokada koliduje z rezerwacją", severity: "warning" };
    case "dev.clock_changed": return { text: "Przestawiono zegar demo", severity: "info" };
    case "job.failed": return { text: "Zadanie systemowe wymaga interwencji", severity: "error" };
    default: return { text: "Zarejestrowano zdarzenie systemowe", severity: "info" };
  }
}
