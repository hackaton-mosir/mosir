# DSL obiektu

Plan opisuje, jak ludzie (klient, administrator, zewnętrzny system) i zdarzenia wpływają na obiekt: na rezerwacje, urządzenia i wiadomości. Wszystko, co powtarza się w każdym obiekcie, system robi sam.

Najważniejsza idea: **każda rzecz w obiekcie to obiekt z metodami.** `furtka.open`, `booking.cancel`, `hala.block`, `bookings.where(date = today).cancel`. Tę samą metodę można:

- wywołać w regule: `- furtka.open`,
- dać klientowi jako link w wiadomości: `{{ @button("Otwórz furtkę", furtka.open) }}`,
- dać administratorowi jako przycisk w panelu (sekcja `actions`).

Pozostałe dokumenty: [jak-dziala.md](jak-dziala.md) (silnik, linki, webhooki, integracja z kodem), [jak-pisac.md](jak-pisac.md) (dobre praktyki), [wtyczki.md](wtyczki.md) (własne sterowniki i płatności). Przykłady: [hala.yaml](hala.yaml), [basen.yaml](basen.yaml), [orlik.yaml](orlik.yaml).

## 1. Co system robi sam

Tego się nie pisze. Dane bierze z CMS-u (wpisuje je dyrektor) i z ustawień platformy.

- Lekcje, dni wolne, wydarzenia szkolne i godziny otwarcia blokują kalendarz. Szkoła zawsze ma pierwszeństwo.
- Gdy szkoła zajmie termin, rezerwacja jest odwoływana ze zwrotem pieniędzy i wiadomością do klienta.
- Ceny biorą się z cennika w CMS-ie, a rabaty klubów z karty klubu.
- Po rezerwacji: płatność z 15-minutową blokadą terminu, bilet, kod i e-mail.
- Kody PIN i QR trafiają na urządzenia przestrzeni, które je przyjmują, i wygasają po rezerwacji.
- Światło włącza się 10 minut przed rezerwacją i gaśnie po niej. Przy rezerwacjach jedna po drugiej nie gaśnie.
- Szafka jest przydzielana przy wejściu.
- Odwołanie rezerwacji (z każdego powodu) wysyła klientowi wiadomość `cancelled` i zwraca pieniądze według polityki.
- Awaria urządzenia trafia jako alert do dyspozytora.
- Limity platformy (cisza nocna, horyzont rezerwacji) obowiązują zawsze. Plan może je tylko zawęzić.

## 2. Plan

Każda sekcja jest opcjonalna poza `spaces`.

```yaml
spaces:           # co się wynajmuje
devices:          # urządzenia: rodzaj + sterownik
payment:          # skąd płatność, jeśli inaczej niż domyślnie
extra_schedules:  # dodatkowe grafiki do wypełnienia w CMS-ie
extra_fields:     # dodatkowe pola do wypełnienia w CMS-ie
webhooks:         # połączenia z zewnętrznymi systemami
actions:          # nazwane sekwencje: przyciski w panelu i linki dla klienta
rules:            # automatyzacje: when / if / do
messages:         # własne treści wiadomości
```

**Nazwy.** Każda nazwa w planie jest unikalna, więc odwołujesz się do niej wprost: `furtka`, `hala`, `ratownicy`, `sprzatanie`, `weekly_limit`. Nazwy wbudowane (sekcja 3) są zarezerwowane.

### `spaces`

```yaml
spaces:
  hala:
    slot: 90m                         # długość jednej rezerwacji
    parts: 3                          # można wynająć całość albo 1/3
    devices: [furtka, drzwi, swiatlo] # urządzenia tej przestrzeni
    sell:                             # kto i na jakich zasadach kupuje
      residents: {}
      clubs: { recurring: true, payment: invoice }
```

Opcje przestrzeni. Każdą można nadpisać dla jednej grupy w `sell`.

| Opcja | Znaczenie |
| --- | --- |
| `slot` | długość rezerwacji |
| `parts` | na ile części można podzielić (np. tory, sektory) |
| `places` | sprzedaż miejsc zamiast całości: ile osób na część |
| `only_parts` | które części (np. `[1, 2]`) |
| `recurring` | rezerwacje cykliczne |
| `approval` | rezerwacja czeka na akceptację administratora |
| `payment` | `free`, `on_site`, `invoice` albo dostawca |
| `season` | kiedy przestrzeń działa (np. `1 apr - 31 oct`) |
| `open_during` | rezerwacja możliwa tylko w czasie tych grafików (np. `[ratownicy]`) |
| `closed_during` | dodatkowe grafiki (z `extra_schedules`), które blokują rezerwacje jak lekcje (np. `[liga]`); wbudowane system uwzględnia sam |
| `ask` | dodatkowe pytania w formularzu rezerwacji |
| `label` | nazwa przestrzeni dla klienta (np. `Boisko ze sztuczną trawą`) |
| `max_slots` | ile slotów z rzędu można zarezerwować naraz |

Grupy klientów (`residents`, `clubs`, `organizers`, …) są zdefiniowane w CMS-ie. Bez `sell` przestrzeń sprzedaje się wszystkim na tych samych zasadach.

Na razie jeden obiekt ma jedną przestrzeń (`spaces` z jednym wpisem). Części (`parts`) pokrywają tory i sektory.

### `devices`

```yaml
devices:
  furtka:   { type: lock,      driver: ttlock }
  drzwi:    { type: lock,      driver: nuki,    accepts: pin }
  kolowrot: { type: turnstile, driver: gunnebo, accepts: qr }
  swiatlo:  { type: light,     driver: shelly }
```

- `type` wyznacza metody i zdarzenia (sekcja 3).
- `accepts: pin | qr`: urządzenie samo wpuszcza po kodzie z biletu. Bez `accepts` urządzenie otwiera się tylko przez metodę (link, przycisk, reguła).
- Opcjonalnie `only: dark` dla światła.
- Adresy, klucze i ID urządzeń są w CMS-ie, nie w planie.

### `payment`

```yaml
payment: przelewy24          # albo payu, mock, invoice
```

### `extra_schedules`

Każdy obiekt ma wbudowane grafiki, które dyrektor wypełnia w CMS-ie: `lessons`, `school_events`, `days_off`, `opening_hours`. Plan może dodać własne. Każdy pojawia się w CMS-ie jako osobny kalendarz w zakładce „Grafiki i dane”.

```yaml
extra_schedules:
  ratownicy: { label: Dyżury ratowników }
  liga:      { label: Mecze ligi szkolnej }
```

Wbudowane i dodatkowe grafiki działają tak samo: `open_during` w przestrzeni, zdarzenia `liga.started` / `liga.ended`, właściwości `ratownicy.active`, `ratownicy.covers_booking`, `liga.next_start`. Wbudowanych plan nie zmienia. `closed_during` przyjmuje tylko grafiki dodatkowe — szkolne i systemowe blokady system stosuje zawsze.

### `extra_fields`

Wartość, którą dyrektor zmienia w CMS-ie bez dotykania planu.

```yaml
extra_fields:
  weekly_limit: { type: number, default: 2, label: Darmowe rezerwacje na tydzień }
```

Typy: `number`, `money`, `percent`, `duration`. W wyrażeniach: `weekly_limit`. Pole pojawia się w CMS-ie w zakładce „Grafiki i dane”.

### `webhooks`

**Przychodzący (`receive`).** System nadaje adres (`https://…/hooks/<obiekt>/<nazwa>`) i sekret do podpisu, widoczne w panelu.

```yaml
webhooks:
  pogoda:
    receive:
      level: number
      from: datetime
      to: datetime
```

Zdarzenie: `when: pogoda.received`. Pola: `pogoda.level`, `pogoda.from`. Żądanie bez wymaganych pól albo z błędnym podpisem jest odrzucane.

**Wychodzący (`request` albo `curl`).** W treści można używać `{{ }}`. Klucze są w CMS-ie jako `secrets.*`.

```yaml
webhooks:
  sprzatanie:
    request: POST https://api.czystosc.pl/zlecenia
    headers:
      Authorization: "Bearer {{ secrets.czystosc_token }}"
    body:
      adres: "{{ facility.address }}"
      od: "{{ booking.end }}"
    response:
      numer: text
```

albo to samo jako `curl: |` z komendą wklejoną z dokumentacji dostawcy. Metoda: `- sprzatanie.send`. Potem pola odpowiedzi: `sprzatanie.numer`. Opcje: `timeout` (10s), `retry` (2), `on_error` (własne kroki; domyślnie alert do dyspozytora).

W adresie, nagłówkach i treści działają te same nazwy co w wiadomościach (`facility`, `booking`, `customer`, `ticket`, pola z `extra_fields`) i filtry (`date`, `time`, `money`, `upper`, `lower`, `default`). Wstawek `@…` nie ma: webhook dostaje wartości, nie HTML. Czasy idą jako ISO 8601 (`2026-12-15T17:30:00.000Z`), `| date` daje `2026-12-15`, `| time` daje `17:30`, a `| money` daje złote z kropką (`125.50`). Treść podana jako mapa jest wysyłana jako JSON (`Content-Type: application/json`).

Walidator sprawdza:
- każdą nazwę w `{{ }}` adresu, nagłówków i treści, tak jak w wiadomościach;
- że webhook używający `booking`, `customer` albo `ticket` jest wysyłany (`.send`) tylko tam, gdzie te nazwy istnieją (np. nie z `every day 06:30` ani z akcji administratora);
- że sekrety idą tylko przez `https://`;
- że każdy `secrets.nazwa` ma wartość w CMS-ie (brak to uwaga, nie błąd: plan można opublikować i dopiero potem wkleić klucz).

#### Sekrety (`secrets.*`)

Klucze, tokeny i hasła do API nie trafiają do planu. Dyrektor wpisuje je w panelu: **Plan obiektu → Integracje → Sekrety** (nazwa, np. `czystosc_token`, i wartość). W planie wstawia się je jako `{{ secrets.czystosc_token }}`, wyłącznie w `request`/`curl`, `headers` i `body` webhooka wychodzącego. W regułach, akcjach i wiadomościach `secrets` nie istnieje.

- Nazwa: małe litery, cyfry i `_`, zaczyna się od litery.
- Wartość jest szyfrowana (AES-256-GCM, związana z obiektem i nazwą). Panel pokazuje najwyżej 4 ostatnie znaki długiej wartości; odczytać jej nie można, można ją tylko podmienić albo usunąć.
- Każda zmiana trafia do dziennika zdarzeń obiektu jako `secret.changed` z nazwą, nigdy z wartością.
- Sekretu w adresie (`?key={{ secrets.x }}`) lepiej unikać: adresy trafiają do logów serwerów po drodze. Walidator o tym przypomina.

Przycisk **Wyślij testowo** przy webhooku w tej samej zakładce wysyła jedno prawdziwe żądanie z planu w edytorze (także nieopublikowanego) z przykładową rezerwacją na jutro i prawdziwymi sekretami. Pokazuje wysłane żądanie (z sekretami zamienionymi na `[sekret]`), status i odczytane pola `response`. Adresy w sieci wewnętrznej (localhost, 10.x, 192.168.x, 169.254.x itp.) są blokowane, a przekierowania nie są śledzone.

### `actions`

Nazwana sekwencja kroków, którą ktoś uruchamia ręcznie.

```yaml
actions:
  wejscie:
    label: Wejdź do hali
    who: customer              # link w wiadomości dla klienta
    do:
      - furtka.open
      - drzwi.open

  zla_woda:
    label: Zły wynik badania wody
    who: admin                 # przycisk w panelu obiektu
    ask:
      until: { type: date, label: Do kiedy zamknąć }
    do:
      - bookings.where(space = basen, date = today..input.until).cancel: { refund: 100%, reason: Zła jakość wody }
```

- `who: customer`: akcję można dać klientowi jako link (`@button("Wejdź", wejscie)`).
- `who: admin` albo `staff`: akcja pojawia się jako przycisk w panelu obiektu. `ask` dodaje formularz, a wartości są w `input.*`.
- W regule: `- wejscie.run`.

## 3. Obiekty, metody, zdarzenia

| Obiekt | Metody | Właściwości | Zdarzenia (`when`) |
| --- | --- | --- | --- |
| przestrzeń (`hala`) | `block { for \| from, until, reason }`, `unblock` | `is_booked`, `next_booking_in` | — |
| `lock` | `open`, `lock`, `hold_open` | `is_open` | `opened`, `failed` |
| `turnstile` | `pass`, `lock`, `hold_open` | — | `passed`, `failed` |
| `light` | `on { level }`, `off` | `is_on` | `failed` |
| `locker` | `open` (szafka klienta), `release` | — | `opened` |
| `intercom` | `call { to }` | — | `rang` |
| grafik (`ratownicy`) | — | `active`, `covers_booking`, `next_start` | `started`, `ended` |
| webhook wychodzący | `send` | pola `response` | — |
| webhook przychodzący | — | pola `receive` | `received` |
| akcja (`wejscie`) | `run` | — | — |
| `booking` | `cancel { refund, reason }`, `move { to }`, `extend { by }`, `approve`, `reject { reason }` | `start`, `end`, `date`, `week`, `weekday`, `starts_in`, `part`, `price`, `recurring`, `status`, `cancel_reason`, `answers.*` | `requested`, `pricing`, `confirmed`, `started`, `ended`, `cancelled`, `no_show` |
| `bookings.where(…)` | te same co `booking`, wykonane dla każdej pasującej | `count`, `any`, `first` | — |
| `customer` | `notify { message \| text }` | `name`, `email`, `group`, `no_shows` | — |
| `ticket` | `resend`, `revoke` | `code`, `valid_from`, `valid_to` | — |
| `admin`, `dispatcher` | `notify { text }`, `alert { text }` | — | — |
| `facility` | — | `name`, `address` (z CMS-u) | — |

Czas: `now`, `today`, `sunset`. Czasy `30m 2h 7d`, kwoty `20zł`, zakres `today..today + 7d`.

### `bookings.where(…)`

Wybór rezerwacji filtrem. Wynik można policzyć albo wykonać na nim metodę rezerwacji.

```yaml
if: bookings.where(customer = customer, date = today).count >= 2

do:
  - bookings.where(space = basen, date = today..input.until).cancel: { refund: 100%, reason: Zła jakość wody }
```

Filtry: `space`, `part`, `customer`, `group`, `status` (domyślnie aktywne), `date` (dzień albo zakres `a..b`), `from` / `to` (godziny), `week`. To nie jest pętla: metoda wykonuje się raz na zbiorze, z limitem platformy na liczbę rezerwacji.

## 4. Reguły

```yaml
rules:
  - name: Opis po ludzku
    when: <obiekt>.<zdarzenie>
    if: <warunek>
    do:
      - <obiekt>.<metoda>
      - <obiekt>.<metoda>: { argumenty }
```

`when`: zdarzenie z tabeli wyżej, np. `booking.ended`, `liga.started`, `pogoda.received`, `furtka.failed`. Do tego czas względem rezerwacji (`2h before booking`, `15m after booking`) i harmonogram (`every day 06:30`).

### Kroki w `do`

| Krok | Zapis |
| --- | --- |
| metoda | `- furtka.open`, `- hala.block: { for: 30m, reason: Sprzątanie }` |
| zmiana wartości | `- set: { price: price * 1.2 }`, `- set: { ticket.code: karta_miejska.qr }` |
| warunek | `- if: … / do: [ … ] / else: [ … ]`, dowolnie zagnieżdżony |
| wybór | `- choose: [ { if: …, do: [ … ] }, …, { else: [ … ] } ]`, pierwszy pasujący wygrywa |
| czekanie | `- wait: 5m`, `- wait: { until: input.until }` |

`set` zmienia tylko: `price` (w `booking.pricing`), `ticket.code`, `ticket.valid_from`, `ticket.valid_to` (w `booking.requested` i `booking.confirmed`, bilet wychodzi po tych regułach) oraz `booking.note`.

```yaml
- name: Weekend drożej, last minute taniej
  when: booking.pricing
  do:
    - choose:
        - if: booking.starts_in < 3h
          do:
            - set: { price: price * 0.7 }
        - if: booking.weekday in [sat, sun]
          do:
            - set: { price: price * 1.2 }
```

Wyrażenia: `== != < <= > >=`, `and or not`, `in`, `+ - * / %`. Pętli nie ma.

## 5. Wiadomości

Domyślne wiadomości istnieją zawsze: `ticket`, `reminder`, `cancelled`. W `messages` można je nadpisać albo dodać własne (`- customer.notify: { message: nazwa }`).

```yaml
messages:
  ticket:
    subject: "Bilet: {{ facility.name }}, {{ booking.start | date }}"
    body: |
      Cześć {{ customer.name }}!

      {{ @button("Wejdź do hali", wejscie) }}
      {{ @button("Otwórz tylko furtkę", furtka.open) }}
      Kod do drzwi: {{ @code(ticket.code) }}

      {{ @photo(wejscie_od_boiska) }}
      {{ @map }}
      {{ @calendar }}

      {{ @button("Przedłuż o 30 minut", booking.extend(by = 30m)) }}
      {{ @button("Odwołaj rezerwację", booking.cancel) }}
```

`{{ wyrażenie | filtr }}` (filtry `date`, `time`, `money`, `upper`, `default("…")`) i `{% if %} … {% else %} … {% endif %}`. Bez pętli.

### Wstawki (`@`)

| Wstawka | Co wstawia |
| --- | --- |
| `@link(metoda)` | adres, który po kliknięciu wykonuje metodę albo akcję, np. `@link(furtka.open)` |
| `@button("tekst", metoda)` | to samo jako przycisk |
| `@qr(wartość \| metoda)` | kod QR z wartości (`@qr(ticket.code)`) albo z linku do metody (`@qr(furtka.open)`) |
| `@code(wartość)` | duży, czytelny PIN |
| `@barcode(wartość)` | kod kreskowy |
| `@photo(nazwa)` | zdjęcie z galerii obiektu albo z pola typu `photo` |
| `@map` | mapka z wejściem |
| `@calendar` | „Dodaj do kalendarza” i plik `.ics` |
| `@wallet` | bilet do Apple i Google Wallet |
| `@dates` | terminy serii cyklicznej |
| `@divider` | linia |

Jeśli metoda w linku ma argumenty, można je podać (`booking.extend(by = 30m)`). Jeśli ich brakuje, link otwiera krótki formularz, np. `@button("Zmień termin", booking.move)` pokazuje wybór nowego terminu.

W SMS-ie przyciski, zdjęcia i QR zamieniają się na linki.

### Bezpieczeństwo linków

Link z `@link`, `@button` i `@qr(metoda)` jest podpisany i przypięty do rezerwacji z wiadomości. Działa tylko w jej granicach:

- urządzenia: tylko te z przestrzeni rezerwacji i tylko w oknie ważności biletu;
- `booking.*`: tylko ta rezerwacja, a zwrot liczy się według polityki (np. `cancel` po starcie już nie działa);
- akcja `who: customer`: każdy jej krok podlega tym samym ograniczeniom;
- metod `who: admin` i `bookings.where(…)` nie da się dać klientowi. Walidator odrzuca taki plan.

## 6. Czego plan nie może

- Zmienić godzin szkoły, godzin otwarcia, cen ani limitów platformy.
- Zmienić wbudowanych grafików.
- Nadać sobie ID ani nazwy. Obiekt w CMS-ie ma przypięty plan.
- Usunąć blokady szkoły (`unblock` działa tylko na blokady z planu).
- Wywołać metody urządzenia innego obiektu.
- Zwrócić więcej, niż klient zapłacił.

## 7. Stan wdrożenia

| Część | Stan |
| --- | --- |
| Walidator (`npx tsx scripts/check-plan.ts`, edytor planu w panelu) | działa: wszystkie sekcje, wyrażenia, szablony, wstawki, uprawnienia linków |
| `spaces`, `devices`, `payment` → rezerwacje, kalendarz, wejście, światło | działa (most do modelu obiektu, `src/modules/plans/bridge.ts`) |
| `extra_schedules`, `extra_fields` → dane w CMS-ie | działa (zakładka „Grafiki i dane”) |
| `closed_during` | działa (blokuje jak blokady szkoły) |
| `rules`, `actions`, `messages`, `webhooks`, linki `@link`/`@button` | sprawdzane przez walidator, wykonanie w silniku w trakcie wdrażania |
| sterowniki inne niż `sim` | w demo każde urządzenie działa przez symulator |


## Uprawnienia do planu i danych

Plan pisze, sprawdza i publikuje dyrektor = administrator obiektu (`school_admin`) własnej szkoły. Ustala także ceny, godziny dostępności (`godziny_dostepnosci`), przerwy serwisowe, czas na płatność i długość PIN-u. Operator MOSiR dopuszcza obiekty do platformy i tworzy konta, a ustawienia i plany ma tylko do odczytu. Pole `owner` dodatkowych grafików i pól zachowuje zgodność ze starszymi planami; także `owner: operator` nie daje operatorowi prawa edycji tych danych.
