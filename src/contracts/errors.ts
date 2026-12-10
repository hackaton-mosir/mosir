/**
 * Kody błędów wspólne dla serwera i frontu (docs/plan-pracy.md sekcja 2.1).
 * Zmiana tej listy wymaga poprawienia wszystkich miejsc użycia w tym samym commicie.
 */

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
  service_task_wrong_status: 409,
  already_checked_in: 409,
  outside_access_window: 422,
  invalid_photo: 422,
  photo_too_large: 413,
  too_late: 409,
  setting_version_conflict: 409,
  reservation_anonymised: 410,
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
  terms_required: 422,
  too_many_holds: 422,
  amount_mismatch: 422,
  facility_not_ready: 422,
  plan_invalid: 422,
  paths_in_use: 422,
  plan_version_conflict: 409,
  clock_backwards: 422,
  rate_limited: 429,
  internal_error: 500,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;
export type ErrorStatus = (typeof ERROR_STATUS)[ErrorCode];

export const ERROR_CODES = Object.keys(ERROR_STATUS) as ErrorCode[];

/** Komunikaty dla użytkownika. `{name}` podstawia `formatErrorMessage` z `params`. */
export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  validation_failed: "Sprawdź zaznaczone pola.",
  invalid_signature: "Nieprawidłowy podpis.",
  unauthorized: "Zaloguj się ponownie.",
  forbidden: "Nie masz uprawnień do tej operacji.",
  setting_forbidden: "Ustawienia zmienia administrator szkoły, do której należy obiekt.",
  not_found: "Nie znaleźliśmy tej strony.",
  slot_taken: "Ktoś właśnie zajął ten termin. Wybierz inny.",
  series_changed: "Część terminów serii właśnie się zajęła. Sprawdź listę jeszcze raz.",
  wrong_status: "Tej operacji nie da się już wykonać.",
  service_task_wrong_status: "Status zadania serwisowego uległ zmianie lub nie pozwala na tę operację. Odśwież listę.",
  already_checked_in: "Stan tego terminu został już potwierdzony.",
  outside_access_window: "Zgłoszenie jest dostępne od 10 minut przed początkiem do 5 minut po końcu terminu.",
  invalid_photo: "Dodaj zdjęcie w formacie JPEG, PNG lub WebP.",
  photo_too_large: "Zdjęcie może mieć najwyżej 3 MB.",
  too_late: "Anulować można było do {deadline}.",
  setting_version_conflict: "Ktoś zmienił to ustawienie w międzyczasie. Odśwież stronę.",
  reservation_anonymised: "Dane osobowe tej rezerwacji zostały usunięte po upływie 30 dni. Link nie pozwala już na zarządzanie rezerwacją.",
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
  terms_required: "Zaakceptuj regulamin.",
  too_many_holds: "Masz już {n} nieopłacone rezerwacje. Opłać albo poczekaj, aż wygasną.",
  amount_mismatch: "Kwota płatności się nie zgadza.",
  facility_not_ready: "Obiekt nie jest gotowy do sprzedaży.",
  plan_invalid: "Plan obiektu zawiera błędy.",
  paths_in_use: "Nie można zmienić ścieżek przy aktywnych rezerwacjach.",
  plan_version_conflict: "Ktoś opublikował nowszą wersję planu. Odśwież stronę i nanieś zmiany ponownie.",
  clock_backwards: "Zegara nie cofamy. Użyj resetu.",
  rate_limited: "Za dużo prób. Spróbuj za chwilę.",
  internal_error: "Coś poszło nie tak. Kod zgłoszenia: {errorId}.",
};

export function formatErrorMessage(code: ErrorCode, params: Record<string, string | number> = {}): string {
  return ERROR_MESSAGES[code].replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}

/** Format odpowiedzi błędu każdego endpointu. */
export type ErrorResponse = {
  error: ErrorCode;
  message: string;
  details?: unknown;
  errorId?: string;
};
