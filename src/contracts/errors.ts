// Kody błędów API. Wspólne dla serwera i frontu (docs/plan-pracy.md sekcja 2.1).
// Zmiana tego pliku wymaga ogłoszenia na czacie zespołu.

export const ERROR_STATUS = {
  validation_failed: 400,
  invalid_signature: 400,
  unauthorized: 401,
  forbidden: 403,
  setting_forbidden: 403,
  not_found: 404,
  slot_taken: 409,
  series_changed: 409,
  wrong_status: 409,
  too_late: 409,
  setting_version_conflict: 409,
  manage_link_expired: 410,
  hold_expired: 410,
  school_time: 422,
  maintenance: 422,
  outside_operator_hours: 422,
  not_aligned: 422,
  too_many_slots: 422,
  too_soon: 422,
  too_far: 422,
  too_few_occurrences: 422,
  type_not_allowed: 422,
  no_price: 422,
  invalid_email: 422,
  consent_required: 422,
  too_many_holds: 422,
  amount_mismatch: 422,
  facility_not_ready: 422,
  plan_invalid: 422,
  paths_in_use: 422,
  clock_backwards: 422,
  rate_limited: 429,
  not_implemented: 501,
  internal_error: 500,
} as const satisfies Record<string, number>;

export type ErrorCode = keyof typeof ERROR_STATUS;
export type ErrorStatus = (typeof ERROR_STATUS)[ErrorCode];

/** Kształt każdej odpowiedzi z błędem. */
export type ApiError = {
  error: ErrorCode;
  message: string;
  details?: unknown;
  errorId?: string;
};

/** Parametry wstawiane w komunikaty, np. `{deadline}`, `{max}`. */
export type ErrorParams = Record<string, string | number>;

const MESSAGES: Record<ErrorCode, string> = {
  validation_failed: "Sprawdź zaznaczone pola.",
  invalid_signature: "Nieprawidłowy podpis.",
  unauthorized: "Zaloguj się ponownie.",
  forbidden: "Nie masz uprawnień do tej operacji.",
  setting_forbidden: "To ustawienie zmienia {owner}.",
  not_found: "Nie znaleźliśmy tej strony.",
  slot_taken: "Ktoś właśnie zajął ten termin. Wybierz inny.",
  series_changed: "Część terminów serii właśnie się zajęła. Sprawdź listę jeszcze raz.",
  wrong_status: "Tej operacji nie da się już wykonać.",
  too_late: "Anulować można było do {deadline}.",
  setting_version_conflict: "Ktoś zmienił to ustawienie w międzyczasie. Odśwież stronę.",
  manage_link_expired: "Link wygasł. Wpisz e-mail, wyślemy aktualne linki.",
  hold_expired: "Czas na płatność minął i termin wrócił do puli.",
  school_time: "W tym czasie obiekt jest zajęty przez szkołę.",
  maintenance: "Obiekt jest wtedy zamknięty: {note}.",
  outside_operator_hours: "Obiekt jest wtedy nieczynny.",
  not_aligned: "Ten termin nie zaczyna się o pełnym slocie.",
  too_many_slots: "Możesz zarezerwować najwyżej {max} sloty naraz.",
  too_soon: "Na ten termin jest już za późno. Rezerwacja najpóźniej {lead} min przed startem.",
  too_far: "Rezerwujemy najwyżej {horizon} dni do przodu.",
  too_few_occurrences: "Seria musi mieć co najmniej {min} terminy.",
  type_not_allowed: "Ten obiekt nie przyjmuje rezerwacji cyklicznych.",
  no_price: "Ten termin nie ma ceny w cenniku.",
  invalid_email: "Wpisz poprawny adres e-mail.",
  consent_required: "Zaakceptuj regulamin rezerwacji.",
  too_many_holds: "Masz już {n} nieopłacone rezerwacje. Opłać albo poczekaj, aż wygasną.",
  amount_mismatch: "Kwota płatności się nie zgadza.",
  facility_not_ready: "Obiekt nie jest gotowy do sprzedaży.",
  plan_invalid: "Plan obiektu zawiera błędy.",
  paths_in_use: "Nie można zmienić ścieżek przy aktywnych rezerwacjach.",
  clock_backwards: "Zegara nie cofamy. Użyj resetu.",
  rate_limited: "Za dużo prób. Spróbuj za chwilę.",
  not_implemented: "Ta funkcja jeszcze nie działa.",
  internal_error: "Coś poszło nie tak. Kod zgłoszenia: {errorId}.",
};

/** Polski komunikat dla kodu błędu. Brakujące parametry zostają jako `{nazwa}`. */
export function errorMessage(code: ErrorCode, params: ErrorParams = {}): string {
  return MESSAGES[code].replace(/\{(\w+)\}/g, (match, key: string) =>
    key in params ? String(params[key]) : match,
  );
}

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === "string" && value in ERROR_STATUS;
}
