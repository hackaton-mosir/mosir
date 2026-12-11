# Jak działa DSL

Ten dokument opisuje, co system robi z planem: od publikacji, przez reakcję na zdarzenia, po wykonanie metody z linku. Składnia jest w [jezyk.md](jezyk.md), dobre praktyki w [jak-pisac.md](jak-pisac.md), a wtyczki w [wtyczki.md](wtyczki.md).

## 1. Od pliku do działającego obiektu

```
YAML ─► parsowanie ─► walidacja ─► model ─► wersja planu ─► aktywacja
         (linie)     (błędy z linią)        (niezmienna)    (timery, linki, przyciski)
```

1. **Parsowanie.** YAML z numerami linii. Każdy błąd dalej wskazuje linię i kolumnę.
2. **Walidacja** w trzech przejściach:
   - *struktura*: znane sekcje, znane opcje, poprawne typy;
   - *nazwy*: każda nazwa unikalna i nie zarezerwowana; każde odwołanie (`furtka`, `ratownicy`, `sprzatanie.numer`) istnieje; metoda istnieje dla danego rodzaju obiektu; sterownik i dostawca płatności są zainstalowane jako wtyczki i obsługują zadeklarowany rodzaj;
   - *znaczenie*: zmienne w `when`, `if` i szablonach istnieją w kontekście danego zdarzenia (np. `booking` nie istnieje w `every day 06:30`); `set` tylko na dozwolonych wartościach i we właściwym zdarzeniu; reguły decyzyjne bez kroków z efektami ubocznymi; klient nie dostaje metody administratora; brak cykli między regułami; linki i przyciski wskazują istniejące metody.
3. **Model.** Plan kompiluje się do modelu (JSON): przestrzenie, urządzenia, reguły jako drzewa kroków, wyrażenia jako sparsowane drzewa (nie tekst). Silnik nigdy nie interpretuje tekstu w czasie działania.
4. **Wersja.** Model trafia do niezmiennej wersji planu (już tak działa: `plan_version`). Wersja zapisuje, kto ją opublikował i które sekcje zmieniła.
5. **Aktywacja.** Po publikacji system:
   - przelicza timery (`2h before booking`, `every …`, początki i końce wpisów w grafikach);
   - tworzy w CMS-ie formularze dla nowych `extra_schedules` i `extra_fields` oraz przyciski dla `actions` administratora;
   - nadaje adresy webhookom przychodzącym.

Rozpoczęte kroki (np. `wait` w trakcie) kończą się na wersji, w której wystartowały. Nowe zdarzenia idą już do nowej wersji.

## 2. Reguły decyzyjne i reakcje

Są dwa rodzaje reguł i działają zupełnie inaczej.

### Decyzje: `booking.requested`, `booking.pricing`

- Wykonują się **synchronicznie**, w transakcji tworzenia rezerwacji albo liczenia ceny.
- Dozwolone kroki: `if`, `choose`, `set`, `booking.reject`. Bez urządzeń, webhooków, wiadomości i `wait`. Walidator odrzuca plan, który to łamie.
- Reguły wykonują się w kolejności z pliku. Każda reguła `pricing` widzi `price` po poprzedniej.
- `booking.reject` kończy decyzję. Klient widzi `reason`.
- Limit czasu: 50 ms na wszystkie reguły decyzyjne. Po przekroczeniu decyzja jest domyślna (rezerwacja bez zmian), a dyspozytor dostaje alert.

### Reakcje: wszystkie inne `when`

- Zdarzenie zapisuje się w transakcji, która je wywołała (np. potwierdzenie płatności). Reguły wykonują się **po zatwierdzeniu** w kolejce zadań. Rezerwacja nigdy nie czeka na furtkę ani webhook.
- Kroki wykonują się po kolei. Wynik każdego kroku jest zapisany, więc po restarcie serwera reguła rusza od przerwanego kroku, a nie od początku.
- Dostarczenie jest „co najmniej raz”. Dlatego każda metoda jest idempotentna: system przekazuje sterownikom i webhookom klucz `<zdarzenie>:<reguła>:<krok>`, a sam pomija kroki już wykonane.
- `wait` zapisuje stan i planuje wznowienie jako zadanie.
- Błąd kroku (urządzenie offline, webhook 500):
  - ponowienia z narastającym odstępem (domyślnie 2);
  - potem `on_error` albo domyślnie alert do dyspozytora;
  - reguła się zatrzymuje, a pozostałe kroki nie wykonują się.

### Kaskady

Metody wywołują zdarzenia, np. `booking.cancel` wywołuje `booking.cancelled`, a na to mogą reagować inne reguły. Walidator sprawdza graf „reguła → metoda → zdarzenie → reguła” i odrzuca cykle. W czasie działania obowiązuje dodatkowo limit głębokości kaskady (jest już w kodzie: `MAX_EVENT_DEPTH = 8`).

## 3. Czas

| Zapis | Jak działa |
| --- | --- |
| `2h before booking` | zadanie dla każdej rezerwacji, planowane przy potwierdzeniu; przesuwane przy `move` i `extend`; usuwane przy `cancel` |
| `every day 06:30` | zadanie cykliczne obiektu, w strefie `Europe/Warsaw` |
| `liga.started` / `liga.ended` | zadania na początek i koniec każdego wpisu w grafiku; przeliczane, gdy dyrektor zmieni grafik w CMS-ie |
| `wait: 5m` | wznowienie reguły jako zadanie |

Wszystkie czasy w bazie są w UTC. Przedziały są `[start, end)`.

## 4. Linki i przyciski dla klienta

To jest serce DSL: `@button("Otwórz furtkę", furtka.open)` w wiadomości zamienia się w działający przycisk.

### Generowanie

Przy wysyłce wiadomości silnik dla każdego `@link`, `@button` i `@qr(metoda)`:

1. Ustala cel: obiekt (`furtka`), metodę (`open`), argumenty (np. `by = 30m`) i rezerwację z kontekstu wiadomości.
2. Liczy ważność linku:
   - metoda urządzenia: od `ticket.valid_from` do `ticket.valid_to`;
   - `booking.cancel`: do startu rezerwacji;
   - `booking.extend`: do końca rezerwacji;
   - akcja `who: customer`: najkrótsza ważność z jej kroków.
3. Zapisuje wiersz `action_link` z hashem tokenu, celem, argumentami, rezerwacją i ważnością. Tak samo jak dziś działa token zarządzania rezerwacją (`manage_token_hash`).
4. Wstawia adres `https://…/a/<token>`. Token jest losowy (32 bajty), a w bazie leży tylko jego hash.

### Kliknięcie

- `GET /a/<token>` **niczego nie wykonuje**. Pokazuje stronę z jednym dużym przyciskiem („Otwórz furtkę”, nazwa obiektu, godzina rezerwacji). Programy pocztowe i antywirusy same otwierają linki z maili, a od samego podglądu furtka nie może się otworzyć.
- `POST /a/<token>` wykonuje metodę, ale najpierw sprawdza:
  1. token istnieje i nie wygasł;
  2. rezerwacja jest aktywna (odwołanie rezerwacji unieważnia jej linki);
  3. dla urządzenia: teraz jest w oknie biletu, a urządzenie należy do przestrzeni tej rezerwacji;
  4. dla `booking.*`: polityka zwrotów i przesunięć;
  5. limit częstotliwości (np. 6 otwarć na minutę na token).
- Wykonanie idzie tą samą drogą co w regule: metoda, potem zadanie sterownika, potem zdarzenie (`furtka.opened` z `by: link`), które trafia do dziennika i panelu dyspozytora.
- Strona pokazuje wynik: „Otwarte” albo „Nie udało się, użyj kodu 4821” (gdy urządzenie ma `accepts: pin`), i od razu wysyła alert do dyspozytora.

`@qr(furtka.open)` to ten sam link zapisany jako QR, np. do wydrukowania przy furtce dla posiadaczy aktywnej rezerwacji.

### Przyciski administratora

Akcje `who: admin` i `who: staff` to przyciski w panelu obiektu. Wywołanie przechodzi przez sesję panelu i sprawdzenie roli. Formularz `ask` jest walidowany typami, a wartości trafiają do `input.*`. Wynik i każdy krok trafiają do dziennika zdarzeń obiektu.

### Wiadomości e-mail

Każda wiadomość z planu idzie przez wspólny system poczty (`src/modules/notify`): transport Resend (`RESEND_API_KEY`), a bez klucza skrzynka deweloperska [/dev/poczta](http://localhost:3000/dev/poczta). W trybie demo z kluczem mail trafia w oba miejsca.

| Co w planie | Co robi system |
| --- | --- |
| `messages: ticket / reminder / cancelled` | zwykłe zadanie `notify.send` renderuje szablon z planu zamiast wbudowanego (`renderPlanOverride`) |
| `customer.notify { message: nazwa }` | własna wiadomość z `messages` → mail do klienta rezerwacji; `message: ticket` (bez nadpisania) → zwykłe zadanie biletu |
| `customer.notify { text: … }` | tekst z `{{ }}` → mail do klienta |
| `admin.notify { text }` | mail do administratorów szkoły, do której należy obiekt (`staff_user.role = school_admin`) |
| `dispatcher.notify { text }` | mail do operatorów MOSiR (`role = operator`) |
| `ticket.resend` | zadanie `notify.send` biletu z kluczem kroku |
| `dispatcher.alert { text }` | nie mail: alert w panelu dyspozytora |

Interpreter reguł wywołuje `runDslMailStep(ctx, krok, { model, facilityId, reservationId, scope, key })`; zwraca `false` dla kroków, które nie są pocztą. `key` to `<zdarzenie>:<reguła>:<krok>` i trafia do Resend jako `Idempotency-Key`, więc ponowiony krok nie wysyła maila drugi raz.

Każdy mail do klienta ma stopkę z linkiem zarządzania `/r/<token>` (po nim anonimizacja usuwa kopie ze skrzynki dev). Wstawki: `@code`, `@barcode`, `@qr`, `@link`, `@button`, `@divider`, `@dates`, `@map`, `@calendar` mają wersję tekstową i HTML. Dopóki nie ma tabeli `action_link`, `@link` i `@button` prowadzą do strony zarządzania rezerwacją. `@photo` i `@wallet` na razie nic nie wstawiają.

## 4a. Silnik reguł (`src/server/plan-rules.ts`)

Zdarzenia systemu (`reservation.confirmed`, `reservation.cancelled`, `occurrence.ended`, `lock.opened`, `credentials.rejected`, `intercom.called`) i timery planują trwałe zadanie `plan.rules`. Reguły nie działają w transakcji, która wyemitowała zdarzenie: wolny webhook ani błąd reguły nie cofną płatności. Błąd kroku oznacza błąd zadania, a kolejka je ponawia; kroki mają klucze idempotencji `<przebieg>:<reguła>:<krok>`.

- `booking.confirmed|started|ended|cancelled`, `<czas> before|after booking` (timery przy potwierdzeniu, sprawdzane przy odpaleniu), `every <dzień> HH:MM` (planowane przy publikacji planu, każde uruchomienie planuje następne), zdarzenia urządzeń `opened|failed|rang`.
- Kroki: poczta (`customer|admin|dispatcher.notify`, `ticket.resend`), `dispatcher.alert` (mail do operatorów), `<urządzenie>.open|pass` (zdalne otwarcie), `booking.cancel`, `bookings.where(…).cancel`, `<webhook>.send` (pola odpowiedzi dostępne dalej jako `webhook.pole`, przy błędzie `on_error` z `error` albo mail do dyspozytora), `<akcja>.run`, `if`, `choose`, `wait: <czas>` na najwyższym poziomie `do`.
- Jeszcze nie: decyzje `booking.requested|pricing` (nie są podpięte pod rezerwację), `set`, `space.block`, metody świateł i zamykania, `wait: { until }`, webhooki przychodzące, przyciski akcji admina w panelu. Takie kroki są pomijane z wpisem w logu.

## 5. Webhooki

**Przychodzące.**
- Adres: `POST /hooks/<obiekt>/<nazwa>`.
- Podpis: nagłówek `X-Signature`, czyli HMAC-SHA256 treści z sekretem z panelu.
- Idempotencja: nagłówek `X-Event-Id`; powtórzenia są ignorowane.
- Treść jest walidowana zadeklarowanymi polami. Odpowiedź to `202`, a reguły wykonują się w kolejce.

**Wychodzące** (`src/modules/webhooks`, sekrety w `src/modules/secrets`).
- Szablon `request` albo `curl` jest renderowany w chwili `send` (`renderWebhookRequest`), a `secrets.*` wstawiane dopiero wtedy. Wartości są odszyfrowywane tylko na czas wysyłki (`resolveSecrets`); w odpowiedziach panelu i komunikatach błędów są maskowane (`maskSecrets`), do dziennika trafia tylko nazwa sekretu.
- Sekrety leżą w tabeli `facility_secret`: AES-256-GCM, klucz z `SECRETS_KEY` (albo wyprowadzony z `TOKEN_PEPPER`), dane uwierzytelniające szyfru to id obiektu i nazwa. Zmiana klucza nie psuje wysyłki po cichu: sekret zaszyfrowany starym kluczem jest traktowany jak brakujący, a panel prosi o ponowne wpisanie.
- Przed połączeniem adres jest sprawdzany (`assertPublicDestination`): każdy adres IP, na który wskazuje host, musi być publiczny. Przekierowania nie są śledzone (`redirect: manual`), bo mogłyby prowadzić do sieci wewnętrznej.
- Z `curl` obsługiwane są `-X`, `-H`, `-d` / `--data` i adres. Inne opcje walidator odrzuca.
- Odpowiedź JSON jest czytana po nazwach pól z `response` (albo po `path:` dla zagnieżdżonych: `numer: { type: text, path: data.id }`).
- Wymuszony `timeout`, ponowienia z kluczem idempotencji w nagłówku `Idempotency-Key`.

## 6. Odporność na błędy

| Sytuacja | Co się dzieje |
| --- | --- |
| urządzenie offline przy `open` z linku | komunikat z kodem zapasowym i alert do dyspozytora |
| urządzenie offline przy wgrywaniu kodów | ponawianie w tle (jak dziś `reconcileDevice`) i alert, gdy do startu zostało mniej niż 30 minut |
| webhook nie odpowiada | ponowienia (sieć, 429, 5xx; ten sam `Idempotency-Key`), potem `on_error` albo alert; reguła się zatrzymuje |
| brakuje sekretu albo zmienił się klucz szyfrowania | żądanie nie jest wysyłane; błąd `missing_secret` z nazwą sekretu |
| reguła decyzyjna za wolna | decyzja domyślna i alert |
| plan z błędem | nie da się go opublikować; działa poprzednia wersja |
| zmiana grafiku w CMS-ie koliduje z rezerwacjami | wbudowane zachowanie: szkoła wygrywa, rezerwacje odwołane ze zwrotem |

## 7. Integracja z obecnym kodem

Większość fundamentów już istnieje. DSL jest nad nimi warstwą, a nie nowym systemem.

| Element DSL | Na czym stoi dziś | Co trzeba dopisać |
| --- | --- | --- |
| wersje planu, edytor, publikacja | `src/modules/plans`, `plan_version`, edytor w panelu | nowy schemat, walidator nazw i wyrażeń, kompilator reguł |
| zdarzenia `when` | `ctx.emit` + `registerEventHandler`, limit kaskady | jedna obsługa „wszystkie zdarzenia → reguły aktywnego planu” |
| timery, `wait`, `every` | trwałe zadania (`schedule`, `registerJobHandler`, `runDueJobs`) | planowanie timerów przy publikacji i zmianach rezerwacji |
| `furtka.open` | `remoteUnlock` w sterowniku, zadanie `remoteUnlockJob`, zdarzenie `lock.opened` | metody na rodzaj urządzenia zamiast jednego interfejsu |
| `accepts: pin` | granty dostępu, okna `grantWindow` (10/5 min), `derivePin`, `reconcileDevice` | wybór urządzeń z `spaces.*.devices` |
| linki `@link` / `@button` | token zarządzania rezerwacją (`/r/<token>`, hash w bazie, `auth: "manage-token"`) | tabela `action_link`, `GET`/`POST /a/<token>` |
| wiadomości | `src/modules/notify`: transport Resend / skrzynka dev, renderer `{{ }}`, `{% if %}` i wstawek `@` (`notify/dsl.ts`) | `action_link` dla `@link` / `@button`; `@photo`, `@wallet` |
| płatności | interfejs `PaymentProvider`, dostawca `mock`, zwroty | rejestr dostawców (wtyczki) zamiast stałej listy `id` |
| sterowniki | interfejs `DeviceDriver`, sterownik `sim`, symulator | rejestr sterowników (wtyczki) zamiast `id: "sim"` |
| grafiki | kalendarz obiektu w panelu (zakładka „Kalendarz”) | warstwy `extra_schedules` w tym samym edytorze |
| dziennik i alerty | `dispatch` (alerty, zadania serwisowe), dziennik zdarzeń | wpisy z nazwą reguły i krokiem |

Najwięcej nowej pracy wymagają: parser i sprawdzanie typów wyrażeń (z linią błędu), interpreter kroków z trwałym stanem oraz renderer szablonów. Reszta to podpięcie istniejących modułów.
