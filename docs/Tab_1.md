# Sport po dzwonku: architektura hybrydowego CMS-a i silnika obiektów

Dec 10, 2026 · @Fent

## Wizja

Budujemy silnik szkolnych obiektów sportowych. MOSiR prowadzi platformę, a szkoły ogłaszają na niej swoje obiekty. Każdy obiekt jest opisany planem w DSL, a administrator obiektu ze strony szkoły prowadzi go z przyjaznego panelu CMS i sam ustala jego zasady: godziny, ceny, płatności, blokady. Plan mówi, jak obiekt działa. Panel trzyma dane, które zmieniają się co tydzień: terminy, blokady, cennik, ogłoszenia.

Teza na pitch: **trzy obiekty z dokumentu MOSiR (basen, sala, Orlik) to trzy różne modele operacyjne, a obsługuje je jedna baza kodu bez ani jednego `if (typ === 'basen')`. Różnią się tylko planem.**

Rozbudowa odbywa się na dwóch poziomach:

- **nowy obiekt lub nowe zachowanie** to nowy plan albo jego zmiana, bez wdrożenia kodu,
- **nowy rodzaj sprzętu, bramki płatności lub funkcji** to nowy plugin, który sam dopisuje swoje słowa do DSL-a.

## Hybrydowy CMS: DSL opisuje działanie, panel trzyma dane

DSL to program obiektu, a panel to jego dane. Ten sam podział znacie z motywów Shopify czy WordPressa: motyw deklaruje, jakie ustawienia istnieją, a edytor generuje z tego formularz.

| Co | Gdzie żyje | Kto zmienia | Jak często | Przykład |
| --- | --- | --- | --- | --- |
| Topologia i urządzenia | Plan (DSL) | Administrator obiektu | Przy montażu sprzętu | Brama → zaplecze, kłódka TTLock na bramie |
| Model rezerwacji | Plan (DSL) | Administrator obiektu | Rzadko | Jednorazowa albo cykliczna rezerwacja całego obiektu na godziny |
| Przepływ płatności i zwrotów | Plan (DSL) | Administrator obiektu | Rzadko | Przedpłata z holdem, zwrot przy odwołaniu |
| Reguły i automatyzacje | Plan (DSL) | Administrator obiektu | Rzadko | Mail do administratora przy konflikcie, zgaś światło 5 min po końcu rezerwacji |
| Godziny rezerwacji | Panel | Administrator obiektu | Co sezon | Pn–pt 15:30–22:00 |
| Blokady szkoły | Panel | Administrator obiektu | Co tydzień | Dzień otwarty w sobotę 9:00–14:00 |
| Cennik | Panel | Administrator obiektu | Co sezon | 80 zł/h, 120 zł/h w godzinach szczytu |
| Treści | Panel | Administrator obiektu | Na bieżąco | Opis obiektu, regulamin, ogłoszenia, zdjęcia |

### Jak plan i panel się łączą

1. Plan deklaruje sekcję `settings`: jakie ustawienia istnieją, jakiego są typu i jakie mają limity.
2. Panel z tej deklaracji generuje formularze. Programista nie pisze ekranów dla każdego obiektu osobno.
3. Reszta planu odwołuje się do wartości przez `settings.<nazwa>`, na przykład `hold: settings.czas_na_platnosc`.
4. Zmiana w panelu to zmiana danych: działa od razu, bez wdrożenia. Zmiana planu przechodzi przez walidację, dry-run i publikację wersji.

```yaml
settings:
  godziny_dostepnosci:   { type: weekly_schedule, label: "Kiedy można rezerwować" }
  blokady_szkoly:      { type: date_blocks, label: "Zajęcia szkolne i wydarzenia" }
  cennik:              { type: price_table, label: "Cennik" }
  czas_na_platnosc:    { type: duration, label: "Czas na płatność", default: 15m, min: 5m, max: 30m }
  regulamin:           { type: rich_text, label: "Regulamin obiektu" }
  szablony_wiadomosci: { type: message_templates, label: "Treść maili" }
```

„Czas operatora” to w języku wyzwania czas poza szkołą, otwarty dla rezerwacji. Na platformie MOSiR godziny tego czasu i jego ceny ustala administrator obiektu ze strony szkoły.

Typy ustawień to katalog komponentów panelu: `weekly_schedule`, `date_blocks`, `price_table`, `duration`, `money`, `toggle`, `select`, `text`, `rich_text`, `image`, `message_templates`. Nowy typ to nowy komponent formularza plus walidator, rejestrowany jak każdy plugin.

Treści (opis, regulamin, ogłoszenia) wystawiamy przez API jako headless CMS do portalu mieszkańca. Cennik i godziny na stronie obiektu renderują się z tych samych ustawień, z których korzysta silnik. Nie ma drugiej kopii cennika, która mogłaby się rozjechać.

## Tenanci, role i kto co edytuje

Operator MOSiR (`operator`) dopuszcza szkoły i obiekty do platformy i zakłada konta administratorów. Dyrektor szkoły i administrator obiektu to jedna rola: `school_admin`. Szkoły ogłaszają na niej swoje obiekty. Plan i panel obiektu należą do szkoły, a prowadzi je **administrator obiektu**, czyli osoba wskazana przez szkołę, której konto zakłada superadmin MOSiR. Hierarchia tenantów: **MOSiR (platforma) → Szkoła → Obiekt**.

| Rola | Plan (DSL) | Ustawienia w panelu | Operacje |
| --- | --- | --- | --- |
| Superadmin / operator MOSiR | Podgląd wszystkich planów, bez edycji i publikacji | Podgląd wszystkich | Szkoły i konta administratorów obiektów, aktualności portalu, retencja danych. Od etapu dyspozytora: zdalne otwarcie, kody serwisowe, alerty |
| Dyrektor = administrator obiektu (`school_admin`) | Pisze i publikuje plany obiektów swojej szkoły | Wszystkie ustawienia swoich obiektów | Rezerwacje, zwroty i zdarzenia swoich obiektów, ogłoszenia, komunikaty |
| Rezerwujący (bez konta) | Brak | Brak | Rezerwacje, płatności, kod dostępu, zarządzanie z linku |

Rezerwujący nie ma konta. Przy każdej rezerwacji podaje tylko e-mail, żeby trzymać jak najmniej danych. Konto `user` (historia rezerwacji, dane klubu do faktur) może dojść później jako osobny moduł. Gmina nie ma roli w MVP. Raport pilotażu (S9) przygotowuje superadmin, kiedy dojdzie moduł raportów.

Plan pisze szkoła, więc granice bezpieczeństwa wyznaczają niezmienniki silnika, a nie ostrożność autora planu. Żaden plan nie zdejmie blokady czasu szkoły, nie wyda kodu bez daty końca i nie otworzy drzwi spoza ścieżek obiektu.

### Szablony

Administrator obiektu nie musi być programistą. System dostarcza szablony typów obiektów: `orlik-samoobslugowy`, `sala-z-obsluga`, `basen-esok`. Przy zakładaniu obiektu administrator wybiera szablon. Plan dziedziczy po nim przez `extends` i nadpisuje tylko to, co inne: urządzenia, ścieżki, pojedyncze reguły. Nowy obiekt to wybór szablonu, kilkanaście linii planu i wypełnienie formularzy w panelu.

## Architektura

Dokładna specyfikacja całej aplikacji jest w osobnej zakładce: Specyfikacja architektury. Opisuje komponenty, strukturę repozytorium, moduły, pola planu, model danych, API, strony portalu i panelu, przepływy, zdarzenia, bezpieczeństwo i testy.

## DSL: plan obiektu

Plan to deklaratywny YAML z małym, bezpiecznym językiem wyrażeń. Opisuje cały obiekt i jego funkcjonowanie w poniższych sekcjach. Każdą sekcję poza nagłówkiem wnosi moduł, który ją zarejestrował.

| Sekcja | Opisuje |
| --- | --- |
| `dsl`, `facility`, `extends` | Wersja języka, tożsamość obiektu i szablon bazowy |
| `settings` | Co da się ustawić w panelu (typy, limity, wartości domyślne) |
| `devices` | Fizyczne urządzenia: sterownik i jego konfiguracja |
| `access_points`, `paths` | Logiczne punkty dostępu i ścieżki przez obiekt |
| `calendar` | Warstwa szkoły i warstwa operatora |
| `booking` | Dozwolone typy rezerwacji (w MVP jednorazowa i cykliczna), długość slotu, ile sąsiednich slotów naraz |
| `pricing` | Który cennik wycenia sloty i w jakiej walucie |
| `payment` | Przepływ płatności, hold, faktury, zwroty (osobna sekcja niżej) |
| `access` | Jakie poświadczenie, na jaką ścieżkę, w jakim oknie ważności |
| `rules` | Zdarzenie → warunek → sekwencja akcji, w tym maile (`notify`) |

Przykłady poniżej pokazują docelowy kształt planu, razem z urządzeniami i automatyzacjami spoza MVP. Okrojony plan, który działa w MVP, jest w zakładce Specyfikacja architektury.

### Przykład: Orlik samoobsługowy

```yaml
dsl: 1
facility: orlik-husarska
extends: templates/orlik-samoobslugowy      # settings, payment i część rules przychodzą z szablonu
school: sp-24

devices:
  gate_lock:  { driver: ttlock, lockId: A1F3 }
  wc_lock:    { driver: ttlock, lockId: A1F4 }
  floodlight: { driver: relay-http, url: "http://10.0.4.7", channel: 1 }

access_points:
  gate:    { device: gate_lock }
  toilets: { device: wc_lock }
paths:
  default: [gate, toilets]                  # drzwi szkoły nie są punktem dostępu, więc nie da się ich otworzyć

calendar:
  school:   [settings.blokady_szkoly, { days: mon-fri, from: "08:00", to: "15:00" }]
  operator: settings.godziny_dostepnosci

booking:
  types: [single]                           # Orlik sprzedaje tylko rezerwacje jednorazowe
  slot: 60m
  max_slots: 3                              # do 3 sąsiednich slotów naraz

access:
  path: default
  credential: [pin, qr]
  valid: "start - 10m .. end + 5m"

rules:
  - on: reservation.conflicted              # szkoła zabrała termin: mail do administratora obiektu
    do:
      - notify: { to: school_admin, kind: conflicted }
  - on: reservation.starting                # własna treść przypomnienia z kodem, 2 h przed startem
    do:
      - notify: { to: customer, kind: reminder }
  - on: reservation.started
    do:
      - switch.on: floodlight
  - on: reservation.ended
    unless: "next_reservation.starts_within(10m)"
    do:
      - wait: 5m
      - switch.off: floodlight
  - on: credentials.rejected
    when: "count(event, 10m, at: event.access_point) >= 5"
    do:
      - alert: { to: dispatcher, level: high, text: "Zgadywanie kodu: {{ event.access_point }}" }
  - on: battery.low
    when: "event.level < 20"
    do:
      - task: { to: service, text: "Wymień baterię: {{ device.name }}" }
```

### Sala gimnastyczna: inny model, tylko inny plan

```yaml
extends: templates/sala-z-obsluga
paths:
  default: [main_entrance, locker_room, hall]
booking:
  types: [single, recurring]                # klub może wziąć salę na cały semestr (S4)
  slot: 90m
  recurring: { horizon: 180d }              # seria najdalej 180 dni do przodu
rules:
  - on: school_block.started
    do: [{ passage.on: [locker_room, hall] }]
  - on: school_block.ended
    do: [{ passage.off: [locker_room, hall] }]
```

### Basen: wejścia indywidualne, kołowrót, szafki, ratownik

```yaml
extends: templates/basen-esok
booking:
  types: [seats]                            # inny typ rezerwacji, poza MVP
  capacity: 6                               # miejsc na tor
  requires: "staff_on_shift('lifeguard')"
access:
  path: [turnstile]
  credential: [qr]
  then: { locker.assign: lockers }
```

### Wyrażenia i akcje

- Wyrażenia (`when`, `unless`, `requires`, okna `valid`) są bez efektów ubocznych. Nie ma pętli ani `eval`. Funkcje takie jak `count`, `next_reservation.starts_within` czy `staff_on_shift` rejestrują moduły.
- Akcja to mapa z jednym kluczem: `switch.on: floodlight`, `wait: 5m`, `alert: {…}`. Akcje urządzeń mają postać `<typ>.<komenda>`, a akcje modułów to ich nazwy (`notify`, `alert`, `task`, `reservation.cancel`).
- `notify` wysyła mail z szablonu ustawionego w panelu: `to` to `customer` albo `school_admin`, a `kind` to rodzaj szablonu. Domyślne maile (bilet z kodem, wygaśnięcie, odwołanie) moduł Powiadomienia wysyła sam. `notify` w planie dokłada maile, których obiekt potrzebuje ponad to.
- Wyzwalacze czasowe zapisujemy względem zdarzeń domeny: `at: reservation.end + 5m`. Silnik zamienia je na trwałe timery.

## Płatności w DSL

Płatność jest częścią funkcjonowania obiektu, więc opisuje ją plan. Zasady płatności i zwrotów ustala szkoła przez administratora obiektu. Panel dostarcza kwoty (`settings.cennik`) i czas na płatność. Bramka płatności to plugin, tak samo jak sterownik zamka. W MVP płatności są w rdzeniu, ale bramka jest testowa (`mock`): strona z przyciskami „Zapłać” i „Odrzuć” wysyła taki sam webhook, jaki wyśle Przelewy24 czy PayU. Prawdziwa bramka to później tylko nowy plugin z tym samym kontraktem.

```yaml
payment:
  provider: mock                            # docelowo przelewy24 albo payu
  flow: prepaid                             # najpierw płatność, potem aktywny kod
  refund:
    - { reason: school_block, percent: 100 }   # szkoła zabrała termin (S3)
    - { before: "start - 24h", percent: 100 }
    - { before: "start - 2h", percent: 50 }
```

Kwotę daje Cennik, a czas na płatność to `booking.hold` (ustawienie `czas_na_platnosc` z panelu), więc sekcja `payment` opisuje tylko bramkę, przepływ i zwroty. W MVP jest jeden przepływ: `prepaid`. Faktura, płatność na miejscu czy rezerwacja darmowa to kolejne warianty tego samego kroku, rejestrowane przez moduł płatności.

### Cykl życia

Rezerwacja `held` tworzy płatność `pending` i nieaktywny grant dostępu. Webhook bramki zamienia płatność na `paid`, rezerwacja przechodzi na `confirmed`, a grant się aktywuje. Brak płatności przed końcem holda daje `hold.expired`, czyli rezerwację `expired`, płatność `expired` i usunięty nieaktywny kod (S2). Webhook, który przyjdzie po wygaśnięciu, nie przywraca terminu, tylko od razu uruchamia zwrot. Zwrot przechodzi przez politykę `refund` i kończy się stanem `refunded`. Statusy płatności odpowiadają tym z wyzwania: oczekuje, opłacona, wygasła, zwrócona.

### Kontrakt bramki

```ts
export default definePaymentProvider({
  id: 'przelewy24',
  config: z.object({ merchantId: z.string(), crc: z.string() }),
  createPayment: async (cfg, p) => ({ externalId, redirectUrl }),
  verifyWebhook: async (cfg, req) => ({ externalId, status }),   // 'paid' | 'failed'
  refund: async (cfg, externalId, amount) => { /* ... */ },
});
```

System nie przechowuje danych kart, obsługuje je operator płatności (wymóg RODO z dokumentu MOSiR). Cena jest liczona w chwili rezerwacji z bieżącej wersji cennika i zapisywana przy rezerwacji. Późniejsza zmiana cennika w panelu nie przelicza opłaconych terminów.

## Fasada urządzeń

Fasada pozwala podpiąć dowolne urządzenie danego typu tak, żeby aplikacja mogła nim sterować: otworzyć zdalnie, wgrać kod, włączyć światło. Aplikacja nie zna producentów. Zna tylko typy możliwości (capabilities), a każdy typ to kontrakt z komendami, stanem i zdarzeniami.

| Typ | Komendy | Zdarzenia |
| --- | --- | --- |
| `lock` | `open`, `lock` | `opened`, `forced` |
| `credentials` | `add(kind, secret, okna)`, `remove` | `accepted`, `rejected` |
| `reader` (klawiatura, skaner QR) | — | `presented(secret)` |
| `passage` | `on`, `off` | — |
| `switch` (światło, piłkochwyt) | `on`, `off` | `changed` |
| `turnstile` | `allow` | `passed` |
| `locker` | `assign`, `release` | — |
| `intercom` | — | `call` |
| `battery`, `connectivity` | odczyt | `low`, `offline` |

### Sterownik to plugin z manifestem

```ts
export default defineDriver({
  id: 'ttlock',
  config: z.object({ lockId: z.string(), gatewayId: z.string() }),
  implements: {
    lock:        { open: (cfg) => api.unlock(cfg.lockId) },
    credentials: {
      traits: { kinds: ['pin', 'rfid'], schedules: true, offline: true, maxSlots: 150 },
      add:    (cfg, c) => api.addCode(cfg.lockId, c.secret, c.windows),
      remove: (cfg, id) => api.removeCode(cfg.lockId, id),
    },
    battery:     { poll: '1h', read: (cfg) => api.battery(cfg.lockId) },
  },
});
```

Symulator jest zwykłym sterownikiem z tym samym kontraktem. W MVP jest `sim-smartlock` (natywne PIN-y z oknami ważności) ze stroną symulatora: klawiatura przy każdym punkcie dostępu, stan zamka i log. Drugi sterownik, `sim-relay` (tylko `open` plus klawiatura), dochodzi w etapie dyspozytora. Dopiero dwa sterowniki pokazują, że fasada działa.

### Resolver poświadczeń

Aplikacja nigdy nie mówi „wygeneruj PIN na kłódce A1F3”. Mówi: „przyznaj klientowi X dostęp do ścieżki Y w oknie Z”. Fasada dla każdego punktu na ścieżce wybiera pierwszą strategię, którą obsługuje podpięte urządzenie:

1. **native**: urządzenie ma `credentials` z harmonogramem. Kod jest wgrywany na zamek i działa offline.
2. **gateway**: urządzenie ma tylko `lock.open` i `reader`. Serwer weryfikuje kod po zdarzeniu `presented` i woła `open()`.
3. **token**: czytnik sam weryfikuje podpisany QR (HMAC-SHA256 z grantem, zamkami i oknem ważności).
4. **manual**: zdalne otwarcie przez dyspozytora albo kod serwisowy.

Unieważnienie działa tak samo, tylko w drugą stronę. Walidator planu sprawdza to przed publikacją. Jeśli `access.credential: [pin]`, a jakiś punkt na ścieżce nie obsłuży PIN-u żadną strategią, plan się nie opublikuje. W MVP działa strategia `native` na `sim-smartlock` i poświadczenie PIN.

### Jak powstaje i znika kod

- **Jeden grant, jeden kod.** Grant to „ten klient, ta ścieżka, te okna”. Rezerwacja jednorazowa ma jedno okno, a cykliczna po jednym oknie na każdy termin serii. Trener klubu ma więc jeden PIN, który działa tylko w godzinach treningów (S4).
- **PIN powstaje przy holdzie, ale jeszcze nie działa.** Do zamków trafia dopiero po płatności. Nieopłacony hold usuwa nieaktywny kod (S2).
- **PIN nie leży w bazie jawnie.** Jest wyliczany z sekretu serwera i identyfikatora grantu. Strona rezerwacji może go pokazać ponownie, a wyciek bazy nie zdradza kodów. Gdyby nowy PIN pokrył się z innym aktywnym kodem na tych samych zamkach, silnik bierze kolejną wersję.
- **Unieważnienie to usunięcie okien z zamków.** Anulowanie, wygaśnięcie albo blokada szkoły zdejmuje całe okno albo okna pojedynczych terminów. Zamek offline dostanie usunięcie po powrocie (stan pożądany). Do tego czasu kod i tak działa tylko w swoim oknie.
- **Każdy kod ma koniec ważności.** To niezmiennik silnika, którego plan nie wyłączy.

### Komendy i stan

- Komendy są asynchroniczne. Każda ma `commandId`, potwierdzenie, timeout i retry, a powtórzenie jest idempotentne.
- Stan ma dwie wersje: pożądaną (desired) i zgłoszoną przez urządzenie (reported), jak device shadow w AWS IoT. Reconciler doprowadza urządzenie do stanu pożądanego. Kłódka, która wraca online, synchronizuje się sama.
- Sterownik tłumaczy zdarzenia producenta na standardowe zdarzenia typu. Reguły w DSL nigdy nie widzą słowa „TTLock”.
- Bezpieczeństwo transmisji należy do sterownika. W projekcie: komendy szyfrowane AES-128 i podpisane SHA-256, zgodnie z PRD MOSiR.

## Silnik

Silnik jest mały i nie zna żadnej domeny. Słownik DSL-a to suma tego, co zarejestrowały pluginy, więc nowy moduł albo sterownik rozszerza język bez zmian w silniku.

- **Rejestr.** Każdy plugin rejestruje zdarzenia (nazwa i schemat payloadu), akcje (parametry i handler), typy urządzeń, typy ustawień panelu i funkcje wyrażeń.
- **Kompilacja.** Plan, szablon i wartości ustawień z panelu dają model wykonywalny: warstwy kalendarza, politykę rezerwacji i płatności, subskrypcje reguł i timery. Błędy wracają z numerem linii.
- **Walidacja semantyczna.** Ścieżki zawierają tylko istniejące punkty, każde poświadczenie ma strategię realizacji, a każde `settings.x` istnieje i ma właściwy typ.
- **Runtime.** Reguła to subskrypcja na szynie zdarzeń. `when` i `unless` są wyrażeniami, `do` to sekwencja akcji. `wait` i wyzwalacze czasowe trafiają do tabeli trwałych timerów, więc restart ich nie gubi. Limit głębokości blokuje pętle reguł.
- **Dziennik zdarzeń.** Każde zdarzenie ląduje w jednej tabeli. Z niej biorą dane audyt odpowiedzialności za mienie, live feed dyspozytora, raport dla gminy (S9) i dry-run.
- **Sztuczny zegar.** `POST /dev/clock` przestawia czas silnika, żeby scenariusze czasowe dało się pokazać w minutę.

### Niezmienniki, których plan nie złamie

Silnik egzekwuje je w kodzie i w bazie, niezależnie od planu. To odpowiedź na pytanie jury „a co, jeśli szkoła źle skonfiguruje”.

- Zero rezerwacji komercyjnych w warstwie szkoły. Pilnuje tego constraint w Postgresie: `EXCLUDE USING gist (facility_id WITH =, period WITH &&)`.
- Blokada szkoły zawsze wygrywa. Kolidujące terminy dostają status `conflicted`, ich okna znikają z kodu, a rezerwujący dostaje propozycję nowego terminu albo zwrot (S3).
- Każde poświadczenie ma datę końca ważności.
- Ścieżka obejmuje tylko punkty danego obiektu.
- Dziennika zdarzeń nie da się wyłączyć, a jego retencję ustala MOSiR.

### Publikacja planu

1. Szkic: administrator edytuje YAML w Monaco z podpowiedziami ze schematu.
2. Walidacja: składnia, typy i semantyka względem rejestru.
3. Dry-run: silnik odtwarza zdarzenia z ostatniego tygodnia i pokazuje, które reguły by się odpaliły.
4. Publikacja: powstaje nowa niezmienna wersja i silnik przeładowuje ją na żywo. Rezerwacja pamięta wersję planu i cennika, w której powstała.

Zmiany ustawień w panelu nie przechodzą przez dry-run. Walidują się względem typów i limitów z planu i działają od razu.

## Wiązanie danych z panelu

Moduły nigdy nie mają w sobie cen, godzin ani limitów. Każdy moduł mówi tylko, jakich danych potrzebuje do pracy. Silnik sam podaje mu wartości, które administrator obiektu wpisał w panelu.

Administrator obiektu zmienia cennik w formularzu i od następnej rezerwacji moduł płatności liczy według nowego. Nie potrzeba do tego programisty ani wdrożenia.

### Typ ustawienia: jedna definicja, trzy zastosowania

Każdy rodzaj danych w panelu ma jedną definicję typu: cennik, tygodniowy grafik, lista blokad, czas trwania. Ta definicja ustala trzy rzeczy naraz:

- **kiedy dane są poprawne**, na przykład przedziały godzin w cenniku nie mogą na siebie nachodzić, a cena nie może być ujemna,
- **jak wygląda formularz w panelu**: cennik to tabela wierszy „kiedy, ile”, a grafik to siatka dni i godzin,
- **o co moduł może te dane zapytać**: cennik odpowiada na pytanie „ile kosztuje ta rezerwacja”, a grafik na pytanie „czy ten termin mieści się w godzinach operatora”.

Dzięki temu panel i moduły nie mogą się rozjechać. Formularz zapisuje dokładnie to, co moduł potrafi przeczytać.

### Moduł mówi, czego potrzebuje

Moduł płatności deklaruje: „do pracy potrzebuję cennika i czasu na płatność”. Jeśli nikt nie ustawi czasu na płatność, wynosi on 15 minut. Moduł nie wie, jak cennik nazywa się w danym obiekcie ani kto go wypełnił. Kiedy przychodzi rezerwacja, dzieje się to:

1. Moduł rezerwacji zgłasza, że ktoś zatrzymał Orlik przy Husarskiej na wtorek 19:00–20:00.
2. Silnik rozpoznaje obiekt i podaje modułowi płatności cennik oraz czas na płatność tego obiektu.
3. Moduł pyta cennik o cenę za wtorek 19:00–20:00. Cennik odpowiada: 120 zł.
4. Moduł zakłada płatność na 120 zł w bramce wskazanej w planie i nastawia odliczanie na czas z panelu.
5. Mieszkaniec widzi tę samą kwotę, którą chwilę wcześniej pokazał mu portal, bo portal pytał ten sam cennik.

### Jak silnik łączy potrzebę modułu z danymi z panelu

1. **Po typie, automatycznie.** Moduł potrzebuje cennika, a obiekt ma w panelu dokładnie jeden cennik, więc silnik łączy je bez konfiguracji. Tak będzie w większości obiektów.
2. **Wskazanie w planie, gdy jest wybór.** Obiekt z cennikiem letnim i zwykłym mówi w planie, którego użyć i kiedy, na przykład letniego w lipcu i sierpniu.
3. **Wartość z szablonu.** Jeśli obiekt czegoś nie ustawił, a szablon ma wartość domyślną, silnik bierze domyślną.
4. **Brak wymaganych danych wstrzymuje sprzedaż, nie system.** Obiekt bez cennika jest oznaczony jako niegotowy. Administrator obiektu widzi w panelu, czego brakuje, a portal jeszcze nie pokazuje terminów tego obiektu. Pozostałe obiekty działają normalnie.

### Tak wygląda cennik w panelu

Administrator obiektu wypełnia tabelę. Nie pisze kodu ani YAML-a.

| Dni | Od | Do | Cena za godzinę |
| --- | --- | --- | --- |
| pn–pt | 15:30 | 17:00 | 80 zł |
| pn–pt | 17:00 | 22:00 | 120 zł |
| sb–nd | 08:00 | 21:00 | 100 zł |

Rezerwacja na wtorek 19:00–20:00 trafia do drugiego wiersza, więc płatność wynosi 120 zł. Nikt modułowi tej kwoty nie podał. Ta sama tabela wyświetla cennik na stronie obiektu i wycenę przed płatnością.

### Co się dzieje po zmianie w panelu

- Zapis formularza najpierw przechodzi walidację typu i limitów z planu, na przykład czas na płatność musi mieścić się między 5 a 30 minutami. Błędny zapis nie wchodzi.
- Poprawny zapis tworzy nową wersję wartości, z autorem i godziną. Stara wersja zostaje w historii i da się do niej wrócić.
- Silnik od razu podmienia wartość w działającym obiekcie. Plan nie jest kompilowany ponownie, a inne obiekty niczego nie zauważają.
- Nowe wyceny i strona obiektu pokazują nową cenę natychmiast. Opłacone rezerwacje zachowują kwotę i wersję cennika z chwili zakupu, a zwrot liczy się od kwoty faktycznie zapłaconej.
- Zmiana blokad szkoły działa tak samo, ale dodatkowo uruchamia sprawdzenie kolizji z istniejącymi rezerwacjami (S3).

### Kto co czyta z panelu

| Moduł | Czego potrzebuje | Formularz w panelu | Do czego tego używa |
| --- | --- | --- | --- |
| Kalendarz | Godzin otwartych dla rezerwacji (czas operatora) | Kiedy można rezerwować | Wyznacza sloty do sprzedaży |
| Kalendarz | Blokad szkoły | Zajęcia szkolne i wydarzenia | Wycina czas szkoły i wykrywa kolizje |
| Płatności | Cennika | Cennik | Wycenia każdą rezerwację |
| Płatności | Czasu na płatność | Czas na płatność | Odlicza hold i zwalnia nieopłacony slot |
| Treści | Regulaminu i ogłoszeń | Regulamin, Ogłoszenia | Strona obiektu w portalu, akceptacja regulaminu przy rezerwacji |
| Powiadomienia | Szablonów wiadomości | Treść maili | Mail z biletem i kodem, przypomnienia przed rezerwacją |

## Co moduł wie, kiedy działa

Silnik budzi moduł, gdy przychodzi zdarzenie albo mija nastawiony czas. Za każdym razem daje mu komplet wiedzy o jednym obiekcie, w aktualnej wersji planu. Moduł niczego nie szuka i niczego nie konfiguruje.

| Moduł wie albo może | W praktyce |
| --- | --- |
| Który to obiekt | Szkoła, typ obiektu i aktualna wersja planu |
| Dane z panelu tego obiektu | Gotowe do pytań: „ile kosztuje”, „czy to w godzinach operatora”, „jak długo czekać na płatność” |
| Zasady z planu dla swojego obszaru | Na przykład płatności wiedzą, ile czekać na wpłatę i jaka jest polityka zwrotów |
| Stan kalendarza | Wolne sloty, kolizje, czas szkoły i czas operatora |
| Punkty dostępu obiektu | Może poprosić „otwórz bramę” albo „daj dostęp do ścieżki”, nie wiedząc, jaki zamek tam wisi |
| Bramkę płatności obiektu | Tę, którą wskazuje plan |
| Ogłosić zdarzenie | Silnik sam dopisze, którego obiektu dotyczy, i zapisze je w dzienniku |
| Nastawić budzik | Na przykład „za 15 minut sprawdź płatność”. Budzik przetrwa restart serwera |
| Aktualny czas | W demo przestawiany sztucznym zegarem |

Z tej budowy wynikają dwie ważne właściwości:

- **Izolacja szkół.** Moduł obsługujący Orlik przy Husarskiej widzi tylko punkty dostępu z planu tego Orlika. Nie ma jak otworzyć zamka innej szkoły, nawet przez błąd.
- **Jeden silnik, wiele obiektów.** Silnik trzyma każdy obiekt osobno i po każdym zdarzeniu wie, którego dotyczy. Nowy obiekt to nowy plan i wypełniony panel, a nie nowy serwer.

## Cykl życia rezerwacji w silniku

&#91;embedded content: cykl życia rezerwacji · 6 kroków, 2 odgałęzienia\]

Od chwili kliknięcia „rezerwuj” silnik prowadzi rezerwację sam. Człowiek jest potrzebny tylko wtedy, gdy coś się psuje.

### Krok po kroku

Kroki 1–9 działają w MVP poza check-inem (krok 7) i światłem. Elementy oznaczone „(rozszerzenie)” dochodzą z modułami spoza MVP.

1. **Wybór terminu.** Portal pyta o wolne sloty obiektu na dany dzień. Kalendarz bierze godziny operatora z panelu i wycina z nich czas szkoły (stały grafik i blokady wpisane przez administratora obiektu), przerwy serwisowe oraz zajęte terminy. Resztę dzieli na sloty o długości z planu.
2. **Wycena.** Cennik z panelu liczy cenę dla dnia i godziny. Kwota jest widoczna przed potwierdzeniem.
3. **Hold.** Termin zostaje zatrzymany. Drugi hold na ten sam czas baza odrzuci, więc dwie osoby nie kupią tej samej godziny. Moduł dostępu tworzy kod, ale go nie aktywuje. Silnik nastawia budzik na czas na płatność z panelu.
4. **Płatność.** Bramka (w MVP testowa) potwierdza wpłatę, a silnik zmienia rezerwację na opłaconą i kasuje budzik. Kod się aktywuje: fasada rozkłada dostęp na punkty ścieżki i dla każdego zamka wybiera sposób realizacji. Klient dostaje bilet z PIN-em na ekranie i w mailu z szablonu ustawionego w panelu.
5. **Brak płatności.** Budzik dzwoni, rezerwacja dostaje status „wygasła”, slot wraca do sprzedaży, a nieaktywny kod jest usuwany (S2). Jeśli ktoś czeka na liście, dostaje propozycję (rozszerzenie).
6. **Start.** Kod zaczyna działać 10 minut przed początkiem, zgodnie z oknem z planu. Reguły planu włączają światło (rozszerzenie).
7. **W trakcie** (rozszerzenie). Pierwsze użycie kodu to check-in: klient potwierdza stan obiektu. Zgłoszenie szkody ze zdjęciem trafia do historii obiektu razem z poprzednią rezerwacją. Błędne kody są liczone, a 5 w ciągu 10 minut wywołuje alert u dyspozytora (S6).
8. **Koniec.** Kod przestaje działać 5 minut po końcu. Reguła gasi światło, chyba że za chwilę zaczyna się następna rezerwacja (rozszerzenie). Rezerwacja trafia do statystyk obiektu.
9. **Konflikt.** Administrator obiektu dodaje blokadę szkoły na termin, który ktoś już kupił. Silnik znajduje kolidujące terminy i oznacza je jako kolizyjne, zdejmuje ich okna z kodu i wysyła propozycję najbliższych wolnych terminów. Rezerwujący wybiera nowy termin albo zwrot, a przy braku decyzji przed startem zwrot idzie sam.

### Typy rezerwacji

W MVP są dwa typy: **rezerwacja jednorazowa** całego obiektu na wybrany slot albo kilka sąsiednich slotów oraz **rezerwacja cykliczna**, czyli seria takich terminów w wybrane dni tygodnia przez zakres dat, na przykład wtorki i czwartki 18:00–19:30 przez semestr (S4). Typ rezerwacji jest wymiennym elementem modułu Rezerwacje, a nie zaszytym założeniem. Plan obiektu wybiera dozwolone typy w sekcji `booking`.

Każda rezerwacja, także jednorazowa, składa się z terminów. Jednorazowa ma jeden termin, a cykliczna wiele. Dzięki temu konflikt, anulowanie i zmiana dotyczą pojedynczego terminu, a nie całej serii.

Każdy typ odpowiada na te same siedem pytań. Dzięki temu kalendarz, cennik, płatności, dostęp, front i panel działają z nowym typem bez zmian:

1. Co wybiera rezerwujący?
2. Co ta rezerwacja zajmuje w kalendarzu?
3. Jak się ją wycenia?
4. Co trzyma hold i jak długo?
5. Jakie okna dostępu wydaje po potwierdzeniu?
6. Co znaczą anulowanie i zmiana terminu?
7. Jakie pola dokłada do formularza rezerwacji, na przykład liczbę osób?

| Typ | W MVP | Co wybiera rezerwujący | Co zajmuje w kalendarzu | Wycena |
| --- | --- | --- | --- | --- |
| Jednorazowa | Tak | Slot albo kilka sąsiednich | Cały obiekt na ten czas | Suma slotów z cennika |
| Cykliczna | Tak | Dni tygodnia, godziny, zakres dat | Wiele terminów naraz | Suma terminów |
| Wejścia z limitem miejsc (basen) | Nie | Miejsce w slocie | Jedno miejsce z puli slotu | Cena za wejście |
| Karnet | Nie | Pakiet wejść | Nic do chwili wykorzystania wejścia | Cena pakietu |

Rezerwacja cykliczna w praktyce:

- **Wybór:** dni tygodnia, godziny i zakres dat, najdalej do `recurring.horizon` z planu.
- **Kolizje przed zakupem:** podgląd serii pokazuje każdy termin jako wolny albo zajęty (zajęcia szkolne, inna rezerwacja). Rezerwujący kupuje serię bez zajętych terminów albo zmienia wybór.
- **Wycena i hold:** suma cen terminów. Hold i płatność obejmują całą serię naraz.
- **Dostęp:** jeden PIN z oknem na każdy termin.
- **Anulowanie i zmiana:** pojedynczego terminu albo całej reszty serii, według polityki zwrotów z planu.
- **Blokada szkoły w trakcie semestru:** kolizyjny jest tylko ten jeden termin, reszta serii działa dalej.
- **Faktury dla klubów** są poza MVP. W MVP klub dostaje potwierdzenie płatności mailem.

Nowy typ to nowy moduł, który odpowiada na siedem pytań. Front i panel nie znają typów z nazwy: front dostaje od silnika pola formularza i kroki, a panel pokazuje ustawienia, które typ zadeklarował.

### Co silnik robi sam, bez człowieka

W MVP:

- Wygasza nieopłacone holdy, zwalnia ich sloty i usuwa nieaktywne kody.
- Wgrywa kody na zamki po płatności i zdejmuje je po anulowaniu, wygaśnięciu albo konflikcie.
- Przy zmianie planu szkoły znajduje kolizje, zdejmuje okna kodów i proponuje nowe terminy, a przy braku decyzji robi zwrot.
- Synchronizuje zamki, które wracają online po awarii łączności.
- Przypomina klientowi o rezerwacji przed startem.

Z modułami rozszerzeń:

- Włącza i gasi światło według reguł planu.
- Utrzymuje passage mode drzwi wewnętrznych w godzinach lekcji i wyłącza go po lekcjach.
- Alarmuje dyspozytora przy baterii poniżej 20%, braku łączności, naruszeniu kłódki i zgadywaniu kodu, a dla serwisu zakłada zadanie z miejscem i opisem.
- Składa miesięczny raport pilotażu dla gminy z dziennika zdarzeń (S9).

## Jak dodać nową funkcję

Nowa funkcja to nowy moduł i kilka linii planu. Silnik, pozostałe moduły, fasada i ekrany panelu zostają bez zmian. Przykład: lista oczekujących, znana z systemów takich jak Anolla i Playtomic.

### Co robi lista oczekujących

1. Mieszkaniec widzi zajęty termin na Orliku i zapisuje się na listę.
2. Rezerwacja na ten termin wygasa, bo ktoś nie zapłacił, albo zostaje anulowana.
3. Pierwsza osoba z listy dostaje powiadomienie z propozycją. Ma 30 minut na przyjęcie, a ten czas administrator obiektu ustawia w panelu.
4. Przyjęcie zakłada zwykłą rezerwację z holdem, płatnością i kodem, tak jak w S1.
5. Brak odpowiedzi w tym czasie przekazuje propozycję następnej osobie. Gdy lista się skończy, termin wraca do zwykłej sprzedaży.

### Co moduł wnosi do systemu

- **Nowe zdarzenia:** ktoś zapisał się na listę, wysłano propozycję, propozycję przyjęto, propozycja wygasła.
- **Nową akcję dla reguł:** „zaproponuj termin następnej osobie z listy”.
- **Nowe pytanie dla warunków:** „ile osób czeka na ten termin”.
- **Jedną potrzebę danych:** czas na przyjęcie propozycji, czyli czas trwania z domyślną wartością 30 minut.

Po rejestracji modułu edytor planu od razu podpowiada te słowa, a walidator je rozumie.

### Co dopisuje administrator w planie

```yaml
settings:
  czas_na_oferte: { type: duration, label: "Czas na przyjęcie zwolnionego terminu", default: 30m }

rules:
  - on: [reservation.expired, reservation.cancelled]
    when: "waitlist.size(event.slot) > 0"
    do:
      - waitlist.offer: { slot: event.slot }
```

### Co dzieje się samo

- Panel pokazuje administratorowi obiektu nowe pole „Czas na przyjęcie zwolnionego terminu”, bo czas trwania to typ z gotowym formularzem.
- Portal pokazuje przy zajętym slocie przycisk „Zapisz się na listę”, ale tylko w obiektach, których plan używa listy oczekujących.
- Dziennik zdarzeń zapisuje całą historię propozycji, więc dyspozytor widzi, kto dostał termin i dlaczego.

Ta sama droga obsłuży karnety, podział kosztu między graczy, kaucję za szkody czy raport dla gminy. Jeśli funkcja potrzebuje nowego rodzaju danych w panelu, dochodzi jeszcze jeden typ ustawienia ze swoim formularzem.

## Co silnik pamięta

Silnik pamięta trzy rodzaje rzeczy: jak obiekt ma działać, co dzieje się teraz i co się już wydarzyło. Konfiguracji nigdy nie nadpisuje, tylko dokłada kolejne wersje. Do historii tylko dopisuje.

| Obszar | Co pamięta | Po co |
| --- | --- | --- |
| Konfiguracja | Szablony, kolejne wersje planów, wartości z panelu z autorem i datą | Każdą rezerwację da się wyjaśnić wersją planu i cennika, z którą powstała. Każdą zmianę da się cofnąć |
| Czas | Blokady szkoły, rezerwacje i przerwy serwisowe każdego obiektu | Baza sama odrzuca nakładające się terminy, więc kolizja nie powstanie nawet przy błędzie w kodzie |
| Sprzedaż | Rezerwacje i ich terminy, e-maile rezerwujących, płatności, zwroty | Kwota i wersja cennika są zapisane przy zakupie. Bez kont: o rezerwującym tylko e-mail. E-mail jest usuwany po okresie przechowywania. Z płatności tylko identyfikator transakcji, bez danych kart |
| Dostęp | Kto ma dostęp, którą ścieżką, w jakich oknach. Dla każdego punktu: jak ten dostęp zrealizowano | Unieważnienie wie, co i z którego zamka wycofać. PIN nie jest zapisany jawnie, tylko wyliczany z sekretu serwera |
| Urządzenia | Stan pożądany i zgłoszony, baterię, ostatni kontakt, wysłane komendy i ich potwierdzenia | Zamek, który wraca online, dostaje to, co ominął. Dyspozytor widzi, która komenda nie doszła |
| Budziki | Zaplanowane zdarzenia: koniec holda, zgaszenie światła, przypomnienia | Restart serwera niczego nie gubi |
| Historia | Każde zdarzenie z obiektem, czasem i przyczyną | Audyt odpowiedzialności za mienie, dashboard na żywo, raport dla gminy, dry-run |

Każde zdarzenie pamięta, co je wywołało. Dzięki temu zdarzenia układają się w łańcuchy, na przykład „blokada szkoły → konflikt → zwrot → unieważnienie kodu → powiadomienie”. Dyspozytor widzi całą historię jednego incydentu w jednym miejscu. Jury dostaje gotową odpowiedź na pytanie, skąd wiadomo, kto odpowiada za szkodę.

## Front: wyszukiwarka, ogłoszenia, rezerwacja bez konta

Portal działa jak klasyczna wyszukiwarka. Wpisujesz „orlik” i od razu widzisz najbliższe Orliki z wolnym terminem. Wyniki to ogłoszenia obiektów, które szkoły publikują w CMS-ie. Rezerwujący nie zakłada konta: podaje tylko e-mail, na który przychodzi bilet i link do zarządzania rezerwacją.

&#91;embedded content: ścieżka rezerwującego · 7 ekranów rdzenia, 3 rozszerzenia z modułów\]

Ciągła ścieżka działa już w rdzeniu. Ramki przerywane pojawiają się same, gdy plan obiektu używa danego modułu.

### Wyszukiwarka

- Na starcie jest jedno pole „Czego szukasz?” oraz pola „Gdzie” i „Od kiedy”. Pod nimi szybkie skróty: „Dziś wieczorem”, „Jutro”, „Weekend”, „Orlik”, „Sala”.
- Pole rozumie typ obiektu („orlik”, „sala”), dyscyplinę („siatkówka”, „piłka nożna”), nazwę szkoły i ulicę.
- „Gdzie” domyślnie bierze lokalizację telefonu, jeśli użytkownik na to pozwoli. Bez zgody wybiera dzielnicę albo wpisuje adres. Lokalizacja służy tylko do posortowania wyników i nie jest zapisywana.
- „Od kiedy” to data, od której szukamy do przodu (najwcześniej dziś), opcjonalnie z porą dnia.
- Domyślne sortowanie to „najbliżej z wolnym terminem”. Obiekty bez wolnego terminu w wybranym okresie spadają na koniec listy. Pozostałe sortowania: „najtaniej” i „najwcześniej wolny”.

### Filtry

- Data od i przedział godzin.
- Cena maksymalna za godzinę.
- Odległość.
- Typ obiektu i dyscyplina.
- Udogodnienia: szatnia, oświetlenie, prysznice.

Filtry są zapisane w adresie strony, więc wynik można wysłać znajomym, z którymi się gra.

### Warstwa ogłoszeń

Ogłoszenie to publiczna oferta obiektu w wyszukiwarce. Tworzy je administrator obiektu w CMS-ie: tytuł, zdjęcia, opis, dyscypliny, udogodnienia, a także obiekt i ofertę z planu, której dotyczy. Ceny, wolne terminy i regulamin ogłoszenie bierze na żywo z silnika, więc nie może rozjechać się z rzeczywistością.

- Jeden obiekt może mieć kilka ogłoszeń, na przykład „Orlik: wieczory w tygodniu” i „Orlik: weekendowe poranki”.
- Ogłoszenie ma stan: szkic, opublikowane, wstrzymane. Na czas remontu szkoła wstrzymuje ogłoszenie i obiekt znika z wyników bez zmiany planu.
- Do ogłoszenia przypina się komunikaty, na przykład „12.12 boisko zamknięte, wymiana siatek”. Komunikat wisi do swojej daty końca i sam znika.
- Ogłoszenia nie da się opublikować, dopóki obiekt jest niegotowy, na przykład bez cennika.

**Karta w wynikach** pokazuje zdjęcie, tytuł, szkołę, odległość, cenę „od” i trzy najbliższe wolne godziny jako przyciski. Kliknięcie godziny prowadzi prosto do rezerwacji. Od wpisania „orlik” do podania e-maila są trzy dotknięcia.

**Strona ogłoszenia** zaczyna się od komunikatów, potem jest galeria, opis, mapa z dojazdem, udogodnienia i regulamin do rozwinięcia. Główna część to kalendarz dostępności przewijany dniami do przodu, z ceną przy każdym slocie. Sąsiednie sloty można zaznaczyć razem, na przykład na 2 godziny. Czas szkoły jest podpisany wprost jako „zajęcia szkolne”, żeby było jasne, czemu boisko jest niedostępne o 10:00. Jeśli plan obiektu pozwala na rezerwacje cykliczne, nad kalendarzem jest przełącznik „Jednorazowo / Co tydzień”. Tryb „Co tydzień” pyta o dni, godziny i zakres dat i pokazuje podgląd serii z zajętymi terminami.

### Rezerwacja bez konta

1. **Podsumowanie.** Obiekt, termin albo lista terminów serii, cena i jedno pole do wypełnienia: e-mail. Do tego akceptacja regulaminu i jedno zdanie o danych: e-mail służy tylko do wysłania biletu i jest usuwany po okresie przechowywania ustalonym przez MOSiR.
2. **Hold i płatność.** Przycisk „Rezerwuj i zapłać” zatrzymuje termin i przenosi do bramki płatności (w MVP testowej). Na ekranie rusza licznik czasu na płatność.
3. **Brak płatności.** Gdy licznik dobiegnie końca, termin wraca do puli, a nieaktywny kod jest usuwany (S2). Ekran i mail mówią to wprost i proponują wybrać termin ponownie.
4. **Bilet.** Po płatności bilet pojawia się na ekranie, a ten sam bilet przychodzi mailem. Zawiera termin, adres, mapę, PIN z oknem ważności, instrukcję wejścia złożoną ze ścieżki obiektu („brama, potem zaplecze”) i przycisk „Dodaj do kalendarza”. Przy serii bilet ma listę terminów i jeden PIN.

Bez kont potrzebna jest ochrona przed nadużyciami. Jeden e-mail może mieć tylko kilka aktywnych holdów naraz, a liczba prób z jednego adresu IP jest ograniczona. Sama płatność jest naturalną barierą.

### Zarządzanie z linku

Każdy mail zawiera link „Zarządzaj rezerwacją” z unikalnym kluczem, którego nie da się zgadnąć. Link otwiera stronę rezerwacji: status, bilet z PIN-em, anulowanie całości albo pojedynczego terminu ze skutkiem (kwotą zwrotu) pokazanym przed kliknięciem, wybór nowego terminu albo zwrotu, gdy szkoła zmieniła plan, i zgłoszenie problemu.

Zgubiony mail nie jest problemem. Wystarczy wpisać e-mail w polu „Wyślij mi moje rezerwacje”, a przyjdzie lista linków. Nie ma haseł, profili ani historii poza tym, co potrzebne do rezerwacji. Na miejscu, z modułem Incydenty, ta sama strona prowadzi check-in i zgłoszenie usterki ze zdjęciem. Przycisk „Wezwij dyspozytora” działa jak domofon.

### Powiadomienia

E-mail jest w rdzeniu, bo zastępuje konto. Wysyłamy bilet z kodem, przypomnienie przed startem, informację o wygaśnięciu, zmianę przez szkołę z propozycjami terminów, potwierdzenie odwołania i zwrotu. Treści maili administrator obiektu edytuje w panelu, a dodatkowe maile dokłada w planie akcją `notify`. W demo maile pokazujemy w lokalnej skrzynce testowej (Mailpit) obok portalu.

### Jakość UX głównej ścieżki

- Projektujemy najpierw na telefon: obsługa jedną ręką, duże przyciski, żadnego wpisywania poza e-mailem.
- Każdy stan ma swój komunikat. Puste wyniki pokazują najbliższy wolny termin gdzie indziej, na przykład „Jutro po 18:00 brak wolnych Orlików. Najbliższy: czwartek 19:00, 1,2 km”.
- Wygasły hold, zajęty w międzyczasie slot i brak połączenia mają przycisk, który prowadzi dalej, a nie tylko komunikat o błędzie.
- Daty, godziny i ceny w polskim formacie. Kontrast i etykiety spełniają wymagania dostępności, żeby portal działał z czytnikiem ekranu.

## Stack

TypeScript wszędzie, jedno repozytorium, jeden backend (modularny monolit).

| Warstwa | Wybór | Dlaczego |
| --- | --- | --- |
| Backend | NestJS | Moduły, `@nestjs/event-emitter` jako szyna i `@nestjs/schedule` jako zegar dostępne od ręki |
| Baza | Postgres + Prisma | Constraint `EXCLUDE` z `btree_gist` dodany w surowej migracji SQL |
| Plan | `yaml` + JSON Schema generowany z rejestru | Parser, walidacja i podpowiedzi w edytorze za darmo |
| Wyrażenia | CEL (biblioteka `cel-js`) | Standardowy język wyrażeń Google, znany z Kubernetesa i reguł Firebase. Bezpieczny, bez `eval`, z własnymi funkcjami od modułów |
| Frontend | Next.js | Panel CMS, portal mieszkańca, testowa bramka, symulator zamków i później dashboard dyspozytora w jednej aplikacji, trasy per rola |
| Edytor planu | Monaco + `monaco-yaml` | Podświetlanie i błędy ze schematu na żywo |
| Formularze panelu | Własne komponenty per typ ustawienia | `weekly_schedule` i `price_table` potrzebują własnego UI |
| Live feed | WebSocket albo SSE | Zdarzenia z dziennika na dashboard |
| Uruchomienie | docker-compose | Jedna komenda dla jury |

Szyna działa w pamięci procesu. Następny krok w README: outbox i broker (RabbitMQ), przy tym samym interfejsie szyny. Kod przechodzi automatyczną analizę, więc od pierwszego commita działa linter i testy jednostkowe reguł domeny: kolizja, wygasanie holda, rozkład grantu na zamki, wybór strategii poświadczeń.

## Zakres: rdzeń i moduły dokładane etapami

Zaczynamy od okrojonego DSL-a, który i tak obejmuje cały przepływ z wyzwania: kalendarz z warstwą szkoły, rezerwację jednorazową i cykliczną, płatność w testowej bramce i kod PIN do symulowanego zamka. Mechanizm modułów jest prawdziwy od pierwszego dnia, więc każdy kolejny moduł doklejamy bez zmian w rdzeniu. Dzięki temu w każdej chwili mamy działające demo, a w kodzie widać, jak łatwo dodać resztę.

W języku wyzwania: rdzeń to obszary 01 i 02, a obszar 03 („Wejdź bez kluczy”) robimy w okrojonej wersji, bo S1 i S2 wymagają kodu. Obszary 04–06 to kolejne etapy.

### Priorytety

1. **Kod i działające demo.** Jury daje za nie razem 45 ze 100 punktów, a demo musi pokazać co najmniej S1 i S2. Gdy brakuje czasu, tniemy zakres, a nie jakość ani główny przepływ.
2. **UX głównej ścieżki frontu:** wyszukiwarka → ogłoszenie → rezerwacja → płatność → bilet z kodem → link zarządzania. To ona jest demem i musi działać płynnie.
3. **Zakres:** kolejne moduły i ekrany, w miarę czasu.

W praktyce oznacza to:

- **Backend:** każdy moduł ma czysty kontrakt i testy reguł domeny, a linter i formatowanie działają od pierwszego commita. Rzeczy potrzebne tylko w demo (sztuczny zegar, testowa bramka, symulator zamków, skrzynka Mailpit) są osobnymi modułami deweloperskimi, wyłączanymi jedną flagą. Nigdy nie są wyjątkami w rdzeniu.
- **Front:** jedna ścieżka dopracowana do końca zamiast wielu ekranów w połowie. Panel CMS może być prostszy wizualnie, byle formularze działały.
- **To, co nie zdąży,** opisujemy w README jako następny krok. Nie dorabiamy tego na skróty.

### Co jest w rdzeniu

- **Silnik:** rejestr słownika, wczytywanie i walidacja planu, formularze panelu generowane z `settings`, reguły z budzikami, dziennik zdarzeń, niezmienniki czasu szkoły, sztuczny zegar.
- **Sekcje DSL-a:** `dsl`, `facility`, `extends`, `settings`, `calendar`, `booking`, `pricing`, `payment`, `devices`, `access_points`, `paths`, `access`, `rules`.
- **Moduły:** Kalendarz, Cennik, Rezerwacje (jednorazowe i cykliczne), Płatności z testową bramką, Dostęp z fasadą i sterownikiem `sim-smartlock`, Ogłoszenia, Powiadomienia (e-mail z biletem i kodem, bez SMS-ów).
- **Typy ustawień:** tygodniowy grafik, blokady, cennik, czas trwania, tekst, regulamin, zdjęcia, treść maili.
- **Rezerwacja z płatnością:** hold, płatność w testowej bramce w czasie z panelu, potem bilet z PIN-em. Nieopłacony hold wygasa i usuwa nieaktywny kod (S2).

### Po czym widać, że moduły łatwo dodać

- **Rdzeń nie ma specjalnych ścieżek.** Kalendarz, Rezerwacje i Płatności rejestrują się dokładnie tak, jak później Incydenty czy Dyspozytor: deklarują potrzebne dane z panelu, swoje zdarzenia, akcje i sekcje planu.
- **Punkty rozszerzeń są nazwane.** Pierwszy to krok potwierdzenia rezerwacji, w który wchodzą płatności. Drugi to wydanie dostępu po potwierdzeniu, w które wchodzi moduł Dostęp z fasadą. Trzeci to akcje reguł, które rozszerzają urządzenia.
- **Moduł przynosi własne typy ustawień.** Polityka zwrotów pojawia się w panelu tylko w obiektach, których plan ma sekcję `payment`.
- **Brakujący moduł daje czytelny komunikat.** Plan Orlika z regułą `switch.off: floodlight` wczytany do rdzenia zwraca: „akcja `switch.off` wymaga modułu Urządzenia, który nie jest zainstalowany”.
- **README ma instrukcję „jak dodać moduł”** w pięciu krokach, a Cennik służy jako mały moduł wzorcowy.

### Etapy

Każdy etap kończy się działającym demo. Kolejność etapów 1–3 można zmienić.

| Etap | Moduły | Co dochodzi do DSL-a | Co dochodzi w panelu | Scenariusze |
| --- | --- | --- | --- | --- |
| 0. Rdzeń (obszary 01, 02 i okrojony 03) | Kalendarz, Cennik, Rezerwacje (jednorazowe i cykliczne), Płatności z testową bramką, Dostęp z `sim-smartlock` i symulatorem, Ogłoszenia, Powiadomienia | Wszystkie sekcje z listy wyżej | Grafik, blokady, cennik, czas na płatność, polityka zwrotów, treść maili, ogłoszenia i komunikaty | S1, S2, S3, S4 |
| 1. Check-in i odpowiedzialność (obszar 04) | Incydenty, licznik błędnych prób | Zdarzenia check-inu, akcja `alert` | Brak | S5, S6 |
| 2. Dyspozytor (obszar 05) | `sim-relay`, światło, domofon, dashboard dyspozytora | Akcje urządzeń w `rules` | Brak | S7, S8 |
| 3. Plan B i raport (obszar 06) | Kody serwisowe, raport pilotażu | Akcja `service_code` | Brak | S9 |

### Paczki pracy

Podział osób zostawiamy zespołowi. Na start wszyscy razem ustalają katalog zdarzeń i kontrakt modułu (1–2 godziny). Potem paczki idą równolegle.

| Paczka | Co obejmuje | Zależy od |
| --- | --- | --- |
| Silnik | Rejestr, wczytywanie i walidacja planu, reguły, budziki, dziennik, sztuczny zegar | Kontraktu modułu |
| Kalendarz i rezerwacje | Warstwy czasu, blokada kolizji w bazie, hold, konflikty, typy jednorazowy i cykliczny | Kontraktu modułu; na start może działać na ręcznie wpisanym planie |
| Płatności i dostęp | Testowa bramka z webhookiem, zwroty, fasada, `sim-smartlock`, wyliczanie PIN-u, strona symulatora | Kontraktu modułu i zdarzeń rezerwacji |
| Panel CMS | Formularze generowane z `settings`, edytor planu, publikacja, edytor ogłoszeń, konta (superadmin) | Listy typów ustawień |
| Front rezerwującego | Portal: wyszukiwarka, ogłoszenia, rezerwacja bez konta, bilet, zarządzanie z linku | API kalendarza i rezerwacji |

### Scenariusz demo (Orlik i sala)

1. Administrator obiektu zakłada salę z szablonu i wypełnia formularze grafiku, blokad i cennika. Po opublikowaniu ogłoszenia sala od razu pojawia się w wyszukiwarce z wolnymi slotami.
2. **S1.** Mieszkaniec wpisuje „orlik”, wybiera Orlik przy Husarskiej we wtorek 19:00–20:00, podaje e-mail i płaci w testowej bramce. Dostaje bilet z PIN-em na ekranie i w skrzynce testowej. Przestawiamy zegar na 18:55: w symulatorze PIN otwiera bramę, a potem zaplecze. O 21:00 ten sam PIN już nie działa.
3. **S2.** Drugi użytkownik zostawia bramkę bez płatności. Po przeskoku zegara o 15 minut rezerwacja ma status „wygasła”, slot wraca do puli, a symulator pokazuje, że nieaktywny kod zniknął z zamka.
4. **S4.** Klub siatkarski bierze salę we wtorki i czwartki 18:00–19:30 do końca semestru. Podgląd serii pokazuje dwa terminy zajęte przez szkołę. Klub kupuje resztę, a trener dostaje jeden PIN. W symulatorze PIN działa we wtorek o 18:00, a w środę nie.
5. **S3.** Administrator obiektu dodaje dzień otwarty w sobotę 9:00–14:00. Rezerwacja sali na tę sobotę dostaje status kolizyjny, okno znika z kodu, a rezerwujący dostaje mail z trzema propozycjami terminów i opcją zwrotu.
6. Pokaz rozszerzalności. Plan z regułą świateł bez modułu Urządzenia daje czytelny błąd. Pokazujemy listę plików modułu Płatności: rdzeń o nim nie wie.
7. Jeśli zdążymy z etapami 1 i 2: pięć błędnych PIN-ów i alert (S6), podmiana zamka z `sim-smartlock` na `sim-relay` oraz światło gasnące o 21:05 (S8).

Basen i inne obiekty da się opisać planem (przykład wyżej), ale w demo ich nie budujemy.

## Decyzje projektowe i pytania jury

Wyzwanie każe wyjaśnić cztery rzeczy: jak rozdzieliliśmy czas szkoły i czas operatora, jak generujemy i unieważniamy kody, co się dzieje, gdy technologia zawodzi, i z czego świadomie zrezygnowaliśmy. Jury zapyta też o wąskie gardła i o pracę z AI.

### Czas szkoły i czas operatora

- Kalendarz ma dwie warstwy. Warstwa szkoły to stały grafik z planu (pn–pt 8:00–15:00) plus blokady wpisane w panelu: lekcje dodatkowe, remonty, dni otwarte. Warstwa operatora to godziny otwarte dla rezerwacji.
- Warstwa szkoły leży w tej samej tabeli co rezerwacje, a constraint `EXCLUDE` w Postgresie nie pozwala, żeby cokolwiek na siebie nachodziło. Rezerwacja w czasie szkoły jest niemożliwa nawet przy błędzie w kodzie.
- Blokada szkoły zawsze wygrywa. Nowa blokada nie zostaje odrzucona przez istniejącą rezerwację, tylko zamienia ją w konflikt z propozycjami terminów i zwrotem.

### Kody

Opisane wyżej w „Jak powstaje i znika kod”. W skrócie: kod powstaje nieaktywny przy holdzie, trafia na zamki po płatności, działa tylko w oknach terminów, nie leży jawnie w bazie i znika z zamków przy anulowaniu, wygaśnięciu i konflikcie.

### Gdy technologia zawodzi

| Awaria | Co się dzieje | Kiedy |
| --- | --- | --- |
| Zamek bez łączności | Kody wgrane natywnie działają offline w swoich oknach. Komendy czekają w stanie pożądanym, a zamek po powrocie dostaje to, co ominął | MVP, przełącznik „offline” w symulatorze |
| Serwer nie działa | Kody już wgrane działają dalej. Budziki są w bazie, więc po restarcie silnik nadrabia wygaśnięcia i przypomnienia | MVP |
| Bramka płatności nie odpowiada albo spóźnia się z webhookiem | Hold wygasa normalnie. Spóźniona wpłata za wygasły termin od razu idzie do zwrotu. Webhooki są idempotentne | MVP |
| Mail nie doszedł | Bilet jest na ekranie zaraz po płatności. Kolejka maili ponawia wysyłkę, a „Wyślij mi moje rezerwacje” odtwarza linki | MVP |
| Słaba bateria | Alert poniżej 20% i zadanie dla serwisu, zanim zamek padnie | Etap 2 (S7) |
| Kod nie działa na miejscu | Dyspozytor otwiera zdalnie albo wydaje kod serwisowy ważny kilkanaście minut na jeden punkt dostępu | Etapy 2 i 3 |
| Brak prądu, padnięty zamek | Klucz awaryjny w sejfie szyfrowym przy obiekcie. Dyspozytor podaje kod sejfu po sprawdzeniu rezerwacji, a zdarzenie trafia do dziennika | Procedura opisana w README |

### Wąskie gardła

- **Dwie osoby na ten sam slot.** Rozstrzyga baza: hold to wiersz kalendarza pod `EXCLUDE`, zapisywany w transakcji. Druga osoba dostaje 409 i odświeżone sloty.
- **Blokada 15 minut.** Hold zajmuje slot, więc da się blokować terminy bez płacenia. Bronią przed tym limit 3 holdów na e-mail, limit rezerwacji z jednego IP i krótki czas na płatność (5–30 min w panelu).
- **Zamek bez połączenia.** Najgorszy przypadek: unieważniony kod działa do powrotu łączności, ale tylko w swoim starym oknie. Dlatego kody wgrywamy z oknami, a nie jako stałe.
- **5 obiektów kontra 40.** Jedna baza i jeden proces wytrzymają 40 obiektów bez zmian, bo to nadal mały ruch, a plan i stan każdego obiektu są osobne. Pierwsze pęknie wyszukiwanie, które przy każdym zapytaniu liczy wolne sloty każdego obiektu. Lekarstwo to podręczna kopia dostępności per obiekt, unieważniana zdarzeniami kalendarza. Następne są szyna i liczniki limitów w pamięci jednego procesu. Przy drugiej instancji API przechodzą na outbox z brokerem i Redisa, przy tym samym interfejsie. Budziki z tabeli przy wielu instancjach pobieramy z `FOR UPDATE SKIP LOCKED`.
- **Pojemność zamka.** TTLock mieści około 150 kodów. Seria klubu to jeden kod, a kody jednorazowe zdejmujemy po końcu okna, więc limit nie grozi nawet przy pełnym kalendarzu.

### Praca z AI

- Piszemy z pomocą AI, ale za kod odpowiadamy my. Każdy moduł ma w zespole właściciela, który umie go wyjaśnić.
- Reguły domeny (kolizje, wygasanie holda, wycena, okna kodów) mają testy, które sami czytamy i rozumiemy. Najważniejsze niezmienniki pilnuje baza, a nie wygenerowany kod.
- Ręcznie sprawdzamy miejsca, w których AI myli się najczęściej: strefy czasowe i zmiana czasu, wyścigi przy holdzie, idempotencja webhooków, granice przedziałów czasu. W README prowadzimy listę błędów AI, które złapaliśmy, z opisem, jak je wykryliśmy.

## Świadome rezygnacje i następne kroki

Na hackathonie świadomie nie robimy:

- prawdziwej bramki płatności: testowa bramka ma ten sam kontrakt co Przelewy24 i PayU,
- kont dla rezerwujących i logowania przez Google lub Apple: przy każdej rezerwacji wystarczy e-mail (minimalizacja danych zgodnie z RODO). Konto `user` może dojść jako moduł. Panel CMS ma logowanie testowe z wyborem użytkownika,
- Apple Wallet i Google Pay,
- QR na bilecie: w MVP wystarcza PIN,
- integracji z ESOK i prawdziwym TTLockiem: zamiast tego sterownik symulowany na tym samym kontrakcie,
- basenu w demo, karnetów i faktur dla klubów: typ rezerwacji i moduły to gotowe miejsca na te rozszerzenia,
- mikroserwisów i brokera wiadomości,
- własnej gramatyki DSL-a i edytora wizualnego.

Następne kroki po hackathonie:

- etapy 1–3: check-in, dyspozytor, Plan B i raport dla gminy (S9),
- konto `user` dla stałych klientów i klubów, z fakturami,
- edytor bloczkowy reguł jako drugi widok tego samego AST co YAML,
- sterowniki TTLock i ESOK oraz prawdziwa bramka na istniejących kontraktach,
- przepływ płatności z podziałem kosztu między graczy,
- outbox i broker zdarzeń przy większej liczbie obiektów,
- marketplace szablonów obiektów dla innych gmin.

## Ustalenia

- MOSiR prowadzi platformę. Superadmin MOSiR zakłada szkoły i konta administratorów obiektów.
- Szkoła ogłasza się na platformie i przez administratora obiektu sama ustala zasady obiektu: plan, godziny, ceny, płatności i zwroty, blokady. Nie ma osobnej roli dyrektora.
- Zespół ma 4 osoby. Podział na paczki pracy ustalamy sami.
- Wyrażenia w DSL-u: CEL (biblioteka `cel-js`).
- MVP obsługuje rezerwacje jednorazowe i cykliczne. Inne typy (wejścia z limitem miejsc, karnety) opisuje ten sam interfejs typu rezerwacji. Demo: Orlik i sala. Inne obiekty da się opisać planem, ale ich nie budujemy.
- Okrojony DSL obejmuje płatności (testowa bramka) i kody dostępu (symulowany zamek), bo bez nich nie ma S1 i S2. Pozostałe moduły doklejamy etapami.
- Priorytety: kod i działające demo, potem UX głównej ścieżki frontu, potem zakres.
- Front to wyszukiwarka ogłoszeń z filtrami daty, ceny i odległości. Ogłoszenia publikuje szkoła w CMS-ie, a ceny i terminy przychodzą na żywo z silnika.
- Rezerwujący nie ma konta. Przy każdej rezerwacji podaje tylko e-mail, na który dostaje bilet z kodem i link do zarządzania rezerwacją.
