# Specyfikacja architektury MVP

MVP obsługuje od początku do końca rezerwację obiektu bez konta rezerwującego: jednorazową albo cykliczną, z płatnością w testowej bramce i kodem PIN do symulowanego zamka. To pokrywa scenariusze S1–S4 z wyzwania. Liczby w tej zakładce (limity, czasy, okresy) to nasze założenia do potwierdzenia w zespole.

## 1. Składniki systemu

System to jedna baza kodu uruchamiana jako dwa procesy: API z silnikiem oraz aplikacja webowa. Do tego dochodzą baza danych i skrzynka testowa. W MVP nie ma osobnych serwisów, a budziki działają w procesie API.

| Składnik | Co robi | Technologia | Kto korzysta |
| --- | --- | --- | --- |
| Portal publiczny | Wyszukiwarka, ogłoszenia, katalog obiektów, kalendarz dostępności, formularz rezerwacji (jednorazowej i cyklicznej), bilet z kodem, zarządzanie z linku, aktualności | Next.js (App Router), trasy publiczne | Rezerwujący bez konta |
| Panel CMS | Szkoły i konta, obiekty, plan obiektu (edytor YAML), formularze ustawień, ogłoszenia, komunikaty, aktualności, rezerwacje i płatności, zamki i kody, dziennik zdarzeń | Next.js, trasy `/panel` w tej samej aplikacji co portal | Superadmin MOSiR, administrator obiektu |
| API | Jedyny punkt dostępu do danych. Pięć grup: publiczne, linki zarządzania, webhooki bramek, panel, deweloperskie | NestJS (TypeScript), REST + JSON | Portal, panel, bramka |
| Silnik | Rejestr modułów, wczytanie i walidacja planu, kompilacja do modelu obiektu, szyna zdarzeń, reguły, budziki, niezmienniki | Pakiet TypeScript bez zależności od NestJS, działa w procesie API | Moduły |
| Moduły MVP | Kalendarz, Cennik, Rezerwacje (typy jednorazowy i cykliczny), Płatności, Dostęp, Ogłoszenia, Powiadomienia | Pakiety TypeScript na kontrakcie silnika | Silnik, API |
| Pluginy MVP | Bramka `mock` (płatności), sterownik `sim-smartlock` (zamki) | Pakiety na kontraktach bramki i sterownika | Płatności, Dostęp |
| Moduły deweloperskie | Sztuczny zegar, podgląd stanu silnika, strona testowej bramki, symulator zamków | Pakiety i trasy włączane zmienną `DEV_MODULES=1` | Zespół, demo |
| Baza danych | Wszystkie dane. Blokuje podwójne rezerwacje i rezerwacje w czasie szkoły | PostgreSQL 16 z rozszerzeniem `btree_gist`, migracje Prisma plus surowy SQL | API |
| Pliki | Zdjęcia ogłoszeń | Katalog na dysku w MVP, później magazyn zgodny z S3 | API |
| Poczta | Bilet z kodem, przypomnienie, informacje o wygaśnięciu, zmianach i zwrotach | SMTP. W demo Mailpit z podglądem w przeglądarce | Moduł Powiadomienia |

## 2. Struktura repozytorium

Monorepo na pnpm workspaces. Nazwy katalogów są propozycją. Ważne są granice między pakietami, bo to one decydują o jakości kodu.

| Ścieżka | Zawartość | Może importować |
| --- | --- | --- |
| `apps/api` | Aplikacja NestJS: kontrolery HTTP, sesje panelu, limity zapytań, złożenie systemu (lista włączonych modułów i pluginów w jednym pliku) | `packages/engine`, `packages/modules/*`, `packages/plugins/*`, `packages/contracts` |
| `apps/web` | Next.js: portal, panel, strona testowej bramki, symulator zamków | `packages/contracts` |
| `packages/engine` | Rdzeń: rejestr, plan (parser, walidator, kompilator), szyna zdarzeń, reguły, budziki, dziennik, niezmienniki, interfejsy dla modułów, kontrakty bramki i sterownika | Nic z projektu |
| `packages/modules/calendar` | Moduł Kalendarz | `packages/engine` |
| `packages/modules/pricing` | Moduł Cennik | `packages/engine` |
| `packages/modules/booking` | Moduł Rezerwacje z typami `single` i `recurring` | `packages/engine` |
| `packages/modules/payments` | Moduł Płatności: płatności, webhooki, zwroty | `packages/engine` |
| `packages/modules/access` | Moduł Dostęp: granty, fasada urządzeń, resolver poświadczeń, wyliczanie PIN-u | `packages/engine` |
| `packages/modules/listings` | Moduł Ogłoszenia: ogłoszenia, komunikaty, aktualności, wyszukiwanie | `packages/engine` |
| `packages/modules/notifications` | Moduł Powiadomienia: szablony i kolejka maili | `packages/engine` |
| `packages/plugins/payment-mock` | Testowa bramka płatności | `packages/engine` |
| `packages/plugins/sim-smartlock` | Symulowany zamek z natywnymi PIN-ami i oknami | `packages/engine` |
| `packages/modules/dev-clock`, `dev-inspect` | Sztuczny zegar, podgląd stanu | `packages/engine` |
| `packages/contracts` | Typy żądań i odpowiedzi API, wspólne dla API i webu | Nic |
| `plans/templates` | Szablony planów: `orlik-samoobslugowy`, `sala-z-obsluga` | — |
| `plans/demo` | Plany obiektów demo | — |
| `db` | Schemat Prisma, migracje, seed | — |

### Zasady zależności

1. **Silnik nie zna modułów, pluginów ani NestJS.** Testuje się go bez bazy i bez HTTP.
2. **Moduł nie importuje innego modułu.** Kontaktuje się z nim tylko przez zdarzenia na szynie albo przez funkcje, które tamten zadeklarował w rejestrze. Na przykład Rezerwacje wołają `pricing.quote` i `calendar.is_free`.
3. **Zależności między modułami są jawne.** Moduł wpisuje je do kontraktu, a silnik przy starcie odrzuca cykle i brakujące moduły.
4. **Moduł jest właścicielem swoich tabel.** W MVP jest jeden schemat Prisma, ale każda tabela ma przypisanego właściciela i dostęp tylko przez repozytorium tego modułu.
5. **Plugin zna tylko swój kontrakt.** Bramka nie wie nic o rezerwacjach, a sterownik o płatnościach.
6. **Web nie zna modułów.** Dostaje od API opisy (kroki rezerwacji, pola formularza, schematy formularzy ustawień) i je wyświetla.
7. **Granic pilnuje CI.** Narzędzie dependency-cruiser sprawdza zasady 1–6, a import przez granicę przerywa build.

## 3. Moduły MVP

W rdzeniu jest siedem modułów. Każdy jest opisany tymi samymi polami co kontrakt modułu (sekcja 4).

### Kalendarz

| Pole | Wartość |
| --- | --- |
| Odpowiada za | Warstwę szkoły i warstwę operatora, przerwy serwisowe, wyliczanie slotów, wykrywanie kolizji, blokadę nakładających się terminów w bazie |
| Sekcja planu | `calendar` |
| Ustawienia | `godziny_dostepnosci` (weekly\_schedule), `blokady_szkoly` (date\_blocks), `przerwy_serwisowe` (date\_blocks, opcjonalne) |
| Tabele | `calendar_entry` |
| Emituje | `school_block.added`, `school_block.removed`, `calendar.conflict_detected` |
| Reaguje na | `settings.changed` dla swoich ustawień, `plan.published`, codzienne przeliczenie warstwy szkoły |
| Funkcje dla innych | `calendar.free_slots(obiekt, od, do)`, `calendar.is_free(obiekt, okresy)`, `calendar.is_school_time(obiekt, chwila)`, `calendar.occupy(obiekt, okresy, źródło)`, `calendar.release(źródło)` |
| Akcje w regułach | Brak |
| Warunek gotowości | Godziny operatora mają co najmniej jeden przedział |

„Czas operatora” to czas poza szkołą, otwarty dla rezerwacji. Jego godziny ustala administrator obiektu.

### Cennik

| Pole | Wartość |
| --- | --- |
| Odpowiada za | Cenę dowolnego okresu na obiekcie i cenę „od” do ogłoszenia |
| Sekcja planu | `pricing` |
| Ustawienia | `cennik` (price\_table) |
| Tabele | Brak, czyta tylko ustawienia |
| Emituje | Nic |
| Funkcje dla innych | `pricing.quote(obiekt, okres)` zwraca kwotę w groszach i wersję cennika, `pricing.from(obiekt)` zwraca najniższą cenę za godzinę |
| Reguła wyceny | Okres dzielony jest na kawałki po 15 minut. Każdy kawałek dostaje cenę z wiersza, w którym leży jego początek. Suma jest zaokrąglana do grosza. Kawałek poza każdym wierszem oznacza błąd `no_price`, więc slot nie jest sprzedawany |
| Warunek gotowości | Cennik pokrywa wszystkie godziny operatora |

### Rezerwacje

| Pole | Wartość |
| --- | --- |
| Odpowiada za | Cykl życia rezerwacji i jej terminów, typy `single` i `recurring`, token linku zarządzania, limity na e-mail, opis rezerwacji dla frontu |
| Sekcja planu | `booking` |
| Ustawienia | `czas_na_platnosc` (duration, domyślnie 15 min, od 5 do 30 min), `anulowanie_do` (duration przed startem terminu, domyślnie 24 h) |
| Tabele | `reservation`, `reservation_occurrence` |
| Statusy rezerwacji | `held` → `confirmed` → `completed`. Odgałęzienia: `held` → `expired`, `confirmed` → `cancelled` |
| Statusy terminu | `active` → `completed`. Odgałęzienia: `active` → `cancelled`, `active` → `conflicted` → `rebooked` albo `refunded` |
| Emituje | `reservation.held`, `.confirmed`, `.expired`, `.cancelled`, `.conflicted`, `.starting`, `.started`, `.ended`, `.completed` |
| Reaguje na | `payment.succeeded`, budziki `hold.expired`, `reservation.starting`, `reservation.started`, `reservation.ended`, zdarzenie `calendar.conflict_detected` |
| Punkt rozszerzenia | Krok potwierdzenia: moduł, który się w nim zarejestruje (w MVP Płatności), decyduje, co musi się stać, żeby hold zamienił się w `confirmed` |
| Funkcje dla innych | `booking.descriptor(obiekt)` zwraca typy, długość slotu, limity, kroki i pola formularza. `booking.preview_series(obiekt, reguła)` zwraca terminy serii ze stanem i ceną. `booking.next_reservation_starts_within(obiekt, czas)` jest dostępna w wyrażeniach |
| Akcje w regułach | `reservation.cancel` z powodem |
| Warunek gotowości | Plan ma sekcję `booking` z typami zarejestrowanymi w silniku |

Każda rezerwacja składa się z terminów. Jednorazowa ma jeden termin, a cykliczna po jednym na każde wystąpienie serii. Konflikt, anulowanie i zmiana działają na pojedynczym terminie.

### Płatności

| Pole | Wartość |
| --- | --- |
| Odpowiada za | Płatność za rezerwację w bramce wskazanej w planie, webhooki, zwroty według polityki z planu |
| Sekcja planu | `payment` |
| Ustawienia | Polityka zwrotów jest w planie. Kwoty bierze z Cennika przez cenę zapisaną w rezerwacji |
| Tabele | `payment`, `refund` |
| Statusy płatności | `pending` → `paid` → `refunded` (całość) albo `partially_refunded`. Odgałęzienia: `pending` → `expired`, `pending` → `failed` |
| Emituje | `payment.created`, `payment.succeeded`, `payment.failed`, `payment.expired`, `payment.refunded` |
| Reaguje na | `reservation.expired` (płatność `expired`), `reservation.cancelled` i decyzja o zwrocie za kolizyjny termin (zwrot) |
| Rejestruje się w | Kroku potwierdzenia Rezerwacji: zakłada płatność `pending` i zwraca adres bramki |
| Funkcje dla innych | `payments.refund_quote(rezerwacja, terminy)` zwraca kwotę zwrotu do pokazania przed anulowaniem |
| Akcje w regułach | `payment.refund` z procentem i powodem |
| Bramka w MVP | `mock`: strona z przyciskami „Zapłać”, „Odrzuć” i „Nic nie rób”, która wysyła podpisany webhook jak prawdziwa bramka |
| Warunek gotowości | Plan ma sekcję `payment` z zarejestrowaną bramką |

### Dostęp

| Pole | Wartość |
| --- | --- |
| Odpowiada za | Granty dostępu (klient, ścieżka, okna), fasadę urządzeń, resolver poświadczeń, wyliczanie PIN-u, wgrywanie i zdejmowanie kodów, stan pożądany i zgłoszony zamków |
| Sekcje planu | `devices`, `access_points`, `paths`, `access` |
| Ustawienia | Brak |
| Tabele | `device`, `access_grant`, `credential_assignment` |
| Emituje | `access.granted`, `access.activated`, `access.revoked`, `credentials.accepted`, `credentials.rejected`, `lock.opened`, `device.offline`, `device.online` |
| Reaguje na | `reservation.held` (grant nieaktywny), `reservation.confirmed` (aktywacja i wgranie na zamki), `reservation.expired` i `.cancelled` (unieważnienie), `reservation.conflicted` (zdjęcie okien kolizyjnych terminów) |
| Rejestruje się w | Wydaniu dostępu po potwierdzeniu: dokłada PIN, okna i instrukcję wejścia do biletu |
| Funkcje dla innych | `access.ticket(rezerwacja)` zwraca PIN, okna ważności i instrukcję wejścia złożoną ze ścieżki |
| Akcje w regułach | Brak w MVP. Akcje urządzeń (`lock.open`, `switch.on`) dochodzą w etapie dyspozytora |
| Sterownik w MVP | `sim-smartlock`: natywne PIN-y z oknami, klawiatura, przełącznik „offline”, log |
| Warunek gotowości | Każdy punkt ścieżki ma urządzenie, które obsługuje poświadczenie z `access.credential` |

### Ogłoszenia

| Pole | Wartość |
| --- | --- |
| Odpowiada za | Ogłoszenia (publiczne oferty obiektów), komunikaty, aktualności, słownik dyscyplin, wyszukiwanie |
| Sekcja planu | Brak. Treści to dane w CMS-ie, a ogłoszenie tylko wskazuje obiekt |
| Ustawienia | Czyta `regulamin` (rich\_text) z planu obiektu, żeby pokazać go w ogłoszeniu |
| Tabele | `listing`, `listing_photo`, `notice`, `article`, `discipline` |
| Emituje | `listing.published`, `listing.paused`, `article.published` |
| Reaguje na | `facility.readiness_changed`: obiekt niegotowy powoduje automatyczne wstrzymanie jego ogłoszeń |
| Funkcje dla innych | `listings.search(filtry)`. Do wolnych terminów używa `calendar.free_slots`, a do cen `pricing.quote` |
| Akcje w regułach | Brak w MVP |

### Powiadomienia

| Pole | Wartość |
| --- | --- |
| Odpowiada za | Maile z szablonów, kolejkę wysyłki z ponawianiem |
| Sekcja planu | Brak. Domyślne powiązania zdarzeń z mailami są w module, a dodatkowe w `rules` przez akcję `notify` |
| Ustawienia | `szablony_wiadomosci` (message\_templates): temat i treść dla rodzajów `ticket`, `reminder`, `expired`, `cancelled`, `conflicted`, `refunded` |
| Tabele | `email_outbox` |
| Reaguje na | `reservation.confirmed` (bilet z PIN-em), `.starting` (przypomnienie 2 h przed startem terminu), `.expired`, `.cancelled`, `.conflicted`, `payment.refunded` |
| Emituje | `notification.sent`, `notification.failed` |
| Akcje w regułach | `notify` z odbiorcą (`customer` albo `school_admin`) i rodzajem szablonu |
| Wysyłka | Mail trafia do kolejki w tej samej transakcji co zdarzenie. Wysyłka co 5 s, do 5 prób z rosnącym odstępem |

## 4. Kontrakt modułu

Każdy moduł, z rdzenia i późniejszy, deklaruje te same elementy. Silnik czyta deklarację przy starcie i na jej podstawie buduje słownik planu, formularze panelu i opis frontu.

| Element | Co zawiera | Kto z tego korzysta |
| --- | --- | --- |
| Identyfikator i wersja | Na przykład `booking@1` | Rejestr, komunikaty błędów |
| Zależności | Lista modułów, których funkcji używa | Silnik: kolejność startu, wykrywanie cykli, błąd „brak modułu X” |
| Sekcja planu | Nazwa sekcji i jej schemat: pola, typy, wartości domyślne, limity | Walidator planu, podpowiedzi w edytorze |
| Typy ustawień | Nowe typy: schemat wartości, komponent formularza, walidacja, operacje do odczytu | Panel, walidator |
| Potrzebne ustawienia | Nazwa wejścia, typ, czy wymagane, wartość domyślna | Wiązanie danych z panelem, gotowość obiektu |
| Zdarzenia | Nazwa i pola payloadu | Szyna, reguły, dziennik |
| Reakcje | Na które zdarzenia reaguje | Szyna |
| Punkty rozszerzeń | Nazwane miejsca, w które mogą wejść inne moduły (krok potwierdzenia, wydanie dostępu) | Silnik, moduły rozszerzające |
| Akcje | Nazwa i parametry | Reguły w planie |
| Funkcje | Nazwa, argumenty, wynik, czy ma efekty uboczne. Tylko funkcje bez efektów ubocznych trafiają do wyrażeń CEL | Wyrażenia, inne moduły |
| Kroki i pola rezerwacji | Co moduł dokłada do ścieżki rezerwacji we froncie | Opis obiektu w API |
| Endpointy | Ścieżki publiczne i panelowe modułu | `apps/api` montuje je pod prefiksem modułu |
| Tabele i migracje | Własne tabele | Baza |
| Warunek gotowości | Kiedy obiekt jest dla modułu gotowy | Status obiektu, publikacja ogłoszeń |

### Czego modułowi nie wolno

- Pisać do tabel innego modułu ani ich czytać.
- Wołać funkcji innego modułu bez deklaracji zależności.
- Trzymać stanu w pamięci, który ma przetrwać restart. Od tego są tabele i budziki silnika.
- Brać czasu z zegara systemowego. Czas daje wyłącznie zegar silnika, żeby sztuczny zegar działał wszędzie.
- Wysyłać maili samodzielnie. Robi to tylko moduł Powiadomienia.
- Rozmawiać z urządzeniem z pominięciem fasady. Robi to tylko moduł Dostęp przez sterownik.

## 5. Plan obiektu w MVP

Plan to plik YAML. Dane obiektu, czyli nazwa, adres, współrzędne i typ, żyją w panelu. Plan opisuje tylko zachowanie obiektu. Wszystkie czasy w planie są w strefie obiektu, a w bazie w UTC.

### Nagłówek

| Pole | Typ | Wymagane | Domyślnie | Znaczenie |
| --- | --- | --- | --- | --- |
| `dsl` | liczba | tak | — | Wersja języka planu, w MVP `1` |
| `facility` | tekst | tak | — | Slug obiektu. Musi istnieć w panelu |
| `extends` | tekst | nie | — | Nazwa szablonu. Sekcje szablonu łączą się z planem, a pola planu wygrywają |

### `settings`

Mapa: klucz ustawienia → definicja. Ustawienia edytuje administrator obiektu, a superadmin MOSiR może je podejrzeć.

| Pole definicji | Typ | Wymagane | Domyślnie | Znaczenie |
| --- | --- | --- | --- | --- |
| `type` | nazwa typu z rejestru | tak | — | Na przykład `price_table` |
| `label` | tekst | tak | — | Etykieta pola w panelu |
| `help` | tekst | nie | — | Podpowiedź pod polem |
| `default` | wartość typu | nie | — | Wartość do czasu pierwszej edycji |
| `min`, `max` | zależnie od typu | nie | — | Limity dla `duration` i `money` |

### `calendar`

| Pole | Typ | Wymagane | Domyślnie | Znaczenie |
| --- | --- | --- | --- | --- |
| `timezone` | strefa IANA | nie | `Europe/Warsaw` | Strefa obiektu |
| `granularity` | duration | nie | `15m` | Wszystkie godziny muszą być jej wielokrotnością |
| `school` | lista reguł tygodniowych `{days, from, to}` i odwołań do ustawień | tak | — | Warstwa szkoły |
| `operator` | odwołanie do `weekly_schedule` albo lista reguł | tak | — | Godziny sprzedaży |
| `maintenance` | odwołanie do `date_blocks` | nie | — | Przerwy serwisowe |

### `booking`

| Pole | Typ | Wymagane | Domyślnie | Znaczenie |
| --- | --- | --- | --- | --- |
| `types` | lista nazw typów | tak | — | W MVP `single` i `recurring` |
| `slot` | duration | tak | — | Długość slotu, od 30 min do 4 h, wielokrotność `granularity` |
| `max_slots` | liczba 1–8 | nie | `1` | Ile sąsiednich slotów można wziąć naraz w jednym terminie |
| `lead_time` | duration | nie | `30m` | Najkrótszy czas od teraz do startu |
| `horizon` | duration | nie | `30d` | Najdalszy start rezerwacji jednorazowej |
| `recurring.horizon` | duration | nie | `180d` | Najdalszy termin serii |
| `recurring.min_occurrences` | liczba | nie | `2` | Najmniejsza liczba terminów w serii |
| `hold` | odwołanie do ustawienia `duration` | nie | `15m` | Czas na płatność |
| `cancel_until` | odwołanie albo duration | nie | `24h` | Do kiedy przed startem terminu można go anulować |
| `max_active_holds_per_email` | liczba | nie | `3` | Limit nieopłaconych rezerwacji na jeden e-mail |

### `pricing`

| Pole | Typ | Wymagane | Domyślnie | Znaczenie |
| --- | --- | --- | --- | --- |
| `table` | odwołanie do `price_table` | nie, jeśli w planie jest dokładnie jeden cennik | jedyny cennik | Który cennik wycenia sloty |
| `currency` | kod waluty | nie | `PLN` | Waluta |

### `payment`

| Pole | Typ | Wymagane | Domyślnie | Znaczenie |
| --- | --- | --- | --- | --- |
| `provider` | nazwa bramki z rejestru | tak | — | W MVP `mock` |
| `flow` | nazwa przepływu | nie | `prepaid` | Najpierw płatność, potem aktywny kod. W MVP jedyny przepływ |
| `refund` | lista reguł `{reason}` albo `{before, percent}` | nie | brak zwrotów | Polityka zwrotów. Reguły są sprawdzane po kolei, pierwsza pasująca wygrywa |

### `devices`, `access_points`, `paths`, `access`

| Pole | Typ | Wymagane | Domyślnie | Znaczenie |
| --- | --- | --- | --- | --- |
| `devices.<nazwa>` | `{driver, ...konfiguracja}` | tak | — | Urządzenie i jego sterownik. W MVP `sim-smartlock` |
| `access_points.<nazwa>` | `{device}` | tak | — | Logiczny punkt dostępu na urządzeniu |
| `paths.<nazwa>` | lista punktów | tak | — | Kolejność punktów od wejścia do obiektu |
| `access.path` | nazwa ścieżki | tak | — | Ścieżka otwierana kodem rezerwacji |
| `access.credential` | lista: `pin`, `qr` | tak | — | Rodzaje poświadczeń. W MVP `pin` |
| `access.valid` | okno względem terminu | nie | `start - 10m .. end + 5m` | Kiedy kod działa w każdym terminie |

### `rules`

Lista reguł. Każda ma pola: `id` (opcjonalny, do dziennika), `on` (nazwa zdarzenia albo lista), `when` lub `unless` (wyrażenie CEL zwracające wartość logiczną), `do` (lista akcji). Akcje w MVP: `notify`, `reservation.cancel`, `payment.refund`, `wait`, `log`.

### Typy ustawień w MVP

| Typ | Wartość | Formularz w panelu | Walidacja |
| --- | --- | --- | --- |
| `weekly_schedule` | Lista przedziałów: dzień tygodnia, od, do | Siatka 7 dni z przedziałami | Od < do, wyrównane do `granularity`, bez nakładania w jednym dniu |
| `date_blocks` | Lista blokad: od (data i godzina), do, opis wewnętrzny, opis publiczny | Lista z wyborem dat | Od < do, najdalej rok do przodu |
| `price_table` | Lista wierszy: dni, od, do, cena za godzinę w groszach | Tabela wierszy | Bez nakładania, cena ≥ 0 |
| `duration` | Liczba minut | Pole liczbowe z jednostką | `min` i `max` z planu |
| `text` | Tekst do 200 znaków | Pole tekstowe | Długość |
| `rich_text` | Markdown do 20 000 znaków | Edytor z podglądem | Długość |
| `message_templates` | Mapa: rodzaj maila → temat i treść ze zmiennymi | Lista szablonów z podglądem | Tylko znane zmienne: `{{obiekt}}`, `{{adres}}`, `{{termin}}`, `{{terminy}}`, `{{cena}}`, `{{pin}}`, `{{jak_wejsc}}`, `{{link}}`, `{{wazne_do}}` |

### Błędy walidacji

Każdy błąd ma kod, numer linii i kolumny oraz komunikat po polsku.

| Kod | Kiedy | Przykładowy komunikat |
| --- | --- | --- |
| `yaml_syntax` | Plik nie jest poprawnym YAML-em | „Błędne wcięcie w linii 12” |
| `unknown_section` | Sekcja bez modułu w rejestrze | „Sekcja `waitlist` wymaga modułu Lista oczekujących, który nie jest włączony” |
| `unknown_field` | Pole spoza schematu sekcji | „Pole `slots` nie istnieje w `booking`. Czy chodziło o `slot`?” |
| `invalid_value` | Zły typ albo wartość poza zakresem | „`slot` musi mieć od 30 min do 4 h” |
| `not_aligned` | Godzina albo czas niewyrównany do `granularity` | „`slot: 50m` nie jest wielokrotnością 15 min” |
| `unknown_setting_type` | Typ ustawienia bez rejestracji | „Typ `coupon_list` nie istnieje” |
| `missing_setting` | Moduł wymaga ustawienia, którego nie ma ani w planie, ani w szablonie | „Cennik wymaga ustawienia typu `price_table`” |
| `ambiguous_binding` | Dwa ustawienia jednego typu bez wskazania | „Są dwa cenniki. Wskaż jeden w `pricing.table`” |
| `unknown_reference` | `settings.x`, punkt dostępu albo urządzenie nie istnieje | „Ustawienie `settings.cenik` nie istnieje” |
| `unknown_driver`, `unknown_provider` | Sterownik albo bramka bez rejestracji | „Sterownik `ttlock` nie jest zainstalowany” |
| `no_credential_strategy` | Punkt ścieżki nie obsłuży żądanego poświadczenia | „Punkt `toilets` nie obsłuży PIN-u: urządzenie `wc_lock` nie ma ani kodów, ani klawiatury” |
| `unknown_event`, `unknown_action` | Nieznana nazwa w `rules` | „Akcja `switch.off` wymaga modułu Urządzenia, który nie jest zainstalowany” |
| `bad_expression` | Błąd składni CEL, wynik nie jest logiczny albo wyrażenie używa funkcji z efektami ubocznymi | „Wyrażenie w `when` musi zwracać prawdę albo fałsz” |

### Plan Orlika w MVP

```yaml
dsl: 1
facility: orlik-husarska
extends: orlik-samoobslugowy

settings:
  godziny_dostepnosci:   { type: weekly_schedule, label: "Kiedy można rezerwować" }
  blokady_szkoly:      { type: date_blocks, label: "Zajęcia szkolne i wydarzenia" }
  cennik:              { type: price_table, label: "Cennik" }
  czas_na_platnosc:    { type: duration, label: "Czas na płatność", default: 15m, min: 5m, max: 30m }
  regulamin:           { type: rich_text, label: "Regulamin obiektu" }
  szablony_wiadomosci: { type: message_templates, label: "Treść maili" }

calendar:
  school:
    - { days: mon-fri, from: "08:00", to: "15:00" }
    - settings.blokady_szkoly
  operator: settings.godziny_dostepnosci

booking:
  types: [single]
  slot: 60m
  max_slots: 3
  hold: settings.czas_na_platnosc

payment:
  provider: mock
  refund:
    - { reason: school_block, percent: 100 }
    - { before: "start - 24h", percent: 100 }
    - { before: "start - 2h", percent: 50 }

devices:
  gate_lock: { driver: sim-smartlock }
  wc_lock:   { driver: sim-smartlock }

access_points:
  gate:    { device: gate_lock }
  toilets: { device: wc_lock }
paths:
  default: [gate, toilets]

access:
  path: default
  credential: [pin]
  valid: "start - 10m .. end + 5m"

rules:
  - id: powiadom-admina-o-konflikcie
    on: reservation.conflicted
    do:
      - notify: { to: school_admin, kind: conflicted }
```

Plan sali różni się długością slotu (90 min), ścieżką (`main_entrance`, `locker_room`, `hall`) i typami rezerwacji: `types: [single, recurring]`.

## 6. Model danych MVP

Czasy są zapisywane w UTC, a kwoty w groszach. Każda tabela ma jednego właściciela i tylko on do niej pisze.

| Tabela | Najważniejsze pola | Ograniczenia | Właściciel |
| --- | --- | --- | --- |
| `school` | id, name, slug, address | slug unikalny | Silnik |
| `staff_user` | id, email, name, role (`superadmin`, `admin`), school\_id | email unikalny; school\_id pusty tylko dla superadmina | Silnik |
| `facility` | id, school\_id, slug, name, type (`orlik`, `sala`, …), address, lat, lng, status (`draft`, `ready`, `not_ready`, `archived`), missing (lista braków), current\_plan\_version\_id | slug unikalny | Silnik |
| `plan_template` | id, name, dsl\_version, yaml | name unikalny | Silnik |
| `plan_version` | id, facility\_id, number, yaml, compiled (JSON), status (`draft`, `published`, `superseded`), created\_by, published\_at | (facility\_id, number) unikalne; najwyżej jedna `published` na obiekt | Silnik |
| `setting_value` | id, facility\_id, key, type, value (JSON), version, created\_by, created\_at | (facility\_id, key, version) unikalne; bieżąca wartość to najwyższa wersja | Silnik |
| `calendar_entry` | id, facility\_id, period (`tstzrange`), kind (`school`, `maintenance`, `reservation`), source\_id (termin rezerwacji albo blokada), active | `EXCLUDE USING gist (facility_id WITH =, period WITH &&) WHERE active` | Kalendarz |
| `reservation` | id, facility\_id, plan\_version\_id, type (`single`, `recurring`), recurrence (dni, godziny, zakres dat; tylko dla serii), status, email, price\_amount, price\_currency, pricing\_version, hold\_expires\_at, manage\_token\_hash, manage\_token\_expires\_at, created\_at, confirmed\_at, cancelled\_at, cancel\_reason | indeks (email, status) | Rezerwacje |
| `reservation_occurrence` | id, reservation\_id, period, slots\_count, price\_amount, status, replaced\_by\_id | indeks (reservation\_id); indeks (period) | Rezerwacje |
| `payment` | id, reservation\_id, provider, external\_id, amount, status, created\_at, paid\_at | (provider, external\_id) unikalne, co daje idempotentne webhooki | Płatności |
| `refund` | id, payment\_id, occurrence\_ids, amount, reason, status, created\_at | suma zwrotów ≤ kwota płatności | Płatności |
| `device` | id, facility\_id, name, driver, config (JSON), desired\_state, reported\_state, battery, last\_seen\_at | (facility\_id, name) unikalne | Dostęp |
| `access_grant` | id, reservation\_id, facility\_id, path, windows (lista `tstzrange`), credential\_kind, pin\_version, status (`pending`, `active`, `revoked`, `expired`) | indeks (facility\_id, status) | Dostęp |
| `credential_assignment` | id, grant\_id, access\_point, device\_id, strategy (`native`, `gateway`, `token`, `manual`), status (`to_install`, `installed`, `to_remove`, `removed`), last\_command\_id | (grant\_id, access\_point) unikalne | Dostęp |
| `listing` | id, facility\_id, slug, title, description (markdown), disciplines, amenities, status (`draft`, `published`, `paused`), published\_at | slug unikalny | Ogłoszenia |
| `listing_photo` | id, listing\_id, file\_path, alt, position | najwyżej 8 na ogłoszenie | Ogłoszenia |
| `notice` | id, listing\_id, text, valid\_from, valid\_to | valid\_from < valid\_to | Ogłoszenia |
| `article` | id, school\_id (pusty = cały portal), slug, title, lead, body, status, published\_at | slug unikalny | Ogłoszenia |
| `discipline` | id, slug, name | slug unikalny | Ogłoszenia |
| `email_outbox` | id, to, kind, subject, body, status (`pending`, `sent`, `failed`), attempts, next\_attempt\_at, sent\_at, reservation\_id | indeks (status, next\_attempt\_at) | Powiadomienia |
| `timer` | id, facility\_id, fire\_at, event\_type, payload, status (`pending`, `fired`, `cancelled`), dedupe\_key | dedupe\_key unikalny | Silnik |
| `event_log` | id, facility\_id, type, payload, occurred\_at, causation\_id, correlation\_id | indeks (facility\_id, occurred\_at); tylko dopisywanie | Silnik |

### Jak warstwa szkoły trafia do `calendar_entry`

Warstwę szkoły Kalendarz zapisuje jako wiersze `kind = school`. Reguły tygodniowe i blokady z panelu są sumowane w rozłączne przedziały na najdłuższy horyzont rezerwacji obiektu (dla obiektów z seriami 180 dni). Przeliczenie następuje po każdej zmianie ustawień, po publikacji planu i raz na dobę. Dzięki temu ta sama blokada w bazie odrzuca zarówno podwójną rezerwację, jak i rezerwację w czasie szkoły.

Każdy termin rezerwacji to osobny wiersz `kind = reservation` z `active = true`. Hold też. Wygaśnięcie, anulowanie i konflikt ustawiają `active = false`.

### Retencja

- `reservation.email` jest zerowany 30 dni po końcu ostatniego terminu przez zadanie dzienne.
- `event_log` jest przechowywany 12 miesięcy (do potwierdzenia przez MOSiR), żeby dało się ustalić odpowiedzialność za mienie. Nie zawiera adresów e-mail. Rezerwację wskazuje `reservation_id`.
- `email_outbox` jest czyszczony 30 dni po wysłaniu.
- `payment` przechowuje tylko identyfikator transakcji w bramce. Danych kart system nie widzi.

## 7. API

REST z JSON-em pod prefiksem `/api/v1`. Czasy w ISO 8601 z przesunięciem strefy, kwoty w groszach. Każdy błąd ma format `{ error, message, details }`: `error` to kod, `message` komunikat po polsku dla użytkownika, a `details` błędy pól.

### Publiczne (bez logowania)

| Metoda i ścieżka | Co robi | Wejście | Wynik i błędy |
| --- | --- | --- | --- |
| `GET /search` | Wyszukiwanie ogłoszeń | `q`, `lat`, `lng`, `date_from` (domyślnie dziś), `days` (domyślnie 14, maks. 30), `time_from`, `time_to`, `price_max` (zł/h), `distance_km`, `discipline`, `type`, `amenities[]`, `sort` (`nearest_free`, `cheapest`, `earliest`), `page` | Lista kart: slug ogłoszenia, tytuł, szkoła, typ, odległość, cena od, zdjęcie, 3 najbliższe wolne sloty (start, koniec, cena); `total`. 20 kart na stronę |
| `GET /listings/:slug` | Strona ogłoszenia | — | Treść, aktywne komunikaty, zdjęcia, adres i współrzędne, regulamin, opis rezerwacji (typy, `slot`, `max_slots`, `lead_time`, `horizon`, kroki, pola formularza). 404 |
| `GET /facilities/:slug/availability` | Kalendarz dostępności | `date_from`, `days` (maks. 14) | Dni → sloty: start, koniec, stan (`free`, `taken`, `school`, `maintenance`, `closed`, `too_soon`), cena dla `free`, publiczny opis blokady szkoły |
| `POST /facilities/:slug/series-preview` | Podgląd serii cyklicznej | `days[]`, `time_from`, `slots`, `date_from`, `date_to` | Terminy serii ze stanem (`free`, `taken`, `school`, `maintenance`) i ceną, suma za wolne terminy. 422 `type_not_allowed`, `too_far`, `too_few_occurrences` |
| `GET /facilities` | Katalog obiektów z opublikowanymi ogłoszeniami | `type`, `discipline` | Lista obiektów |
| `POST /reservations` | Założenie holda i płatności | `facility_slug`, `type`; dla `single`: `start`, `slots`; dla `recurring`: `days[]`, `time_from`, `slots`, `date_from`, `date_to`; `email`, `terms_accepted` | 201: id, status `held`, `hold_expires_at`, terminy, cena, `payment_url`, `manage_url`. 409 `slot_taken`. 422: `invalid_email`, `terms_required`, `type_not_allowed`, `not_aligned`, `too_many_slots`, `too_soon`, `too_far`, `too_few_occurrences`, `outside_operator_hours`, `school_time`, `no_price`, `too_many_holds`. 429 `rate_limited` |
| `POST /my-reservations` | Wysłanie linków do rezerwacji | `email` | Zawsze 202, bez informacji, czy e-mail istnieje |
| `GET /articles`, `GET /articles/:slug` | Aktualności | `page` | Lista, artykuł |
| `GET /disciplines` | Słownik dyscyplin | — | Lista |

Seria jest kupowana bez terminów zajętych w podglądzie. Jeśli między podglądem a zakupem któryś termin się zajmie, API zwraca 409 `slot_taken` z odświeżonym podglądem.

### Z linku zarządzania (token w ścieżce)

| Metoda i ścieżka | Co robi | Wynik i błędy |
| --- | --- | --- |
| `GET /manage/:token` | Stan rezerwacji i płatności, terminy, bilet z PIN-em (po płatności), dostępne akcje z terminami i kwotami zwrotu | 404 zły token. 410 link wygasł |
| `POST /manage/:token/pay` | Nowy adres bramki dla rezerwacji `held`, gdy rezerwujący zamknął stronę bramki | 200 z `payment_url`. 410 `hold_expired` z 3 propozycjami terminów |
| `POST /manage/:token/cancel` | Anulowanie całości albo wybranych terminów (`occurrence_ids`) ze zwrotem według polityki | 200 z kwotą zwrotu. 409 `too_late`, `wrong_status` |
| `POST /manage/:token/occurrences/:id/rebook` | Nowy termin dla terminu `conflicted` (`start` z propozycji albo dowolny wolny o tej samej długości) | 200: termin zastępczy od razu aktywny, bez dopłaty. Stary dostaje `replaced_by_id`. 409 `slot_taken` |
| `POST /manage/:token/occurrences/:id/refund` | Zwrot za termin `conflicted` zamiast nowego terminu | 200 z kwotą zwrotu |
| `GET /manage/:token/ics` | Plik kalendarza z terminami i adresem | Plik `.ics` |

### Webhooki bramek

| Metoda i ścieżka | Co robi | Wynik |
| --- | --- | --- |
| `POST /payments/:provider/webhook` | Wynik płatności z bramki. Bramka weryfikuje podpis, a moduł zmienia status idempotentnie po `(provider, external_id)` | 200 także przy powtórzeniu. 400 zły podpis |

### Panel (sesja pracownika)

Każde żądanie sprawdza rolę i szkołę. Administrator obiektu widzi tylko obiekty swojej szkoły. Superadmin MOSiR widzi wszystko.

| Metoda i ścieżka | Co robi | Rola |
| --- | --- | --- |
| `POST /panel/session`, `DELETE /panel/session` | Logowanie testowe (wybór użytkownika z seeda), wylogowanie | Wszyscy |
| `GET /panel/onboarding`, `POST /panel/onboarding/schools` | Szkoły na platformie | operator |
| `GET/POST /panel/staff`, `PATCH /panel/staff/:id`, `POST /panel/staff/:id/resend-invite` | Konta personelu i zaproszenia | operator |
| `GET /panel/facilities` | Lista obiektów | admin, operator |
| `POST /panel/onboarding/facilities`, `PATCH /panel/onboarding/facilities/:id` | Nowy nieaktywny obiekt z wzorca, aktywacja/dezaktywacja | operator |
| `GET /panel/facilities/:id/plan` | Opublikowana wersja i szkic | admin, superadmin (odczyt) |
| `PUT /panel/facilities/:id/plan/draft` | Zapis szkicu YAML | admin |
| `POST /panel/facilities/:id/plan/validate` | Błędy z kodem, linią i kolumną | admin |
| `POST /panel/facilities/:id/plan/publish` | Publikacja szkicu jako nowej wersji. 422 przy błędach | `school_admin` własnej szkoły |
| `GET /panel/facilities/:id/plan/versions` | Historia wersji z autorem i datą | admin, superadmin |
| `GET /panel/facilities/:id/settings/schema` | Opis formularzy wygenerowany z planu: pola, typy, limity | admin, superadmin |
| `GET /panel/facilities/:id/settings`; `PUT …/settings/:key` | Wartości, zapis jednego ustawienia. 422 przy błędzie walidacji | admin (zapis), superadmin (odczyt) |
| `GET /panel/facilities/:id/readiness` | Lista braków blokujących sprzedaż | admin, superadmin |
| `GET /panel/facilities/:id/reservations` | Rezerwacje i terminy z filtrami daty i statusu, ze statusem płatności | admin, superadmin |
| `POST /panel/reservations/:id/cancel` | Anulowanie przez szkołę z powodem i pełnym zwrotem. Wysyła mail | admin |
| `GET /panel/facilities/:id/devices` | Zamki: stan pożądany i zgłoszony, łączność, kody na zamku z oknami (bez PIN-ów) | admin, superadmin |
| `GET /panel/facilities/:id/events` | Dziennik zdarzeń z paginacją | admin, superadmin |
| `GET`, `POST`, `PATCH /panel/listings`; `POST …/:id/publish`, `…/:id/pause` | Ogłoszenia. Publikacja zwraca 422 `facility_not_ready` z listą braków | admin |
| `POST /panel/listings/:id/photos`; `DELETE …/photos/:photoId` | Zdjęcia: JPG, PNG, WebP do 5 MB | admin |
| `GET`, `POST`, `PATCH`, `DELETE /panel/listings/:id/notices` | Komunikaty | admin |
| `GET`, `POST`, `PATCH /panel/articles` | Aktualności szkoły. Aktualności całego portalu tylko superadmin | admin, superadmin |
| `GET /panel/registry` | Słownik DSL dla edytora: sekcje, pola, zdarzenia, akcje, funkcje, typy ustawień, sterowniki, bramki | admin, superadmin |

### Deweloperskie (tylko z `DEV_MODULES=1`)

| Metoda i ścieżka | Co robi |
| --- | --- |
| `GET /dev/clock`, `POST /dev/clock` | Odczyt i ustawienie czasu silnika |
| `POST /dev/clock/advance` | Przesunięcie zegara o podaną liczbę minut. Budziki, których czas minął, odpalają się od razu |
| `GET /dev/state` | Oczekujące budziki, aktywne holdy, oczekujące komendy do zamków |
| `GET /dev/payments/:id`, `POST /dev/payments/:id/complete` | Strona testowej bramki: kwota i przyciski. `complete` z wynikiem `paid` albo `failed` wysyła podpisany webhook |
| `GET /dev/sim/locks` | Symulowane zamki: stan, łączność, wgrane kody z oknami, ostatnie zdarzenia |
| `POST /dev/sim/locks/:id/keypad` | Wpisanie PIN-u na klawiaturze zamka. Zamek sprawdza kod i okno według zegara silnika |
| `POST /dev/sim/locks/:id/connectivity` | Przełącznik `online`/`offline` do pokazania synchronizacji po powrocie |

## 8. Portal publiczny

Struktura portalu idzie za specyfikacją Sportowego Rzeszowa: strona główna, katalog obiektów, wyszukiwanie po dyscyplinach, profil obiektu z kalendarzem dostępności, formularz rezerwacji, płatność, maile i aktualności. Od niej różnią się trzy rzeczy: profil obiektu jest ogłoszeniem, wyszukiwanie sortuje po „najbliżej z wolnym terminem”, a rezerwujący nie ma konta.

| Trasa | Zawartość | Dane z API | Stany szczególne |
| --- | --- | --- | --- |
| `/` | Pasek wyszukiwania (co, gdzie, od kiedy) i skróty: Dziś wieczorem, Jutro, Weekend, Orlik, Sala. Sekcja „Wolne dziś wieczorem w pobliżu” z 6 kartami. Kafle dyscyplin, gdzie kliknięcie otwiera wyszukiwanie z filtrem. 3 ostatnie aktualności | `search` (sort `nearest_free`, dziś od 17:00), `disciplines`, `articles` | Brak zgody na lokalizację: sortowanie po najwcześniejszym wolnym terminie i prośba o wybór dzielnicy |
| `/szukaj` | Lista kart (20 na stronę), licznik wyników, sortowanie, panel filtrów (na telefonie wysuwany od dołu). Filtry w adresie strony | `search` | Brak wyników: najbliższy wolny termin poza filtrami i przycisk „Poluzuj filtry” |
| `/obiekty` | Katalog obiektów z ogłoszeniami, pogrupowany po typie | `facilities` | — |
| `/o/:slug` | Ogłoszenie: komunikaty na górze, tytuł, szkoła, adres z linkiem do map, galeria (do 8 zdjęć), opis, dyscypliny, udogodnienia, kalendarz dostępności, regulamin do rozwinięcia. Przełącznik „Jednorazowo / Co tydzień”, gdy plan pozwala na serie. Na telefonie przycisk „Rezerwuj” przyklejony do dołu ekranu | `listings/:slug`, `availability`, `series-preview` | Ogłoszenie wstrzymane: 404 z linkiem do wyszukiwania |
| `/o/:slug/rezerwuj?start=&slots=` albo `?series=` | Podsumowanie: obiekt, termin albo lista terminów serii, cena. Pole e-mail, zgoda na regulamin z linkiem, jedno zdanie o danych, przycisk „Rezerwuj i zapłać” | `POST reservations` | Błędy z API przy polu albo nad formularzem. `slot_taken`: powrót do kalendarza albo podglądu serii z odświeżonymi slotami |
| Testowa bramka | Strona bramki z kwotą i przyciskami. W produkcji strona operatora płatności | `dev/payments` | — |
| `/r/:token` | Strona rezerwacji. Przy `held`: licznik do `hold_expires_at` i „Zapłać”. Po płatności: bilet (obiekt, adres, terminy, cena, PIN z oknem ważności, jak wejść), „Dodaj do kalendarza”, „Anuluj” całość albo termin z kwotą zwrotu. Przy terminie `conflicted`: komunikat szkoły, 3 propozycje, „Wybierz inny termin”, „Zwróć pieniądze” | `manage/:token` | Licznik na zerze: „Termin wrócił do puli” i propozycje. Link wygasł: „Wpisz e-mail, wyślemy aktualne linki” |
| `/moje-rezerwacje` | Pole e-mail i przycisk. Zawsze ten sam komunikat po wysłaniu | `POST my-reservations` | — |
| `/aktualnosci`, `/aktualnosci/:slug` | Lista i artykuł | `articles` | — |
| `/regulamin`, `/prywatnosc` | Strony statyczne | — | — |
| `/symulator` (tylko `DEV_MODULES=1`) | Obiekty i ich punkty dostępu. Przy każdym zamku klawiatura, stan (zamknięty, otwarty), łączność, wgrane kody z oknami i log. Na górze zegar silnika z przyciskami przeskoku | `dev/sim`, `dev/clock` | — |

Bramka po płatności wraca na `/r/:token`. Ta sama strona jest w mailu, więc rezerwujący nie potrzebuje osobnego ekranu potwierdzenia.

### Karta ogłoszenia w wynikach

Zdjęcie, tytuł, szkoła, odległość (gdy jest lokalizacja), „od 80 zł/h” i trzy najbliższe wolne godziny jako przyciski. Kliknięcie godziny prowadzi prosto do `/o/:slug/rezerwuj`.

### Kalendarz dostępności na stronie ogłoszenia

- Pasek 7 dni z datami i strzałkami w przód, najdalej do `horizon`.
- Pod wybranym dniem siatka slotów: wolne (klikalne, z ceną), zajęte (wyszarzone), „zajęcia szkolne” (z publicznym opisem blokady, jeśli jest), „zamknięte”, „za późno na rezerwację”.
- Pierwsze kliknięcie zaznacza slot. Kliknięcie sąsiedniego wolnego slotu rozszerza wybór, najwyżej do `max_slots`. Pod siatką jest suma ceny i przycisk dalej.
- W trybie „Co tydzień” zamiast siatki jest wybór dni, godziny i zakresu dat. Pod nim lista terminów serii: wolne z ceną, zajęte z powodem. Suma dotyczy tylko wolnych.
- Dostępność odświeża się przy wejściu na stronę i co 60 s, gdy karta przeglądarki jest aktywna.

### Zasady wspólne

- Projekt od szerokości 360 px, jedna kolumna na telefonie, przyciski co najmniej 44 px.
- Daty w formacie „wt 16 gru, 19:00–20:00”, ceny jako „120 zł”. Wszystkie komunikaty po polsku.
- Strony ogłoszeń, katalogu i aktualności są renderowane na serwerze, żeby szybko się ładowały i działały w wyszukiwarkach. Kalendarz dostępności i formularze działają po stronie klienta.
- Mapa wyników jest poza MVP, tak jak w specyfikacji Rzeszowa. Odległość liczymy, ale wyniki pokazujemy jako listę.

## 9. Panel CMS

Panel odpowiada panelom zarządcy obiektu i administratora ze specyfikacji Rzeszowa. Godziny, ceny i blokady nie są tu jednak sztywnymi ekranami. To formularze wygenerowane z sekcji `settings` planu.

Role w panelu są dwie. **Superadmin MOSiR** prowadzi platformę: zakłada szkoły i konta administratorów obiektów, publikuje aktualności portalu, widzi wszystkie obiekty. **Administrator obiektu** jest wskazany przez szkołę i ustala zasady obiektów swojej szkoły: plan, godziny, ceny, płatności i zwroty, blokady, ogłoszenia.

| Trasa | Zawartość | Role |
| --- | --- | --- |
| `/panel/logowanie` | E-mail i hasło; w demo także wybór konta z seeda | Wszyscy pracownicy |
| `/panel` | Pulpit: obiekty ze statusem gotowości i listą braków, rezerwacje na dziś i jutro, zamki offline, 10 ostatnich zdarzeń | admin, superadmin |
| `/panel/szkoly` | Szkoły na platformie | superadmin |
| `/panel/konta` | Konta administratorów obiektów | superadmin |
| `/panel/szkoly` | Nowy obiekt z planu wzorcowego i aktywacja/dezaktywacja | operator |
| `/panel/obiekty/:id/ustawienia` | Formularze z `settings`. Zapis pojedynczego pola z walidacją i komunikatem przy polu | admin; superadmin podgląd |
| `/panel/obiekty/:id/plan` | Edytor YAML z podpowiedziami ze słownika. Walidacja 500 ms po przerwie w pisaniu, błędy przy liniach. Przyciski „Sprawdź” i „Opublikuj”. Lista wersji z autorem i datą, różnice względem opublikowanej | admin; superadmin podgląd |
| `/panel/obiekty/:id/rezerwacje` | Widok tygodnia (warstwa szkoły, terminy, holdy) i lista z filtrami. Szczegóły rezerwacji z płatnością i zwrotami, anulowanie z powodem | admin; superadmin podgląd |
| `/panel/obiekty/:id/zamki` | Zamki obiektu: łączność, stan, kody na zamku z oknami (bez PIN-ów), komendy, które nie doszły | admin, superadmin |
| `/panel/obiekty/:id/zdarzenia` | Dziennik zdarzeń z filtrem typu i łańcuchem przyczyn | admin, superadmin |
| `/panel/ogloszenia` | Ogłoszenia szkoły. Edycja: obiekt, tytuł, opis (markdown), dyscypliny, udogodnienia, zdjęcia, komunikaty z datami. „Opublikuj” jest zablokowane dla niegotowego obiektu i pokazuje listę braków | admin |
| `/panel/aktualnosci` | Aktualności szkoły. Aktualności całego portalu tylko dla superadmina | admin, superadmin |

### Gotowość obiektu

Obiekt jest gotowy do sprzedaży, gdy spełnia cztery warunki:

1. Ma opublikowany plan bez błędów.
2. Wszystkie wymagane ustawienia mają wartości.
3. Każdy włączony moduł zgłasza gotowość. Na przykład Cennik sprawdza, czy pokrywa godziny operatora, a Dostęp, czy każdy punkt ścieżki ma działające urządzenie.
4. Ma adres i współrzędne.

Braki widać na pulpicie i przy publikacji ogłoszenia, jako listę zdań z linkiem do pola, które trzeba uzupełnić.

## 10. Przepływy end-to-end

### F1. Wyszukiwanie (`GET /search`)

1. Ogłoszenia wybierają ogłoszenia `published` obiektów o statusie `ready`, zgodne z `q`, typem, dyscypliną i udogodnieniami. Pole `q` przeszukuje tytuł, nazwę szkoły, ulicę, typ i dyscypliny.
2. Dla każdego obiektu Kalendarz zwraca wolne sloty w oknie od `date_from` przez `days` dni, przycięte do `time_from` i `time_to` oraz do `lead_time` i `horizon` z planu.
3. Cennik wycenia każdy slot. Sloty droższe niż `price_max` odpadają.
4. Obiekty bez wolnego slotu idą na koniec listy.
5. Sortowanie `nearest_free` porządkuje po odległości, a przy braku lokalizacji po pierwszym wolnym slocie. `cheapest` sortuje po najniższej cenie wolnego slotu, a `earliest` po pierwszym wolnym slocie.
6. Odpowiedź zawiera 20 kart z trzema pierwszymi wolnymi slotami każda.

### F2. Rezerwacja, czyli hold i płatność (`POST /reservations`)

1. API sprawdza limity: e-mail i adres IP.
2. Rezerwacje sprawdzają dane: format e-maila, zgodę na regulamin, dozwolony typ, wyrównanie startu do slotu, `slots` ≤ `max_slots`, `lead_time`, `horizon` (dla serii `recurring.horizon` i `min_occurrences`), godziny operatora, cenę (`no_price`) i liczbę aktywnych holdów na e-mail. Seria jest rozwijana na listę terminów.
3. W jednej transakcji powstają: rezerwacja `held` z ceną i wersją cennika, jej terminy, wiersze `calendar_entry` (`active = true`) dla każdego terminu, token zarządzania, budzik `hold.expired` na `hold_expires_at` i zdarzenie `reservation.held` w dzienniku.
4. W tej samej transakcji Rezerwacje wołają krok potwierdzenia. Płatności zakładają płatność `pending` w bramce z planu i zwracają `payment_url`.
5. Po zatwierdzeniu transakcji Dostęp reaguje na `reservation.held` i zakłada nieaktywny grant z oknami wszystkich terminów. Na zamki jeszcze nic nie trafia.
6. Jeśli baza odrzuci którykolwiek wiersz kalendarza przez `EXCLUDE`, transakcja się cofa. Wtedy API zwraca 409 `slot_taken`, gdy w tym czasie jest inna rezerwacja, albo 422 `school_time`, gdy to czas szkoły.
7. API odpowiada 201, a front przekierowuje do bramki.

### F3. Płatność (`POST /payments/:provider/webhook`)

1. Bramka weryfikuje podpis. Płatności szukają płatności po `(provider, external_id)`. Powtórzony webhook kończy się bez zmian.
2. Wynik `paid`: płatność `paid` i zdarzenie `payment.succeeded`.
3. Rezerwacje reagują. Jeśli rezerwacja jest `held` i hold nie minął, w jednej transakcji: status `confirmed`, anulowanie budzika `hold.expired`, budziki `reservation.starting` (start − 2 h), `reservation.started` (start) i `reservation.ended` (koniec) dla każdego terminu, zdarzenie `reservation.confirmed`.
4. Dostęp reaguje na `reservation.confirmed`: aktywuje grant, wylicza PIN i dla każdego punktu ścieżki zapisuje przydział ze strategią `native`. Sterownik wgrywa kod z oknami na zamek. Brak potwierdzenia od zamka zostawia przydział jako `to_install`, a reconciler ponawia.
5. Powiadomienia wysyłają mail z biletem: PIN, okna, instrukcja wejścia, link zarządzania.
6. Jeśli wpłata przyszła po wygaśnięciu holda, rezerwacja zostaje `expired`, a Płatności od razu robią pełny zwrot z powodem `late_payment`.
7. Wynik `failed`: płatność `failed`. Rezerwacja zostaje `held` do końca holda, więc rezerwujący może spróbować jeszcze raz przez `/manage/:token/pay`.

### F4. Wygaszenie holda (budzik `hold.expired`)

1. Jeśli rezerwacja nadal jest `held`: status `expired`, `calendar_entry.active = false` dla wszystkich terminów, zdarzenie `reservation.expired`.
2. Płatności oznaczają płatność jako `expired`. Dostęp unieważnia nieaktywny grant, więc kod nigdy nie trafia na zamek (S2). Powiadomienia wysyłają mail „termin wrócił do puli”.
3. Jeśli status jest inny, budzik kończy się bez zmian. Dzięki temu jest idempotentny.

### F5. Blokada szkoły (zapis `blokady_szkoly` w panelu)

1. Silnik zapisuje nową wersję ustawienia i emituje `settings.changed`.
2. Kalendarz przelicza warstwę szkoły i znajduje aktywne terminy nachodzące na nowe przedziały.
3. W jednej transakcji: dezaktywuje wiersze tych terminów, zapisuje nowe wiersze `kind = school` i emituje `calendar.conflict_detected` z listą terminów.
4. Rezerwacje oznaczają każdy z nich jako `conflicted`, liczą trzy propozycje terminów i emitują `reservation.conflicted`. Reszta serii działa dalej.
5. Dostęp zdejmuje z zamków okna kolizyjnych terminów. PIN serii działa dalej w pozostałych oknach.
6. Powiadomienia wysyłają rezerwującemu mail z propozycjami i linkiem zarządzania, a reguła z planu powiadamia administratora obiektu.
7. Rezerwujący wybiera w `/r/:token` nowy termin (F6) albo zwrot (F7). Jeśli do startu kolizyjnego terminu nic nie wybierze, budzik startu robi pełny zwrot za ten termin z powodem `school_block`.

### F6. Zmiana terminu po konflikcie (`POST /manage/:token/occurrences/:id/rebook`)

Powstaje termin zastępczy o tej samej długości, od razu aktywny i bez dopłaty. Stary termin dostaje `replaced_by_id` i status `rebooked`. Kalendarz zajmuje nowy okres, Dostęp dokłada okno do PIN-u, a budziki i mail z biletem wyglądają jak w F3.

### F7. Anulowanie i zwrot (`POST /manage/:token/cancel`, `…/occurrences/:id/refund`)

1. Anulowanie jest dozwolone dla terminów `active` rezerwacji `confirmed`, gdy teraz < start − `cancel_until`. Później API zwraca 409 `too_late` z informacją, do kiedy było można.
2. Płatności liczą zwrot według polityki `refund` z planu, od kwoty faktycznie zapłaconej za te terminy. Kwotę widać przed kliknięciem dzięki `payments.refund_quote`.
3. Wynik: terminy `cancelled` (albo `refunded` dla kolizyjnych), zwolniony kalendarz, anulowane budziki, okna zdjęte z kodu, zwrot w bramce, zdarzenia i mail. Gdy anulowane są wszystkie terminy, rezerwacja dostaje status `cancelled`, a grant jest unieważniony.

### F8. Publikacja planu (`POST …/plan/publish`)

1. Walidacja całego planu połączonego z szablonem. Przy błędach odpowiedź 422 z listą.
2. Kompilacja do modelu obiektu, zapis nowej `plan_version` jako `published` i oznaczenie poprzedniej jako `superseded`.
3. Silnik podmienia model obiektu w pamięci, emituje `plan.published` i przelicza gotowość.
4. Kalendarz przelicza warstwę szkoły (konflikty jak w F5). Dostęp porównuje urządzenia i ścieżki z nowym planem i przenosi aktywne granty na nowe przydziały.
5. Istniejące rezerwacje zachowują swoją `plan_version_id` i cenę.

### F9. Wejście kodem (symulator)

1. Użytkownik wpisuje PIN na klawiaturze zamka w `/symulator`.
2. `sim-smartlock` sprawdza kod i okno według zegara silnika, tak jak prawdziwy zamek z natywnymi kodami. Wynik to `credentials.accepted` i `lock.opened` albo `credentials.rejected`.
3. Zdarzenia trafiają do dziennika z punktem dostępu i grantem. Od etapu Incydentów pierwsze użycie kodu w terminie uruchamia check-in, a 5 błędnych prób w 10 minut alert (S6).
4. Zamek w trybie „offline” dalej przyjmuje kody, które już ma. Zmiany (nowe kody, unieważnienia) czekają w stanie pożądanym i trafiają na zamek po powrocie do trybu „online”.

## 11. Katalog zdarzeń MVP

Każde zdarzenie ma też pola wspólne: `id`, `facility_id`, `occurred_at`, `causation_id` (zdarzenie, które je wywołało) i `correlation_id` (cały łańcuch). Payload nigdy nie zawiera adresu e-mail ani PIN-u.

| Zdarzenie | Emituje | Kiedy | Pola payloadu | Reagują |
| --- | --- | --- | --- | --- |
| `settings.changed` | Silnik | Zapis ustawienia w panelu | key, type, version, author\_id | Kalendarz (swoje klucze), silnik (gotowość) |
| `plan.published` | Silnik | Publikacja planu | version | Wszystkie moduły, silnik (gotowość) |
| `facility.readiness_changed` | Silnik | Zmiana listy braków | ready, missing | Ogłoszenia |
| `school_block.added` | Kalendarz | Nowy przedział w warstwie szkoły | period, public\_description | Reguły |
| `school_block.removed` | Kalendarz | Usunięty przedział | period | Reguły |
| `calendar.conflict_detected` | Kalendarz | Nowy przedział szkoły nachodzi na terminy | period, occurrence\_ids | Rezerwacje |
| `reservation.held` | Rezerwacje | Założenie holda | reservation\_id, type, occurrence\_ids, price\_amount, hold\_expires\_at | Dostęp |
| `reservation.confirmed` | Rezerwacje | Po `payment.succeeded` | reservation\_id, occurrence\_ids | Dostęp, Powiadomienia, reguły |
| `reservation.expired` | Rezerwacje | Budzik holda | reservation\_id | Płatności, Dostęp, Powiadomienia |
| `reservation.cancelled` | Rezerwacje | Link zarządzania albo panel | reservation\_id, occurrence\_ids, by (`customer`, `staff`), reason | Płatności, Dostęp, Powiadomienia |
| `reservation.conflicted` | Rezerwacje | Po `calendar.conflict_detected` | reservation\_id, occurrence\_ids, proposals | Dostęp, Powiadomienia, reguły |
| `reservation.starting` | Rezerwacje | Budzik 2 h przed startem terminu | reservation\_id, occurrence\_id | Powiadomienia (przypomnienie) |
| `reservation.started` | Rezerwacje | Budzik na start terminu | reservation\_id, occurrence\_id | Reguły (w etapie dyspozytora urządzenia) |
| `reservation.ended` | Rezerwacje | Budzik na koniec terminu | reservation\_id, occurrence\_id | Reguły, Rezerwacje (status `completed`) |
| `payment.created` | Płatności | Krok potwierdzenia | payment\_id, reservation\_id, amount | Dziennik |
| `payment.succeeded`, `payment.failed` | Płatności | Webhook bramki | payment\_id, reservation\_id | Rezerwacje |
| `payment.expired` | Płatności | Po `reservation.expired` | payment\_id | Dziennik |
| `payment.refunded` | Płatności | Wykonany zwrot | payment\_id, amount, reason, occurrence\_ids | Powiadomienia |
| `access.granted`, `access.activated`, `access.revoked` | Dostęp | Zmiana stanu grantu | grant\_id, reservation\_id, windows | Dziennik |
| `credentials.accepted`, `credentials.rejected` | Dostęp (ze sterownika) | Kod wpisany na zamku | access\_point, grant\_id (gdy znany) | Reguły |
| `lock.opened` | Dostęp (ze sterownika) | Zamek się otworzył | access\_point, by (`credential`, `remote`) | Dziennik |
| `device.offline`, `device.online` | Dostęp | Zmiana łączności | device\_id | Dostęp (synchronizacja), reguły |
| `listing.published`, `listing.paused` | Ogłoszenia | Zmiana stanu ogłoszenia | listing\_id, reason | Dziennik |
| `article.published` | Ogłoszenia | Publikacja aktualności | article\_id | Dziennik |
| `notification.sent`, `notification.failed` | Powiadomienia | Wynik wysyłki | outbox\_id, kind, reservation\_id, attempts | Dziennik |

Nazwy zdarzeń mają postać `obszar.czynność_w_czasie_przeszłym`. Zdarzenie zapisuje się do dziennika w tej samej transakcji co zmiana, którą opisuje, a słuchacze dostają je po zatwierdzeniu transakcji.

## 12. Bezpieczeństwo, RODO i limity

### Tokeny w linkach

- Token to 32 losowe bajty w base64url. W bazie leży tylko jego skrót SHA-256.
- Token zarządzania powstaje przy holdzie i jest ważny do 30 dni po końcu ostatniego terminu.

### Kody dostępu

- PIN ma 6 cyfr i jest wyliczany z sekretu serwera i identyfikatora grantu (HMAC-SHA256). W bazie nie ma go jawnie, więc wyciek bazy nie zdradza kodów, a strona rezerwacji może pokazać PIN ponownie.
- Gdy PIN pokrywa się z innym aktywnym kodem na tych samych zamkach, silnik podbija `pin_version` i wylicza nowy.
- Każdy kod ma okna ważności z końcem. Poza oknami zamek go odrzuca, także offline.
- Transmisja do zamków należy do sterownika. W projekcie docelowym komendy są szyfrowane AES-128 i podpisane SHA-256, zgodnie z PRD MOSiR. `sim-smartlock` tylko to deklaruje.
- Panel pokazuje kody na zamkach jako okna i identyfikatory grantów, bez PIN-ów.

### Płatności

- System nie widzi danych kart. Obsługuje je bramka, a my przechowujemy tylko identyfikator transakcji.
- Webhook jest przyjmowany tylko z poprawnym podpisem. Zmiana statusu jest idempotentna po `(provider, external_id)`.
- Kwota płatności pochodzi z rezerwacji, a nie z żądania przeglądarki.

### Limity

| Limit | Wartość | Gdzie ustawiany |
| --- | --- | --- |
| Aktywne holdy na e-mail | 3 | Plan: `booking.max_active_holds_per_email` |
| Nowe rezerwacje z jednego IP | 10 na godzinę | Konfiguracja API |
| `POST /my-reservations` | 5 na e-mail na godzinę | Konfiguracja API |
| Wyszukiwanie | 60 zapytań na minutę z jednego IP | Konfiguracja API |

W MVP liczniki limitów są w pamięci procesu API. Przy więcej niż jednej instancji przechodzą do Redisa.

### Dane osobowe

- Od rezerwującego zbieramy tylko e-mail, przy każdej rezerwacji osobno. Konta nie ma. Podstawą przetwarzania jest wykonanie usługi, czyli rezerwacji.
- E-mail jest zerowany 30 dni po końcu ostatniego terminu. Rezerwacja zostaje w statystykach bez danych osobowych.
- Adresy IP nie są zapisywane. Służą tylko do liczników limitów w pamięci.
- Lokalizacja użytkownika trafia tylko do zapytania wyszukiwania i nie jest logowana.
- Dziennik zdarzeń i logi aplikacji nie zawierają e-maili ani PIN-ów. W logach adres jest maskowany (`a***@b.pl`).
- Odpowiedzi `my-reservations` są zawsze takie same, więc nie da się sprawdzić, czy ktoś ma rezerwację.

### Pracownicy i panel

- Pracownik loguje się e-mailem i hasłem; hashe scrypt (`N=32768`, `r=8`, `p=1`, losowa sól 16 B) są w `staff_user.password_hash`. Brak hasła oznacza konto oczekujące na jego ustawienie.
- `POST /api/v1/panel/login` zwraca jedną odpowiedź 401 dla złego hasła, nieznanego, wyłączonego, zaproszonego i zablokowanego konta. Nieznany e-mail uruchamia weryfikację dummy scrypt.
- Pięć błędnych prób blokuje konto na 15 minut w Postgresie (`failed_logins`, `locked_until`), niezależnie od instancji API. Blokada i `last_login_at` używają zegara silnika. Dodatkowe limity IP i e-mail: 15 prób/minutę w pamięci procesu.
- Sesja w ciasteczku `HttpOnly`, `Secure` poza localhost, `SameSite=Lax`, ważna 12 godzin zegara ściennego, zawiera wyłącznie `{ userId, sv, exp }` z podpisem HMAC. `SESSION_SECRET_PREVIOUS` opcjonalnie weryfikuje stare podpisy; tylko `SESSION_SECRET` podpisuje nowe.
- Każde żądanie personelu i DAL odczytuje po PK rolę, szkołę, `session_version` i `disabled_at`. Brak konta, wyłączenie lub inna wersja unieważnia sesję od razu; rola i szkoła zawsze pochodzą z bazy. Obiekt musi należeć do szkoły użytkownika.
- `DELETE /api/v1/panel/session` usuwa lokalną sesję; `POST /api/v1/panel/session/revoke-all` podbija wersję i wylogowuje wszystkie urządzenia. Mutacje z sesją wymagają zgodnego nagłówka Origin (poza testami).
- Parametr `next` dopuszcza wyłącznie lokalne ścieżki panelu lub dyspozytora. Zdarzenia `staff.logged_in` i `staff.login_locked` zawierają identyfikator konta, bez e-maila i hasła.
- W demo (`DEV_MODULES=1`) pozostaje wybór konta oraz formularz hasła. Seed ustawia hashe `DEMO_STAFF_PASSWORD` (domyślnie `sport-po-dzwonku-demo`).
- Dyrektor i administrator obiektu to jedna rola: `school_admin`. Edytuje i publikuje plan oraz wszystkie ustawienia wyłącznie obiektów własnej szkoły: ceny, godziny dostępności, przerwy serwisowe, czas na płatność i długość PIN-u.
- Operator MOSiR (`operator`) dopuszcza szkoły i obiekty oraz zakłada konta administratorów. Ustawienia i plany wszystkich obiektów ma tylko do odczytu; próba zapisu lub walidacji planu kończy się 403.
- Pole `owner` w dodatkowych deklaracjach DSL zachowujemy dla zgodności ze starszymi planami. Nie przyznaje operatorowi prawa edycji; także dodatkowymi danymi zarządza administrator szkoły.
- Zmiany ustawień i planów zapisują autora.
- Operator zarządza personelem w `/panel/konta`: `GET/POST /api/v1/panel/staff`, `PATCH /api/v1/panel/staff/:id` (rola/szkoła albo `disabled`) i `POST /api/v1/panel/staff/:id/resend-invite`. Wszystkie trasy wymagają `staff.manage`. Rola i szkoła są sprawdzane w aplikacji oraz constraints bazy: `school_admin` wymaga szkoły, `operator` wymaga pustej szkoły.
- Pierwsze konto tworzy `npm run staff:create -- --email … --role operator [--name …]`, bez hasła w env. Skrypt wypisuje link ustawienia hasła. Dla administratora szkoły podaje się `--role school_admin --school <slug>`.
- `staff_token` przechowuje wyłącznie SHA-256(token + `TOKEN_PEPPER`); token zawiera 32 losowe bajty. Zaproszenia mają 72 h, resety 1 h na zegarze silnika. Nowy reset odwołuje wszystkie starsze niewykorzystane linki. Wydanie i konsumpcja blokują wiersz konta; `UPDATE … used_at IS NULL AND expires_at > ctx.now` wraz ze zmianą hasha, odwołaniem sesji i wyczyszczeniem lockoutu odbywa się w jednej transakcji.
- Publiczne `/panel/haslo/:token` i `POST /api/v1/panel/password` ustawiają hasło i sesję. Polityka: minimum 12 znaków, maksimum 256, krótka lista popularnych haseł. Strona linku nie wysyła nagłówka Referer do kolejnych stron i nie jest indeksowana.
- Publiczne `/panel/logowanie/reset` i `POST /api/v1/panel/password/reset-request` zwracają tę samą odpowiedź 200 niezależnie od istnienia, aktywności i limitowania konta. `recovery_limit` zawiera HMAC adresu i okno 3/h na zegarze silnika. Blokada transakcyjna działa między instancjami API. Transport poczty nie ujawnia błędu wysyłki użytkownikowi; ponowienie zaproszenia/resetu generuje nowy link. Szablony `staff_invite` i `staff_password_reset` są po polsku i używają transportu Resend/dev mailbox.
- Zmiana roli, szkoły, wyłączenie i włączenie konta podbijają `session_version` oraz unieważniają linki do hasła. Nie można wyłączyć siebie ani wyłączyć lub zdegradować ostatniego aktywnego operatora. Wspólna blokada transakcyjna w Postgresie chroni równoczesne zmiany. Zdarzenia `staff.*` zawierają tylko ID konta.
- `/panel/szkoly` i `/api/v1/panel/onboarding/*` wymagają `facility.onboard`: operator dodaje szkołę, tworzy nieaktywny obiekt z opublikowanego planu wzorcowego (`publishPlan` + kalendarz + symulator) i zmienia jego aktywność. Nowy obiekt otrzymuje domyślne ustawienia wzorca; szkoła dostosowuje je przed aktywacją. `facility.disabled_at` usuwa obiekt z katalogu, profilu i wyszukiwania; status jest sprawdzany przy odczycie cache oraz po uzyskaniu blokady zasobu przy rezerwacji. Dezaktywacja blokuje też nowe przeniesienia, zachowując obsługę istniejących rezerwacji. Zapis aktywności unieważnia cache po commicie. `school_admin` otrzymuje 403 na wszystkich trasach zarządzania personelem i onboardingiem.


### Wejście i pliki

- Każde wejście API jest walidowane schematem po stronie serwera. Pola nieznane są odrzucane.
- Zdjęcia: tylko JPG, PNG i WebP do 5 MB. Typ sprawdzany po zawartości pliku, nazwa generowana przez serwer.
- Markdown z panelu jest czyszczony z HTML-a przed wyświetleniem.

### Błędy i logi

- Logi w formacie JSON z `correlation_id` w każdym wpisie.
- Błąd 5xx zwraca identyfikator do zgłoszenia, bez szczegółów technicznych.

Poza tym etapem zostają kopie zapasowe, monitoring i TOTP 2FA operatorów.

## 13. Jakość kodu

Kod i działające demo są najważniejsze. Jakości pilnują narzędzia w CI, a nie dobra wola.

### Zasady

- TypeScript w trybie `strict` w całym repozytorium. Zakaz `any` poza adapterami do bibliotek zewnętrznych.
- ESLint i Prettier z jedną konfiguracją dla całego monorepo.
- Granice pakietów z sekcji 2 sprawdza dependency-cruiser.
- Logika domeny (statusy, wycena, sloty, serie, limity, okna kodów, zwroty) to czyste funkcje bez bazy i bez HTTP. Kontrolery i repozytoria tylko ją wołają.
- Każdy moduł ma README: co robi, kontrakt, zdarzenia, tabele.
- Kody błędów w `snake_case`, spójne między API a komunikatami frontu.
- Czas wyłącznie z zegara silnika.

### Testy

| Poziom | Co testujemy | Narzędzie |
| --- | --- | --- |
| Jednostkowe silnika | Parser i walidator planu (każdy kod błędu z sekcji 5), łączenie z szablonem, wiązanie ustawień, reguły, budziki na sztucznym zegarze | Vitest |
| Jednostkowe modułów | Cennik (wycena przez granice wierszy, `no_price`), sloty Kalendarza (warstwy, `lead_time`, `horizon`), rozwijanie serii i zmiana czasu w serii, przejścia statusów rezerwacji i terminów, polityka zwrotów, wyliczanie PIN-u i kolizje kodów, okna grantu, limity | Vitest |
| Integracyjne z bazą | Dwa równoległe holdy na ten sam slot: dokładnie jeden przechodzi. Hold w czasie szkoły jest odrzucony. Blokada szkoły oznacza termin jako `conflicted`, a reszta serii zostaje. Powtórzony webhook nie zmienia stanu. Spóźniona wpłata daje zwrot | Vitest i Testcontainers z Postgresem |
| API end-to-end | Scenariusze S1, S2, S3 i S4 przez HTTP, z testową bramką, symulatorem zamka i odczytem maili z Mailpita | Vitest i Supertest |
| Front | Ścieżka S1 w przeglądarce: wyszukanie, wybór slotu, e-mail, bramka, bilet z PIN-em | Playwright, jeśli zdążymy |

### CI

GitHub Actions przy każdym pushu: instalacja, sprawdzenie typów, lint, granice pakietów, testy jednostkowe i integracyjne. Czerwony build blokuje merge do `main`.

## 14. Uruchomienie i dane demo

### Uruchomienie

1. `docker compose up` startuje cztery usługi: `postgres`, `api`, `web`, `mailpit`.
2. `pnpm db:migrate` i `pnpm db:seed` przygotowują bazę i dane demo.
3. Adresy: portal `http://localhost:3000`, panel `http://localhost:3000/panel`, symulator `http://localhost:3000/symulator`, API `http://localhost:4000`, skrzynka testowa `http://localhost:8025`.
4. W demo `DEV_MODULES=1` włącza sztuczny zegar, testową bramkę, symulator zamków i podgląd stanu.

### Dane demo

Wyzwanie MOSiR wymaga danych testowych dla 5 obiektów pilotażowych. Seed tworzy:

| Co | Ile i jakie |
| --- | --- |
| Pracownicy | Superadmin MOSiR. Dla każdej z dwóch szkół administrator obiektu |
| Szkoły | 2 szkoły o fikcyjnych nazwach |
| Obiekty | 5: Orlik przy ul. Husarskiej (slot 60 min, ceny 80, 120 i 100 zł), drugi Orlik, sala gimnastyczna (slot 90 min) i dwa obiekty dodatkowe w innych dzielnicach Lublina, żeby wyniki wyszukiwania miały sens |
| Plany | Z szablonów `orlik-samoobslugowy` i `sala-z-obsluga`. Warstwa szkoły pn–pt 8:00–15:00 |
| Ogłoszenia | Po jednym na obiekt, ze zdjęciami, dyscyplinami i udogodnieniami. Jeden aktywny komunikat |
| Aktualności | 2 wpisy |
| Rezerwacje | Kilkanaście potwierdzonych na najbliższe 7 dni, żeby kalendarze nie były puste. Jedna potwierdzona rezerwacja sali w przyszłą sobotę 10:00–11:30, na którą w scenariuszu S3 administrator obiektu nałoży dzień otwarty 9:00–14:00 |

Scenariusz demo krok po kroku jest w zakładce głównej, w sekcji „Zakres”.

## 15. Porównanie ze specyfikacją Sportowego Rzeszowa

| Element specyfikacji Rzeszowa | U nas | Dlaczego |
| --- | --- | --- |
| Aktualności | Tak, w module Ogłoszenia | Wypełniają stronę główną, a są tanie w budowie |
| Kalendarz wydarzeń, zawodów i turniejów | Nie | Poza wyzwaniem MOSiR |
| Katalog klubów, treningów, panel klubu | Nie. Klub rezerwuje serię jak każdy, bez konta | Poza MVP, zgodnie z decyzją zespołu |
| Katalog obiektów | Tak, `/obiekty` | — |
| Wyszukiwanie i filtrowanie po dyscyplinach | Tak, filtr i kafle na stronie głównej | Dodatkowo wyszukiwanie tekstem, filtr daty, ceny i odległości, sortowanie „najbliżej z wolnym terminem” |
| Profil obiektu z kalendarzem dostępności | Tak, jako ogłoszenie | Szkoła publikuje i wstrzymuje ogłoszenie niezależnie od planu |
| Proces: dyscyplina, obiekt, kalendarz, formularz, blokada terminu, płatność, webhook, mail | Tak, z testową bramką o tym samym kontrakcie co prawdziwa | Prawdziwa bramka to później tylko nowy plugin |
| Rezerwacja bez konta | Tak, jako jedyna opcja | Minimalizacja danych zgodnie z RODO |
| Panel zarządcy: godziny, ceny, blokady, rezerwacje | Tak, w panelu CMS. Godziny, ceny i blokady to formularze wygenerowane z planu | Nowy obiekt nie wymaga nowych ekranów |
| Panel zarządcy: statusy płatności | Tak, przy rezerwacjach | — |
| Panel administratora: użytkownicy, treści, wszystkie obiekty | Tak, rola superadmin MOSiR | — |
| Stack: Go, Supabase, Stripe, Resend, Railway | Nie. TypeScript w całym repo, Postgres jak u nich, SMTP i Mailpit, bramka testowa | Jeden język dla silnika, modułów i frontu. Brak zależności od usług zewnętrznych w demo |
| Wymagania: blokada podwójnych rezerwacji w bazie, walidacja serwerowa, role, RODO | Tak, wszystkie | Sekcje 6 i 12 |
| Wymagania: synchronizacja płatności, idempotentne webhooki | Tak | Sekcje 10 (F3) i 12 |
| Poza MVP u nich: rezerwacje cykliczne, faktury, SMS, mapa, listy oczekujących, karnety | Rezerwacje cykliczne mamy w MVP. Reszta też poza MVP | Wyzwanie wymaga serii dla klubów (S4). Typ rezerwacji i moduły to gotowe miejsca na resztę |
