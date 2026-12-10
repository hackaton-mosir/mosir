# Plan pracy: kontrakty, zadania, testy, demo, obrona

Trzeci dokument po `docs/krytyka-architektury.md` (co i dlaczego) i `docs/plan-implementacji.md` (jak). Ten mówi **kto, co i kiedy** do zgłoszenia 11.12 o 10:00 oraz jakie kontrakty zamrażamy, żeby cztery osoby mogły pracować równolegle.

Stan repo na 10.12, 13:40: dokumenty architektury, scaffold Next 16, klikalne makiety (`app/makiety`, `components/mockups`, dane w `lib/mock`). Kodu backendu jeszcze nie ma.

**Planowanie kończy się na tym dokumencie.** Każda kolejna godzina planowania to godzina mniej na demo. Nowe pytania rozstrzygamy przy kodzie, a decyzję dopisujemy do README w „Decyzjach projektowych”.

## Spis treści

1. Ustalenia dopasowujące plan do makiet
2. Kontrakty do zamrożenia
3. Harmonogram i linie cięcia
4. Zadania
5. Katalog testów
6. Skrypt demo
7. Pytania jury
8. README
9. Checklista zgłoszenia

---

## 1. Ustalenia dopasowujące plan do makiet

Makiety mają własne typy w `lib/mock/types.ts`. API przyjmuje ich kształt tam, gdzie się da, żeby podłączenie danych polegało na podmianie źródła, a nie na przepisywaniu komponentów.

| Temat | Makiety | Ustalenie | Co zmienić w UI |
| --- | --- | --- | --- |
| Zegar demo | `MOCK_NOW = 2026-12-15T17:40` | Reset ustawia **wt 15.12.2026, 17:00**. Pierwszy termin serii o 18:00 mieści się wtedy w `lead_time` 30 min | Nic |
| Identyfikatory obiektów | `orlik-husarska`, `orlik-krasnicka`, `sala-husarska`, `sala-rury`, `basen-rury`; szkoły `sp-31`, `lo-9` | Te same slugi w seedzie. W URL-ach zawsze slug, a uuid tylko w bazie | Nic |
| Kwoty | `price: 120` (zł) | API zwraca `amount` w **groszach** (`12000`) | `formatAmount(grosze)` w `lib/format.ts` obok `formatPrice` |
| PIN | 4 cyfry | **Długość ustawia operator obiektu**: ustawienie `dlugosc_pinu` (typ `number`, 4–8 cyfr, domyślnie 6, `src/contracts/access.ts`). Panel pokazuje liczbę kombinacji. Zmiana dotyczy nowych rezerwacji. W seedzie obiekty SP 31 mają 4 cyfry (jak w makietach), obiekty IX LO 6 | `PinDisplay` przyjmuje dowolną długość; formularz `PinLengthForm` w ustawieniach |
| Stany slotów | `free`, `taken`, `school`, `closed`, `past` | `free`, `taken`, `school`, `maintenance`, `closed`, `too_soon` (zamiast `past`; obejmuje też 30 min wyprzedzenia). Blokady mają `note` | Zrobione: `SlotGrid` pokazuje opis blokady („wymiana siatek”, „jasełka”) |
| Dni tygodnia serii | `["wt", "czw"]` | Numery ISO `1–7` (poniedziałek = 1) | Mapowanie etykiet w `SeriesForm` |
| Rezerwacja | Płaska, jeden termin | `ManageView` z listą `occurrences` | Adapter: rezerwacja jednorazowa to `occurrences[0]` |
| Kod rezerwacji | `k7Q2-4821` | `shortCode`: 6 znaków base32 ze skrótu id rezerwacji, tylko do wyświetlania | Nic |
| Zdarzenia | `{ id, at, severity, text }` | Feed zwraca ten sam kształt plus `type`. Tekst po polsku składa serwer (`describeEvent`) | Nic |
| Zamki w symulatorze | `codes` z `pin` | Lista kodów **bez PIN-ów** (`ref`, okno, etykieta). Sprawdzanie PIN-u tylko na serwerze | `SimulatorScreen` bez `acceptsPin` po stronie klienta |

Scenariusze w seedzie, zgodnie z makietami:

| Scenariusz | Obiekt | Dane |
| --- | --- | --- |
| S1, S2 | `orlik-husarska` | Wt 15.12, 19:00–20:00 wolne |
| S3 | `sala-husarska` | Potwierdzona rezerwacja sob 19.12, 10:00–11:30; dyrektor dodaje dzień otwarty 9:00–14:00 |
| S4 | `sala-husarska` | Wt i czw 18:00–19:30, 15.12–28.01. Na 14 terminów: 2 zajęte przez szkołę (17.12 jasełka, 14.01 zawody), 2 zamknięte przez operatora (24.12 Wigilia, 31.12 Sylwester). Podgląd pokaże 10 do kupienia i 4 z powodem |
| S6, S7 | `orlik-krasnicka` | Kłódka bramy z baterią 18% (alert od razu), a na niej wpisujemy 5 złych PIN-ów |
| S8 | `orlik-krasnicka` | Potwierdzona rezerwacja wt 15.12, 20:00–21:00, światło; przewijamy do 21:04 i 21:06 |
| Kolorki panelu | `sala-husarska` | Zamek wejścia bocznego offline (jak w makiecie) |

`docs/plan-implementacji.md` sekcja 17 jest zaktualizowana do tych dat.

---

## 2. Kontrakty do zamrożenia

Zamrażamy je w pierwszej godzinie. Później zmiana wymaga ogłoszenia na czacie zespołu i poprawienia wszystkich miejsc użycia w tym samym commicie.

### 2.1 Kody błędów (`src/contracts/errors.ts`)

| Kod | HTTP | Komunikat dla użytkownika |
| --- | --- | --- |
| `validation_failed` | 400 | Sprawdź zaznaczone pola. (`details`: błędy pól z zod) |
| `invalid_signature` | 400 | (webhook, bez komunikatu dla użytkownika) |
| `unauthorized` | 401 | Zaloguj się ponownie. |
| `forbidden` | 403 | Nie masz uprawnień do tej operacji. |
| `setting_forbidden` | 403 | To ustawienie zmienia {szkoła / operator MOSiR}. |
| `not_found` | 404 | Nie znaleźliśmy tej strony. |
| `slot_taken` | 409 | Ktoś właśnie zajął ten termin. Wybierz inny. |
| `series_changed` | 409 | Część terminów serii właśnie się zajęła. Sprawdź listę jeszcze raz. (`details`: nowy podgląd) |
| `wrong_status` | 409 | Tej operacji nie da się już wykonać. |
| `too_late` | 409 | Anulować można było do {deadline}. |
| `setting_version_conflict` | 409 | Ktoś zmienił to ustawienie w międzyczasie. Odśwież stronę. |
| `manage_link_expired` | 410 | Link wygasł. Wpisz e-mail, wyślemy aktualne linki. |
| `hold_expired` | 410 | Czas na płatność minął i termin wrócił do puli. (`details`: 3 propozycje) |
| `school_time` | 422 | W tym czasie obiekt jest zajęty przez szkołę. |
| `maintenance` | 422 | Obiekt jest wtedy zamknięty: {note}. |
| `outside_operator_hours` | 422 | Obiekt jest wtedy nieczynny. |
| `not_aligned` | 422 | Ten termin nie zaczyna się o pełnym slocie. |
| `too_many_slots` | 422 | Możesz zarezerwować najwyżej {max} sloty naraz. |
| `too_soon` | 422 | Na ten termin jest już za późno. Rezerwacja najpóźniej {lead} min przed startem. |
| `too_far` | 422 | Rezerwujemy najwyżej {horizon} dni do przodu. |
| `too_few_occurrences` | 422 | Seria musi mieć co najmniej {min} terminy. |
| `type_not_allowed` | 422 | Ten obiekt nie przyjmuje rezerwacji cyklicznych. |
| `no_price` | 422 | Ten termin nie ma ceny w cenniku. |
| `invalid_email` | 422 | Wpisz poprawny adres e-mail. |
| `terms_required` | 422 | Zaakceptuj regulamin rezerwacji. |
| `too_many_holds` | 422 | Masz już {n} nieopłacone rezerwacje. Opłać albo poczekaj, aż wygasną. |
| `amount_mismatch` | 422 | (webhook) |
| `facility_not_ready` | 422 | Obiekt nie jest gotowy do sprzedaży. (`details`: braki) |
| `plan_invalid` | 422 | (`details`: lista `{ code, line, column, message }`) |
| `paths_in_use` | 422 | Nie można zmienić ścieżek przy aktywnych rezerwacjach. |
| `clock_backwards` | 422 | (dev) Zegara nie cofamy. Użyj resetu. |
| `rate_limited` | 429 | Za dużo prób. Spróbuj za chwilę. |
| `internal_error` | 500 | Coś poszło nie tak. Kod zgłoszenia: {errorId}. |

Format odpowiedzi błędu: `{ error: ErrorCode, message: string, details?: unknown, errorId?: string }`.

### 2.2 API: kształty odpowiedzi (`src/contracts/api/*.ts`, zod)

Wszystkie czasy to ISO 8601 w UTC (`Z`), kwoty to grosze. Każda odpowiedź zawiera `serverNow` (licznik w przeglądarce, plan-implementacji sekcja 16).

```ts
// GET /api/v1/facilities?type=orlik|sala|basen&date=YYYY-MM-DD
type FacilityCard = {
  slug: string; name: string; type: 'orlik' | 'sala' | 'basen';
  school: { name: string; district: string };
  address: string; district: string;
  disciplines: string[]; amenities: string[]; photoHue: number; notice?: string;
  priceFromPerHour: number;          // grosze
  slotMinutes: number; maxSlots: number;
  bookable: boolean;                 // false: basen „wkrótce”, obiekt niegotowy
  nextFree: SlotDto[];               // maks. 3, od teraz
};
type FacilitiesResponse = { serverNow: string; items: FacilityCard[] };

// GET /api/v1/facilities/[slug]
type FacilityDetail = FacilityCard & {
  description: string; rulesMarkdown?: string; mapPin: { x: number; y: number };
  entryPath: string[];               // „Brama od ul. Husarskiej — wpisz PIN”, z planu
  bookingTypes: ('single' | 'recurring')[];
  leadMinutes: number; horizonDays: number; seriesHorizonDays: number; holdMinutes: number;
};

// GET /api/v1/facilities/[slug]/availability?from=YYYY-MM-DD&days=7   (days ≤ 14)
type SlotState = 'free' | 'taken' | 'school' | 'maintenance' | 'closed' | 'too_soon';
type SlotDto = { start: string; end: string; state: SlotState; amount?: number; note?: string };
type AvailabilityResponse = { serverNow: string; days: { date: string; slots: SlotDto[] }[] };

// POST /api/v1/facilities/[slug]/series-preview
type SeriesPreviewRequest = { weekdays: number[]; timeFrom: string; slots: number; dateFrom: string; dateTo: string };
type SeriesPreviewResponse = {
  serverNow: string;
  occurrences: { start: string; end: string; state: SlotState; amount?: number; note?: string }[];
  freeCount: number; totalAmount: number;   // tylko wolne
};

// POST /api/v1/reservations     nagłówek Idempotency-Key: <uuid>
type CreateReservationRequest =
  | { type: 'single'; facilitySlug: string; start: string; slots: number; email: string; termsAccepted: true }
  | { type: 'recurring'; facilitySlug: string; weekdays: number[]; timeFrom: string; slots: number;
      dateFrom: string; dateTo: string; expectedStarts: string[]; email: string; termsAccepted: true };
type CreateReservationResponse = {
  serverNow: string; reservationId: string; shortCode: string; status: 'held';
  holdExpiresAt: string; amount: number;
  occurrences: { id: string; start: string; end: string; amount: number }[];
  manageUrl: string;                 // /r/<token>
  paymentUrl: string | null;         // null: bramka nie odpowiedziała, przycisk „Zapłać” na /r/<token>
};

// GET /api/v1/manage/[token]
type ManageView = {
  serverNow: string;
  reservation: {
    id: string; shortCode: string; type: 'single' | 'recurring';
    status: 'held' | 'confirmed' | 'expired' | 'cancelled' | 'completed';
    expiredReason?: 'no_payment' | 'school_block';
    facility: { slug: string; name: string; address: string };
    amount: number; holdExpiresAt?: string;
  };
  occurrences: {
    id: string; start: string; end: string; amount: number;
    status: 'active' | 'completed' | 'cancelled' | 'conflicted' | 'rebooked' | 'refunded';
    conflict?: { note: string; decideBy: string; proposals: { start: string; end: string }[] };
  }[];
  payment: { status: 'pending' | 'paid' | 'expired' | 'failed' | 'refunded' | 'partially_refunded'; refundedAmount: number };
  ticket?: { pin: string; windows: { from: string; to: string }[]; entryPath: string[] };  // tylko confirmed
  actions: { pay: boolean; cancel: { allowed: boolean; until?: string; refundAmount?: number } };
};

// POST /api/v1/manage/[token]/pay                      → { paymentUrl }
// POST /api/v1/manage/[token]/cancel { occurrenceIds? } → { refundAmount }
// POST /api/v1/manage/[token]/occurrences/[id]/rebook { start } → ManageView
// POST /api/v1/manage/[token]/occurrences/[id]/refund          → ManageView
```

Webhook testowej bramki:

```
POST /api/v1/payments/mock/webhook
X-Mock-Signature: t=<unix_s>,v1=<hex HMAC_SHA256(MOCK_GATEWAY_SECRET, t + "." + rawBody)>
{ "eventId": "evt_…", "externalId": "mock_…", "status": "paid" | "failed", "amount": 12000, "currency": "PLN" }
```

Panel:

```ts
// GET /api/v1/panel/facilities/[id]/settings
type SettingItem = {
  key: string; type: 'weekly_schedule' | 'date_blocks' | 'date_list' | 'price_table' | 'duration' | 'number';
  label: string; help?: string; owner: 'school' | 'operator'; editable: boolean;
  value: unknown; version: number; limits?: { min?: number; max?: number };
};
// PUT /api/v1/panel/facilities/[id]/settings/[key] { value, expectedVersion } → { version, conflicts: number }
//   conflicts: ile terminów stało się kolizyjnych (S3: komunikat „1 rezerwacja dostała propozycję zmiany”)

// GET /api/v1/panel/facilities/[id]/reservations?from&to
type WeekView = {
  blocks: { start: string; end: string; kind: 'school' | 'maintenance'; note?: string }[];
  occurrences: { id: string; reservationShortCode: string; start: string; end: string;
                 status: string; paymentStatus: string; holdExpiresAt?: string }[];
};
```

Dyspozytor:

```ts
// GET /api/v1/dispatch/overview
type DispatchOverview = {
  serverNow: string;
  facilities: {
    slug: string; name: string; light: 'on' | 'off' | null;
    current?: { shortCode: string; start: string; end: string };
    next?: { shortCode: string; start: string; end: string };
    devices: { id: string; name: string; online: boolean; locked?: boolean; batteryPct?: number }[];
  }[];
  alerts: { id: string; type: 'BRUTE_FORCE' | 'LOW_BATTERY' | 'OFFLINE'; severity: 'warning' | 'error';
            facilitySlug: string; deviceName: string; openedAt: string; status: 'open' | 'acknowledged' }[];
  intercomCalls: { id: string; facilitySlug: string; at: string }[];
};
// GET /api/v1/dispatch/feed?since=<ISO>  → { serverNow, events: { id, at, type, severity, text }[] }
//   klient wysyła since = ostatnie at − 30 s i odrzuca duplikaty po id
// POST /api/v1/dispatch/devices/[id]/unlock { reason } → 204
```

Dev:

```ts
// GET  /api/v1/dev/clock                  → { now, offsetMinutes }
// POST /api/v1/dev/clock { set: ISO }      → { from, to, jobsRun }
// POST /api/v1/dev/clock/advance { minutes } → { from, to, jobsRun }
// POST /api/v1/dev/reset                   → { now }
// GET  /api/v1/dev/sim/devices?facility=slug
type SimDevice = {
  id: string; name: string; facilitySlug: string; kind: 'lock' | 'switch' | 'intercom';
  online: boolean; locked?: boolean; batteryPct?: number; keypadLockedUntil?: string; switchOn?: boolean;
  codes?: { ref: string; from: string; to: string; label: string }[];   // bez PIN-ów
};
// POST /api/v1/dev/sim/devices/[id]/keypad { pin }
//   → { result: 'opened' | 'rejected', reason?: 'unknown_code' | 'outside_window' | 'keypad_locked' }
// POST …/connectivity { online } · …/battery { pct } · …/intercom {}
// POST /api/v1/dev/gateway/[sessionId]/pay | fail | resend-webhook
```

### 2.3 Zdarzenia (`src/contracts/events.ts`)

Payload nigdy nie zawiera e-maila ani PIN-u. Wspólne pola (`id`, `occurredAt`, `facilityId`, `subjectId`, `correlationId`, `causationId`) dokłada `emit`.

| Zdarzenie | Payload | Emituje |
| --- | --- | --- |
| `settings.changed` | `key, version, owner` | settings |
| `calendar.conflict_detected` | `occurrenceIds[], blockKey, note` | calendar |
| `reservation.held` | `reservationId, type, occurrences[{id,start,end}], holdExpiresAt, amount` | booking |
| `reservation.confirmed` | `reservationId, occurrences[{id,start,end}]` | booking |
| `reservation.expired` | `reservationId, reason: 'no_payment' \| 'school_block'` | booking |
| `reservation.payment_rejected` | `reservationId, paymentId, reason: 'late_payment' \| 'duplicate'` | booking |
| `reservation.cancelled` | `reservationId, occurrenceIds[], by: 'customer' \| 'staff', reason` | booking |
| `reservation.conflicted` | `reservationId, occurrenceIds[]` | booking |
| `occurrence.rebooked` | `reservationId, oldOccurrenceId, newOccurrence{id,start,end}` | booking |
| `occurrence.ended` | `reservationId, occurrenceId` | booking |
| `payment.created`, `.succeeded`, `.failed`, `.expired` | `paymentId, reservationId, amount?` | payments |
| `payment.refunded` | `refundId, paymentId, amount, reason` | payments |
| `access.granted`, `.activated`, `.revoked` | `grantId, reservationId, reason?` | access |
| `access.code_installed`, `.code_removed` | `deviceId, assignmentId, from, to` | access |
| `credentials.accepted` | `deviceId, grantId` | access |
| `credentials.rejected` | `deviceId, reason` | access |
| `lock.opened` | `deviceId, by: 'credential' \| 'remote', operatorId?, reason?` | access |
| `device.online`, `.offline` | `deviceId` | access |
| `device.battery_reported` | `deviceId, pct` | access |
| `intercom.called` | `deviceId` | access |
| `alert.opened`, `.acknowledged`, `.resolved` | `alertId, type, deviceId` | dispatch |
| `light.switched` | `on` | dispatch |
| `job.failed` | `jobId, type, attempts, error` | core |
| `dev.clock_changed` | `from, to` | core |

### 2.4 Podpięcie handlerów (`src/composition.ts`)

Kolejność w wierszu jest kolejnością wywołań. Wszystkie handlery działają w transakcji zdarzenia.

| Zdarzenie | Handlery |
| --- | --- |
| `settings.changed` | `calendar.onSettingsChanged` (przelicza blokady, jeśli klucz jest użyty w `calendar`) |
| `calendar.conflict_detected` | `booking.onConflictDetected` |
| `reservation.held` | `access.onHeld` (grant `pending`) |
| `payment.succeeded` | `booking.onPaymentSucceeded` (CAS, emituje `confirmed` albo `payment_rejected`) |
| `reservation.payment_rejected` | `payments.onPaymentRejected` (zwrot) |
| `reservation.confirmed` | `access.onConfirmed`, `notify.onConfirmed` (bilet, przypomnienia), `dispatch.onScheduleChanged` (zadania światła) |
| `reservation.expired` | `payments.onReservationExpired`, `access.onReservationClosed`, `notify.onExpired` |
| `reservation.cancelled` | `payments.onCancelled`, `access.onOccurrencesRemoved`, `notify.onCancelled`, `dispatch.onScheduleChanged` |
| `reservation.conflicted` | `access.onOccurrencesRemoved`, `notify.onConflicted`, `dispatch.onScheduleChanged` |
| `occurrence.rebooked` | `access.onOccurrenceAdded`, `notify.onRebooked`, `dispatch.onScheduleChanged` |
| `payment.refunded` | `notify.onRefunded` |
| `credentials.rejected` | `dispatch.onRejected` (5 w 10 min → alert) |
| `device.battery_reported` | `dispatch.onBattery` |
| `device.online` | `access.onDeviceOnline` (rekoncyliacja), `dispatch.onDeviceOnline` (zamyka alert `OFFLINE`) |
| `intercom.called` | `dispatch.onIntercom` |

### 2.5 Zadania (`job.type`)

| Typ | Payload | `run_at` | `dedupe_key` | Handler |
| --- | --- | --- | --- | --- |
| `booking.hold_expired` | `reservationId` | `hold_expires_at` | `hold:<id>` | booking |
| `booking.occurrence_ended` | `occurrenceId` | koniec terminu | `occ-end:<id>` | booking |
| `booking.conflict_deadline` | `occurrenceId` | start terminu | `conflict:<id>` | booking |
| `notify.send` | `kind, reservationId, occurrenceIds?` | teraz albo start − 2 h (przypomnienie) | `mail:<kind>:<id>` | notify |
| `payments.refund` | `refundId` | teraz | `refund:<id>` | payments |
| `payments.cancel_session` | `paymentId` | teraz | `cancel-session:<id>` | payments |
| `access.reconcile_device` | `deviceId` | teraz | `reconcile:<deviceId>` | access |
| `access.window_ended` | `assignmentIds[]` | koniec okna | `window-end:<grant>:<occ>` | access |
| `calendar.extend_horizon` | — | codziennie 03:00 | `horizon:<data>` | calendar |
| `dispatch.evaluate_lights` | `facilityId` | `start − 10 min`, `end + 5 min` | `lights:<facility>:<czas>` | dispatch |
| `dispatch.check_offline` | — | co minutę | `offline-check` | dispatch |
| `privacy.anonymize` | — | codziennie 04:00 | `anonymize:<data>` | booking |

`ctx.schedule` z istniejącym `dedupe_key` w stanie `pending` nie robi nic (`ON CONFLICT DO NOTHING`).

### 2.6 Publiczne API modułów

Sygnatury z `docs/plan-implementacji.md` sekcje 7–11 są obowiązujące. Do zamrożenia w H0 dochodzą zapytania dla stron i dyspozytora:

```ts
booking.manageView(ctx, token): Promise<ManageView>
booking.weekView(ctx, facilityId, from, to): Promise<WeekView>
booking.currentAndNext(ctx, facilityId): Promise<{ current?: …; next?: … }>
access.ticket(ctx, reservationId): Promise<ManageView['ticket']>
access.deviceStatuses(ctx, facilityId): Promise<…>
dispatch.overview(ctx): Promise<DispatchOverview>
events.feed(ctx, { since, facilityId? }): Promise<FeedItem[]>
facilities.cards(ctx, filter): Promise<FacilityCard[]>
facilities.detail(ctx, slug): Promise<FacilityDetail>
```

W H0 każda z tych funkcji istnieje i zwraca dane z `lib/mock` przekształcone do kontraktu. Front od razu pracuje na prawdziwych endpointach, a backend podmienia implementację pod spodem.

---

## 3. Harmonogram i linie cięcia

Godziny zakładają start o 14:30. Jeśli szkoła zamyka salę wcześniej, przesuwamy wszystko, ale kolejność i linie cięcia zostają.

| Godzina | Faza | Cel |
| --- | --- | --- |
| 14:30–15:30 | **F0** wszyscy razem | Kontrakty z sekcji 2 w kodzie, schemat i migracja, szkielet rdzenia, CI, porządki (zadania T01–T07) |
| 15:30–20:30 | **F1** cztery tory | Rdzeń, kalendarz, hold, płatność, dostęp, symulator, portal S1, plan i seed |
| **20:30** | **Checkpoint 1** | S1 i S2 przechodzą w przeglądarce i w teście HTTP |
| 20:30–01:30 | **F2** | S3, S4, dyspozytor (S6–S8), panel, maile, README |
| **23:30** | **Checkpoint 2** | S3 działa, S4 ma przynajmniej podgląd, dyspozytor pokazuje alerty |
| **01:30** | **Zamrożenie funkcji** | Nic nowego. Niedokończone ekrany znikają z nawigacji |
| 01:30–02:30 | **F3** | Czysty build, lint, testy, świeży klon z `docker compose up` |
| 02:30–07:00 | Sen na zmiany | Minimum dwie osoby śpią 02:30–06:00, dwie 03:30–07:00. Zmęczony zespół źle broni projektu |
| 07:00–09:00 | **F4** | Nagranie zapasowego wideo, dwie próby demo, README do końca, pytania jury |
| **09:00** | **Zamrożenie kodu** | Tylko README i poprawki literówek |
| **09:30** | **Zgłoszenie** | Tag `v1.0`, sprawdzenie repo na GitHubie, wysłanie linku |
| 10:00 | Termin | — |

### Linie cięcia

| Kiedy | Jeśli… | To tniemy |
| --- | --- | --- |
| 20:30 | S1 albo S2 nie przechodzi | Dyspozytor (B6–B9) wypada całkowicie. Osoba B pomaga w torze, który blokuje. Maile zamieniamy na sam bilet na ekranie |
| 23:30 | S3 nie działa | Rebook i zwrot przy konflikcie (A8): zostaje samo oznaczenie terminu i lista propozycji, bez przycisków |
| 23:30 | S4 nie ma zakupu | Zostaje podgląd serii z powodami. Zakup pokazujemy z seeda (seria już kupiona) |
| 23:30 | Dyspozytor bez alertów | Zostaje tylko S6 (alert po 5 próbach) na prostej liście. Światło i domofon wypadają |
| 01:30 | Panel ustawień niedokończony | Zostaje tylko formularz `blokady_szkoly` (S3). Reszta ustawień jest tylko do odczytu |
| zawsze | Nowy pomysł | Pytanie kontrolne: „czy to poprawi demo S1/S2 albo odpowiedź na pytanie jury?”. Jeśli nie, trafia do README jako następny krok |

---

## 4. Zadania

Tory: **A** rdzeń, kalendarz, rezerwacje · **B** płatności, dostęp, symulator, dyspozytor · **C** front portalu i panelu · **D** plany, ustawienia, seed, dev, testy scenariuszy, README.

„Gotowe” zawsze oznacza też: lint i typy czyste, test z kolumny „Test” przechodzi, commit na `main` (`git pull --ff-only` przed pushem).

### F0: 14:30–15:30, wszyscy razem

| ID | Kto | Zadanie | Gotowe, gdy |
| --- | --- | --- | --- |
| T01 | D | Porządki: `.nvmrc` (22.13+), `engines`, `.gitattributes` (`* text=auto eol=lf`), usunięcie `scripts/*-tmp.mjs`, `shadcn` do dev, nowe zależności (plan-implementacji sekcja 1) | `npm ci` bez `EBADENGINE` |
| T02 | D | `docker-compose.yml` (postgres, migrate, web, worker), `drizzle.config.ts`, `src/core/db.ts` z pulą w `globalThis`, `src/core/env.ts` | `docker compose up postgres` i `npm run db:migrate` działają |
| T03 | A | Schemat Drizzle wszystkich tabel i ręczna migracja (`btree_gist`, dwa `EXCLUDE`, `CHECK`) | Migracja przechodzi na czystej bazie |
| T04 | C | `src/contracts/api/*.ts` (sekcja 2.2) i `errors.ts` (2.1) | Typy importowalne z frontu |
| T05 | A | `src/contracts/events.ts` (2.3), szkielety `ctx.ts`, `clock.ts`, `time.ts`, `events.ts`, `jobs.ts`, `locks.ts`, `errors.ts` z sygnaturami | `tsc` przechodzi |
| T06 | C | `src/server/http.ts` (`route()`), endpointy z 2.6 zwracające dane z `lib/mock` | `curl /api/v1/facilities` zwraca dane w kształcie kontraktu |
| T07 | D | CI: `typecheck` z `next typegen`, `lint`, `deps`, `test`, `next build`, usługa postgres | Zielony build na `main` |

### F1: 15:30–20:30

| ID | Kto | Zadanie | Zależy od | Test | Czas |
| --- | --- | --- | --- | --- | --- |
| A1 | A | `time.ts`: konwersje lokalne, `eachLocalDay`, odrzucanie okna DST | T05 | U-T1–U-T4 | 1 h |
| A2 | A | Zegar w bazie, `emit` z handlerami i limitem głębokości, kolejka zadań z `SKIP LOCKED`, `advance` krokami, `retry_after` | T03, T05 | U-C1, I-J1–I-J3 | 1,5 h |
| A3 | A | Kalendarz: siatka slotów, `checkPeriods`, `occupy`, `release`, `freeSlots`. Podmiana mocka w `/availability` | A1, T03 | U-S1–U-S6, I-K1 | 1,5 h |
| A4 | A | Cennik: `quote` z kawałkami 15 min i jednym zaokrągleniem | A1 | U-P1–U-P3 | 0,5 h |
| A5 | A | `booking.hold` (kroki 1–16), `Idempotency-Key`, limit holdów | A2, A3, A4 | I-R1–I-R5 | 1,5 h |
| A6 | A | Wygaśnięcie (budzik i krok 7 holda), potwierdzenie z CAS | A5 | I-R6–I-R8 | 1 h |
| B1 | B | `PaymentProvider`, testowa bramka (tabela, sesja, strona `/dev/bramka/[id]` z makiety `PaymentScreens`) | T03 | U-W1 | 1 h |
| B2 | B | Webhook: surowe body, podpis, `FOR UPDATE`, CAS, kwota, idempotencja, spóźniona i podwójna wpłata | B1, A6 | I-W1–I-W5 | 1,5 h |
| B3 | B | Dostęp: grant, PIN (HMAC, słabe PIN-y, kolizje, `key_version`), przydziały | A2 | U-A1–U-A4, I-A1 | 1,5 h |
| B4 | B | Sterownik `sim`, tabele symulatora, rekoncyliacja, endpointy klawiatury i łączności | B3 | I-A2–I-A4 | 1,5 h |
| B5 | B | `/dev/symulator` na komponentach z makiety (`SimulatorScreen`, `LockKeypad`) | B4 | ręcznie | 1 h |
| C1 | C | `formatAmount`, klient `fetch` z `serverNow` i mapowaniem błędów na komunikaty | T04 | U-F1 | 0,5 h |
| C2 | C | `/`: lista kart z `nextFree` (komponent serwerowy w `<Suspense>`) | T06, C1 | ręcznie | 1 h |
| C3 | C | `/o/[slug]`: `DayStrip`, `SlotGrid`, zaznaczanie do `max_slots`, odświeżanie co 60 s | C2 | ręcznie | 1,5 h |
| C4 | C | `/o/[slug]/rezerwuj`: e-mail, regulamin, `Idempotency-Key`, obsługa `slot_taken` | C3 | ręcznie | 1 h |
| C5 | C | `/r/[token]`: `held` z licznikiem, `confirmed` z biletem (PIN o długości z ustawień obiektu, okna, ścieżka), `expired` z propozycjami | C4 | ręcznie, potem E2E | 1,5 h |
| D1 | D | Ładowarka planu: YAML, scalenie z szablonem, zod ze składanych sekcji, linie błędów, walidacja semantyczna | T05 | U-L1–U-L6 | 2 h |
| D2 | D | Typy ustawień, zapis z `expectedVersion`, `owner`, nadawanie `id` blokadom | D1 | U-L7, I-U1 | 1 h |
| D3 | D | Plany YAML 5 obiektów (2 szablony), seed struktury: szkoły, użytkownicy, obiekty, zasoby, urządzenia, ustawienia | D1, D2 | ręcznie | 1,5 h |
| D4 | D | `/dev`: zegar, reset (< 3 s), skróty scenariuszy; logowanie do panelu z listy; `proxy.ts` | A2, D3 | ręcznie | 1 h |

**Do 20:30 D dokłada do seeda rezerwacje** (S3, S8, zajętość kalendarzy) przez `booking.hold` i symulowany webhook, gdy tylko A5, A6 i B2 są na `main`.

### F2: 20:30–01:30

| ID | Kto | Zadanie | Test | Czas |
| --- | --- | --- | --- | --- |
| A7 | A | `recomputeBlocks` przez różnicę, konflikt, propozycje po wstawieniu blokad, przypadek holda nieopłaconego | I-K2–I-K5 | 2 h |
| A8 | A | Rebook i zwrot terminu kolizyjnego, `conflict_deadline` | I-K6, I-K7 | 1 h |
| A9 | A | Seria: rozwinięcie, podgląd, zakup z `expectedStarts`, `series_changed` | U-R1–U-R3, I-R9 | 1,5 h |
| B6 | B | Alerty: 5 błędnych prób, bateria < 20% z zadaniem serwisu, offline; deduplikacja | I-D1–I-D3 | 1,5 h |
| B7 | B | Światło wyzwalane stanem, domofon, zdalne otwarcie z powodem | I-D4, I-D5 | 1,5 h |
| B8 | B | `/dyspozytor`: overview i feed z zakładką 30 s, karty obiektów, alerty, domofon | ręcznie | 1,5 h |
| B9 | B | (opcja) Kod serwisowy S7: grant `service` 30 min na jeden punkt | I-D6 | 1 h |
| C6 | C | Panel: formularze ustawień z makiet podpięte pod API, `owner` i `editable`, błędy przy polach, komunikat o liczbie konfliktów | ręcznie | 1,5 h |
| C7 | C | Panel: widok tygodnia (`WeekView`) i dziennik zdarzeń | ręcznie | 1 h |
| C8 | C | `/r/[token]` w stanie konfliktu (propozycje, rebook, zwrot); tryb „Co tydzień” na `/o/[slug]` (`SeriesForm`, `SeriesPreview`) | ręcznie | 1,5 h |
| D5 | D | Maile: szablony, `DevInboxTransport`, `/dev/poczta` | I-N1 | 1 h |
| D6 | D | Testy scenariuszy przez HTTP: S1, S2, S3, S4 | H-S1–H-S4 | 1,5 h |
| D7 | D | README: wersja robocza z sekcji 8 | — | 2 h |

### F3 i F4: 01:30–09:00

| ID | Kto | Zadanie |
| --- | --- | --- |
| Z1 | A | Czysty `next build`, zero ostrzeżeń lint, `depcruise` bez naruszeń, wszystkie testy zielone |
| Z2 | D | Świeży klon na innym laptopie: `git clone`, `docker compose up`, przejście S1 i S2 według README |
| Z3 | C | Playwright S1 na 390 px (jeśli zdążymy) |
| Z4 | B | Przegląd bezpieczeństwa: brak sekretów w repo, `/dev` niedostępne bez flagi, panel bez PIN-ów, logi bez e-maili |
| Z5 | wszyscy | Nagranie zapasowego wideo S1, S2, S3 i dyspozytora (OBS albo nagrywanie ekranu, plik w repo `docs/demo.mp4` albo link w README) |
| Z6 | wszyscy | Dwie próby demo z zegarem w ręku, każda z resetem przed startem |
| Z7 | D | README do końca, diagramy, sekcja „AI w projekcie” z listą błędów AI, które złapaliśmy |

---

## 5. Katalog testów

Nazwy plików: `*.test.ts` obok kodu (unit), `tests/integration/*.int.test.ts` (z bazą), `tests/http/*.http.test.ts` (scenariusze), `tests/e2e/*.spec.ts` (Playwright).

### Jednostkowe

| ID | Moduł | Przypadek |
| --- | --- | --- |
| U-T1 | time | `localToInstant('2026-12-15', '19:00')` = `18:00Z` (zima) |
| U-T2 | time | `localToInstant('2027-04-06', '18:00')` = `16:00Z` (lato) |
| U-T3 | time | `eachLocalDay` przez 28.03.2027 i 31.10.2027 zwraca każdą datę dokładnie raz |
| U-T4 | time | Godzina 02:30 w planie daje błąd `not_allowed_dst_window` |
| U-C1 | core | `emit` z pętlą zdarzeń przerywa po 8 poziomach |
| U-S1 | calendar | `overlaps`: styk `[19,20)` i `[20,21)` nie koliduje; zawieranie, identyczne, częściowe kolidują |
| U-S2 | calendar | Siatka z okna 15:30–22:00 i slotu 90 min: 15:30, 17:00, 18:30, 20:00 |
| U-S3 | calendar | Slot nachodzący na blokadę szkoły ma stan `school` i jej `note` |
| U-S4 | calendar | Hold z `expires_at <= now` jest w widoku `free` |
| U-S5 | calendar | Start wcześniejszy niż `now + lead_time` daje `too_soon` |
| U-S6 | calendar | Dzień z `dni_wolne_od_szkoly` nie ma bloku 8–15 |
| U-P1 | pricing | 19:00–20:00 po 120 zł/h daje 12000 |
| U-P2 | pricing | 17:30–19:00 przez granicę 18:00 (80 zł do 18:00, 120 zł po) daje 4000 + 12000 = 16000 |
| U-P3 | pricing | Kawałek bez wiersza daje `no_price` |
| U-R1 | booking | Seria wt i czw 15.12–28.01 ma 14 terminów |
| U-R2 | booking | Seria przez 28.03.2027 ma start 18:00 lokalnie przed i po zmianie czasu |
| U-R3 | booking | Maszyna stanów odrzuca `expired → confirmed` i `cancelled → active` |
| U-A1 | access | PIN deterministyczny dla tego samego grantu i wersji, długość z `dlugosc_pinu` (4, 6 i 8 cyfr) |
| U-A2 | access | `123456` i `111111` zwiększają `pin_version` |
| U-A3 | access | Okno grantu to `[start − 10 min, end + 5 min]` |
| U-A4 | access | Zmiana `key_version` zmienia PIN tylko dla nowych grantów |
| U-W1 | payments | Podpis: poprawny przechodzi; zmieniony bajt, stary `t` (> 300 s) i zła długość odrzucone |
| U-L1–U-L6 | plans | Każdy kod błędu planu z linią; scalenie z szablonem; nieznana sekcja `lighting`; `slot: 50m` daje `not_aligned` |
| U-L7 | settings | `weekly_schedule` z nakładającymi się przedziałami odrzucony |
| U-F1 | lib/format | `formatAmount(12050)` = „120,50 zł” |

### Integracyjne (prawdziwy Postgres)

| ID | Przypadek |
| --- | --- |
| I-K1 | **Constraint:** surowy INSERT rezerwacji w czasie szkoły z pominięciem aplikacji kończy się `23P01`. To główny dowód dla jury |
| I-K2 | Dzień otwarty nachodzący na stały grafik szkoły zapisuje się bez błędu (dwa constrainty) |
| I-K3 | Blokada na potwierdzony termin: termin `conflicted`, wiersz kalendarza nieaktywny, zdarzenie, zadanie maila |
| I-K4 | Blokada na jeden termin serii: reszta serii zostaje `active` |
| I-K5 | Propozycje nie zawierają czasu nowej blokady |
| I-K6 | Rebook: nowy termin aktywny, stary `rebooked` z `replaced_by_id`, nowe okno w grancie |
| I-K7 | Brak decyzji do startu: `conflict_deadline` robi pełny zwrot za termin |
| I-R1 | **Wyścig:** 2 równoległe holdy na ten sam slot z dwóch połączeń dają dokładnie jeden sukces i jedno `slot_taken` |
| I-R2 | Ten sam `Idempotency-Key` dwa razy daje tę samą rezerwację |
| I-R3 | Czwarty hold na ten sam e-mail daje `too_many_holds` |
| I-R4 | Hold w czasie szkoły daje 422 `school_time` (przez API) |
| I-R5 | Hold na slot z wygasłym, nieprzetworzonym holdem przechodzi, a stary hold staje się `expired` |
| I-R6 | Po przewinięciu o 15 min: rezerwacja `expired`, kalendarz wolny, płatność `expired`, grant `revoked` (S2) |
| I-R7 | Wpłata przed końcem holda: `confirmed`, budzik holda anulowany |
| I-R8 | Webhook i budzik w tej samej chwili: dokładnie jeden wynik, przy przegranej płatności zwrot |
| I-R9 | Zakup serii z `expectedStarts` innym niż stan serwera daje `series_changed` |
| I-W1 | Zły podpis: 400, brak zmian w bazie |
| I-W2 | Powtórzony webhook: 200, jeden grant, jeden mail |
| I-W3 | Kwota w webhooku inna niż w płatności: 422, brak potwierdzenia |
| I-W4 | Wpłata po wygaśnięciu: zwrot `late_payment` |
| I-W5 | Druga wpłata za tę samą rezerwację: zwrot `duplicate` |
| I-A1 | Kolizja PIN-u na wspólnym zamku zwiększa wersję jednego z grantów |
| I-A2 | PIN otwiera bramę w oknie, nie otwiera 1 min przed i 6 min po końcu |
| I-A3 | Zamek offline: przydział zostaje `to_install`, po powrocie online jest `installed` |
| I-A4 | Zamek offline zachowuje stary kod; unieważnienie dociera po powrocie |
| I-J1 | Zadanie rzucające błąd nie blokuje kolejnych; po 5 próbach `failed` i `job.failed` |
| I-J2 | `advance(6 h)` wykonuje zadania w kolejności `run_at` z `ctx.now = run_at` |
| I-J3 | Dwa równoległe przebiegi kolejki nie wykonują jednego zadania dwa razy |
| I-U1 | Zapis ustawienia ze starym `expectedVersion` daje `setting_version_conflict`; dyrektor nie zapisze cennika (`setting_forbidden`) |
| I-D1 | 5 błędnych PIN-ów w 10 min: jeden alert `BRUTE_FORCE`, szósty nie tworzy drugiego |
| I-D2 | Bateria 18%: alert i zadanie serwisu; ponowne 17% nie dubluje alertu |
| I-D3 | Brak sygnału 5 min: `OFFLINE`; powrót zamyka alert |
| I-D4 | Rezerwacje 19–20 i 20–21: światło włączone o 20:05, wyłączone o 21:05 |
| I-D5 | Zdalne otwarcie bez powodu: `validation_failed`; z powodem: `lock.opened` z operatorem |
| I-D6 | (opcja) Kod serwisowy działa 30 min na jednym punkcie i nie otwiera innych |
| I-N1 | Mail z biletem w `dev_mailbox` zawiera PIN; `event_log` i payload zadania go nie zawierają |
| I-M1 | Migracje zawierają oba constrainty `EXCLUDE` (sprawdzenie `pg_constraint`) |

### Scenariusze przez HTTP

| ID | Przebieg |
| --- | --- |
| H-S1 | `GET availability` → `POST reservations` → `pay` w bramce (webhook z podpisem) → `GET manage` z PIN-em → zegar 18:55 → klawiatura bramy `opened`, zaplecza `opened` → zegar 20:06 → `rejected` |
| H-S2 | `POST reservations` → `advance 15` → `GET manage` ma `expired`, `availability` pokazuje slot `free`, symulator nie ma kodu |
| H-S3 | Logowanie dyrektora → `PUT settings/blokady_szkoly` z dniem otwartym → odpowiedź `conflicts: 1` → `GET manage` rezerwacji ma termin `conflicted` z 3 propozycjami → `rebook` |
| H-S4 | `series-preview` → 10 wolnych i 4 z powodami → `POST reservations` z `expectedStarts` → płatność → PIN działa w wt 18:00, nie działa w śr 18:00 |
| E-S1 | Playwright: to samo co H-S1, klikane na 390 px |

---

## 6. Skrypt demo

Około 4 minut demo w pitchu. Przed wejściem na scenę: reset, przeglądarka z kartami w tej kolejności, tryb samolotowy (demo nie może zależeć od internetu), zapasowe wideo otwarte w tle.

| Karta | Adres |
| --- | --- |
| 1 | Telefon w DevTools (390 px): `http://localhost:3000/` |
| 2 | `/dev/symulator?facility=orlik-husarska` |
| 3 | `/dev` (zegar i skróty) |
| 4 | `/panel` zalogowany jako dyrektor SP 31 |
| 5 | `/dyspozytor` zalogowany jako operator MOSiR |

| Czas | Krok | Co mówimy | Plan B, jeśli nie działa |
| --- | --- | --- | --- |
| 0:00 | Karta 1: „Orlik”, wtorek 19:00, e-mail, „Rezerwuj i zapłać” | „Mieszkaniec, telefon, trzy dotknięcia” | Reset w `/dev` (3 s) i od nowa |
| 0:40 | Bramka: „Zapłać BLIK”, bilet z PIN-em | „Płatność potwierdza podpisany webhook, nie przeglądarka” | Wideo od tego momentu |
| 1:00 | Karta 3: „wtorek 18:55”; karta 2: PIN na bramie i zapleczu otwiera | „Kod działa tylko w oknie rezerwacji, tylko na tych dwóch zamkach” | — |
| 1:20 | Karta 3: „20:10”; ten sam PIN odrzucony | „Okno kończy się 5 minut po rezerwacji i kod umiera sam, także gdy zamek jest offline” | — |
| 1:35 | S2: nowa rezerwacja bez płatności, „+15 min”, `/r/…` pokazuje „wygasła”, slot wolny | „Nieopłacony termin wraca do puli, kod nigdy nie trafia na zamek” | Pominąć, pokazać test I-R6 |
| 2:15 | Karta 4: dyrektor dodaje dzień otwarty sob 9–14, komunikat „1 rezerwacja dostała propozycję zmiany” | „Czas szkoły wygrywa zawsze, ale nikt nie zostaje bez wyjścia” | — |
| 2:45 | `/dev/poczta`: mail z 3 propozycjami; `/r/…`: wybór nowego terminu | — | Pominąć maila |
| 3:10 | Karta 5: alert baterii 18%; w symulatorze 5 złych PIN-ów, alert `BRUTE_FORCE` na żywo | „Jeden dyspozytor, pięć obiektów, jak w Tarnowskich Górach” | Wideo |
| 3:40 | „21:04 → 21:06”: światło gaśnie o 21:05 | „System sam gasi światło 5 minut po końcu” | Pominąć |
| 3:55 | Koniec: jeden slajd z wartością i następnym krokiem | — | — |

**Kolejność zegara jest jednokierunkowa:** 17:00 (start) → 18:55 → 20:10 → S2 +15 min (ok. 20:25) → 21:04 → 21:06. Zegara nie cofamy, więc nie zmieniamy kolejności kroków bez przeliczenia godzin. Hold w S2 robimy na środę, żeby nie kolidował z niczym.

S4 (seria) pokazujemy tylko wtedy, gdy zostaje czas albo jury zapyta o kluby. Podgląd z 4 terminami z powodami („jasełka”, „Wigilia”) mówi sam za siebie.

---

## 7. Pytania jury

Odpowiedź ma się kończyć wskazaniem miejsca w kodzie albo testu. Kto odpowiada, ustalamy przy próbie demo (najlepiej właściciel danego toru).

| Pytanie | Odpowiedź | Pokazujemy |
| --- | --- | --- |
| Dwie osoby na ten sam slot? | Rozstrzyga baza: constraint `EXCLUDE` w Postgresie na zasób i przedział czasu. Aplikacja dodatkowo bierze advisory lock, żeby dać czytelny błąd, ale nawet przy błędzie w kodzie baza nie przyjmie drugiej rezerwacji | Migracja z `EXCLUDE`, test I-R1 (wyścig) i I-K1 (surowy INSERT) |
| Co z blokadą 15 min, gdy serwer padnie? | Budziki są wierszami w bazie, nie timerami w pamięci. Po restarcie worker nadrabia. Do tego nowy hold sam przetwarza przeterminowane holdy na swoim zasobie, więc slot nigdy nie wisi zablokowany | Tabela `job`, krok 7 w `booking.hold`, test I-R5 |
| Zamek bez połączenia? | Kody czasowe wgrywamy z wyprzedzeniem i zamek sprawdza je sam, offline. Zmiany czekają w stanie pożądanym i trafiają na zamek po powrocie. Najgorszy przypadek: anulowany kod działa do powrotu łączności, ale tylko w swoim starym oknie. Do tego zdalne otwarcie i kod serwisowy u dyspozytora | Przełącznik offline w symulatorze, test I-A4 |
| 5 obiektów czy 40? | Obiekty, ścieżki, ceny i godziny są danymi, nie kodem. 40 obiektów to wciąż mały ruch dla jednej bazy. Pierwsze pęknie liczenie wolnych slotów przy wyszukiwaniu, więc następny krok to cache dostępności unieważniany zdarzeniami. Przy wielu instancjach: `SKIP LOCKED` już jest, `event_log` staje się outboxem dla brokera | `docs/plan-implementacji.md` sekcja 4 |
| Co, jeśli szkoła źle skonfiguruje? | Plan przechodzi walidację z numerami linii. Niezmienniki są w bazie: rezerwacja w czasie szkoły jest niemożliwa niezależnie od planu, kod zawsze ma koniec ważności, ścieżka obejmuje tylko zamki obiektu | Błąd planu na żywo w panelu |
| Czy kod do sali otworzy resztę szkoły? | Nie. Kod jest wgrywany tylko na zamki ze ścieżki obiektu, a ścieżka to zamknięta lista w planie | Lista kodów w symulatorze |
| RODO? | Tylko e-mail, bez kont i haseł. E-mail zerowany 30 dni po ostatnim terminie. PIN nie leży w bazie, liczymy go z sekretu. Logi i dziennik bez e-maili i PIN-ów. Dane kart obsługuje bramka | `privacy.anonymize`, test I-N1 |
| Dlaczego nie logowanie Google/Apple? | Świadoma rezygnacja w MVP: e-mail wystarcza do biletu i zarządzania z linku, a mniej danych to mniejsze ryzyko. OAuth dojdzie z kontem klubu (faktury, stałe rezerwacje) | Sekcja „Z czego zrezygnowaliśmy” w README |
| Co zrobiło AI i jak to sprawdziliście? | AI pisało dużą część kodu. Reguły domeny mają testy, które czytamy sami, a najważniejsze niezmienniki pilnuje baza. Lista błędów AI, które złapaliśmy (strefy czasowe, wyścig holda, przedziały domknięte zamiast półotwartych, zaokrąglanie cen) jest w README | Sekcja „AI w projekcie” |
| Co dalej? | Sandbox PayU, sterownik TTLock na tym samym interfejsie, pilotaż na Husarskiej, konto klubu z fakturami, raport dla gminy z dziennika zdarzeń | Slajd końcowy |

---

## 8. README

Struktura `README.md` (obecny jest szablonem create-next-app i trzeba go wymienić w całości):

1. **Sport po dzwonku**: problem w dwóch zdaniach, rozwiązanie w trzech, zrzut ekranu biletu i panelu dyspozytora.
2. **Uruchomienie jedną komendą**: `docker compose up`, adresy (portal, panel, dyspozytor, `/dev`), wymagania (Docker; do pracy lokalnej Node 22.13+).
3. **Konta testowe**: operator MOSiR, dyrektor SP 31, dyrektor IX LO (logowanie wyborem z listy w trybie demo).
4. **Scenariusze krok po kroku**: S1, S2, S3, S4, S6–S8, każdy z linkiem i przyciskiem na `/dev`.
5. **Architektura**: diagram Mermaid procesów (web, worker, postgres), diagram modułów i zależności, diagram sekwencji S1 (hold, bramka, webhook, potwierdzenie, kod na zamku).
6. **Model danych**: ERD w Mermaid (najważniejsze tabele) i fragment SQL z dwoma `EXCLUDE`.
7. **Decyzje projektowe** (wymagane przez organizatora):
   - jak rozdzieliliśmy czas szkoły i operatora (dwie warstwy, dwaj właściciele ustawień, constraint w bazie),
   - jak generujemy i unieważniamy kody (HMAC, okna, przydziały na zamki, rekoncyliacja),
   - co się dzieje, gdy technologia zawodzi (tabela z `docs/Tab_1.md`, zaktualizowana),
   - z czego świadomie zrezygnowaliśmy (OAuth, prawdziwa bramka i TTLock, basen w sprzedaży, karnety, faktury, zwroty częściowe, edycja maili i planów w pełnym edytorze).
8. **Bezpieczeństwo**: podpisy webhooków, idempotencja, tokeny i PIN-y bez przechowywania jawnego, role, AES-128 i SHA-256 do zamków jako projekt.
9. **Testy i jakość**: jak uruchomić, co testujemy (lista z sekcji 5 w skrócie), CI, granice modułów.
10. **AI w projekcie**: jak pracowaliśmy, jak weryfikowaliśmy, lista błędów AI z opisem wykrycia.
11. **Następne kroki**.
12. **Dokumenty**: odnośniki do `docs/`, makiety pod `/makiety`.

Zapisujcie błędy AI na bieżąco w `docs/ai-bledy.md` (data, co AI zrobiło źle, jak to wyszło, jak poprawiliśmy). O 7:00 nie będziecie ich pamiętać.

---

## 9. Checklista zgłoszenia (09:00–09:30)

- [ ] `npm ci && npm run typecheck && npm run lint && npm run deps && npm test && npm run test:int && npx next build` przechodzi lokalnie i w CI.
- [ ] Świeży klon na innym laptopie: `docker compose up` stawia całość z seedem, S1 i S2 przechodzą według README.
- [ ] Brak sekretów: `git grep -nE "SECRET|PASSWORD|sk_|BEGIN PRIVATE"` pokazuje tylko placeholdery i wartości demo opisane w compose.
- [ ] Brak plików tymczasowych (`scripts/*-tmp.mjs`), `console.log`, zakomentowanego kodu, plików > 400 linii, `TODO` bez opisu.
- [ ] `/dev` i logowanie z listy zwracają 404 bez `DEV_MODULES=1`.
- [ ] README: uruchomienie, konta, scenariusze, decyzje, AI, następne kroki. Linki działają.
- [ ] Zapasowe wideo nagrane i dostępne offline.
- [ ] `git tag v1.0 && git push --tags`, repo na GitHubie pokazuje ostatni commit przed 10:00.
