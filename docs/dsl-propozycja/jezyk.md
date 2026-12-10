# DSL obiektu (propozycja)

Plan opisuje tylko to, czym obiekt różni się od innych. Resztę system robi sam.

## 1. Co system robi sam

Tego się nie pisze. Dane bierze z CMS-u (wpisuje je dyrektor) i z ustawień platformy.

- Lekcje, dni wolne, wydarzenia szkolne i godziny otwarcia blokują kalendarz. Szkoła zawsze ma pierwszeństwo.
- Gdy szkoła zajmie termin, rezerwacja jest odwoływana ze zwrotem pieniędzy i wiadomością do klienta.
- Ceny biorą się z cennika w CMS-ie, a rabaty klubów z karty klubu.
- Po rezerwacji: płatność z 15-minutową blokadą terminu, bilet, kod i e-mail.
- Kody trafiają na zamki z listy `devices` przestrzeni i wygasają po rezerwacji.
- Światło włącza się 10 minut przed rezerwacją i gaśnie po niej. Przy rezerwacjach jedna po drugiej nie gaśnie.
- Szafka jest przydzielana przy wejściu.
- Przypomnienie wychodzi 2 godziny przed terminem.
- Awaria urządzenia trafia jako alert do dyspozytora.
- Limity platformy (cisza nocna, horyzont rezerwacji) obowiązują zawsze. Plan może je tylko zawęzić.

## 2. Plan

Każda sekcja jest opcjonalna poza `spaces`. Każdy element ma postać `nazwa: { opcje }`.

```yaml
spaces:           # co się wynajmuje
devices:          # urządzenia: rodzaj + sterownik
payment:          # skąd płatność, jeśli inaczej niż domyślnie
extra_schedules:  # dodatkowe grafiki do wypełnienia w CMS-ie
extra_fields:     # dodatkowe pola do wypełnienia w CMS-ie
webhooks:         # połączenia z zewnętrznymi systemami
rules:            # automatyzacje: when / if / do
messages:         # własne treści wiadomości
```

**Jedna zasada odwołań.** W wyrażeniach do wszystkiego odwołujesz się przez `sekcja.nazwa`: `schedules.ratownicy`, `fields.weekly_limit`, `webhooks.pogoda`, `devices.furtka`, `spaces.hala`. W akcjach wystarczy sama nazwa: `- open: furtka`, `- send: sprzatanie`.

### `spaces`

```yaml
spaces:
  hala:
    slot: 90m                         # długość jednej rezerwacji
    parts: 3                          # można wynająć całość albo 1/3
    devices: [furtka, drzwi, swiatlo] # zamki w kolejności przejścia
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
| `closed_during` | te grafiki blokują rezerwacje jak lekcje (np. `[liga]`) |
| `ask` | dodatkowe pytania w formularzu rezerwacji |

Grupy klientów (`residents`, `clubs`, `organizers`, …) są zdefiniowane w CMS-ie.

### `devices`

```yaml
devices:
  furtka:  { type: lock,  driver: ttlock, open: remote }
  drzwi:   { type: lock,  driver: nuki,   open: code }
  swiatlo: { type: light, driver: shelly }
```

- `type`: `lock`, `turnstile`, `light`, `locker`, `intercom`, `sensor`.
- `open` (dla `lock` i `turnstile`): `code`, `remote` (przycisk w e-mailu), `qr`, `staff`.
- Opcjonalnie `only: dark` dla światła: włącza się tylko po zmroku.
- Adresy, klucze i ID urządzeń są w CMS-ie, nie w planie.

### `payment`

```yaml
payment: przelewy24          # albo payu, mock, invoice
```

### `extra_schedules`

Każdy obiekt ma wbudowane grafiki, które dyrektor wypełnia w CMS-ie: `lessons`, `school_events`, `days_off`, `opening_hours`. Plan może dodać własne. Każdy pojawia się w CMS-ie jako osobny kalendarz do wypełnienia.

```yaml
extra_schedules:
  ratownicy: { label: Dyżury ratowników }
  liga:      { label: Mecze ligi szkolnej }
```

Wbudowane i dodatkowe grafiki działają tak samo. Każdego używasz na trzy sposoby:

| Gdzie | Zapis |
| --- | --- |
| w przestrzeni | `open_during: [ratownicy]`, `closed_during: [liga]` |
| jako wyzwalacz | `when: schedules.liga.started`, `when: schedules.school_events.ended` |
| w wyrażeniu | `schedules.ratownicy.active` (teraz trwa), `schedules.ratownicy.covers_booking` (obejmuje całą rezerwację), `schedules.liga.next_start` |

Wbudowanych grafików plan nie zmienia, tylko z nich korzysta.

### `extra_fields`

Wartość, którą dyrektor ma zmieniać bez dotykania planu. Pojawia się jako pole formularza w CMS-ie.

```yaml
extra_fields:
  weekly_limit: { type: number, default: 2, label: Darmowe rezerwacje na tydzień }
```

Typy: `number`, `money`, `percent`, `duration`, `toggle`, `text`, `select`, `photo`. W wyrażeniach: `fields.weekly_limit`.

### `webhooks`

Każdy webhook ma nazwę i jeden z dwóch kierunków.

**Przychodzący (`receive`)**: zewnętrzny system wysyła dane do nas. System nadaje adres (`https://…/hooks/<obiekt>/<nazwa>`) i pokazuje go w panelu razem z sekretem do podpisu. Deklarujesz, jakie pola przychodzą:

```yaml
webhooks:
  pogoda:
    receive:
      level: number
      from: datetime
      to: datetime
      opis: { type: text, optional: true }
```

Użycie: `when: webhooks.pogoda.received`, a pola są w `event`: `event.level`, `event.from`. Żądanie bez wymaganych pól albo z błędnym podpisem jest odrzucane i nie uruchamia reguł.

**Wychodzący (`request` albo `curl`)**: my wysyłamy dane do zewnętrznego systemu. W treści można używać `{{ }}`. Klucze i tokeny są w CMS-ie jako `secrets.*`, nigdy w planie.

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

Ten sam webhook zapisany jako `curl`, wklejony np. z dokumentacji dostawcy:

```yaml
webhooks:
  sprzatanie:
    curl: |
      curl -X POST https://api.czystosc.pl/zlecenia
        -H "Authorization: Bearer {{ secrets.czystosc_token }}"
        -d '{"adres": "{{ facility.address }}", "od": "{{ booking.end }}"}'
    response:
      numer: text
```

Użycie: `- send: sprzatanie`. Po wysłaniu pola z `response` są dostępne w kolejnych krokach jako `webhooks.sprzatanie.numer`.

Opcje wspólne: `timeout` (domyślnie 10s), `retry` (domyślnie 2). Gdy żądanie się nie uda, reguła zatrzymuje się, a dyspozytor dostaje alert. Możesz też dodać `on_error:` z własnymi akcjami.

## 3. Reguły

Każda reguła wygląda tak samo:

```yaml
rules:
  - name: Opis po ludzku
    when: <rzecz>.<zdarzenie>
    if: <warunek>          # opcjonalnie
    do:
      - <akcja>: <cel>
        <opcja>: <wartość>
```

### `when`

Zawsze `<rzecz>.<zdarzenie>`, poza harmonogramem i przyciskiem.

| Zapis | Kiedy |
| --- | --- |
| `booking.requested` | zanim rezerwacja powstanie; można ją odrzucić (`reject`) |
| `booking.pricing` | przy liczeniu ceny; można ją zmienić (`set: { price: … }`) |
| `booking.confirmed`, `booking.started`, `booking.ended`, `booking.cancelled`, `booking.no_show` | zdarzenia rezerwacji |
| `2h before booking`, `15m after booking` | czas względem rezerwacji |
| `schedules.<nazwa>.started`, `schedules.<nazwa>.ended` | początek i koniec wpisu w grafiku |
| `devices.<nazwa>.failed`, `devices.<nazwa>.opened` | zdarzenia urządzenia |
| `webhooks.<nazwa>.received` | przyszedł webhook |
| `every day 06:30`, `every monday 08:00` | harmonogram |
| `button: Zamknij na dziś` | przycisk w panelu obiektu |

### Akcje

| Akcja | Przykład |
| --- | --- |
| `block` | `- block: hala` + `for: 30m`, `reason: Sprzątanie` |
| `close` | `- close: basen` + `until: tomorrow`, `reason: …`; odwołuje rezerwacje, oddaje pieniądze i powiadamia klientów |
| `cancel` | `- cancel: booking` + `refund: 100%` |
| `reject` | `- reject: Komunikat dla klienta` (tylko w `booking.requested`) |
| `set` | `- set: { price: price * 0.8 }`; zmienia wartości (lista niżej) |
| `open`, `lock`, `hold_open`, `turn_on`, `turn_off` | `- open: furtka` |
| `notify` | `- notify: customer` + `message: nazwa` albo `text: …` |
| `alert` | `- alert: dispatcher` + `text: …` |
| `wait` | `- wait: 5m` |
| `send` | `- send: sprzatanie`; odpowiedź potem jako `webhooks.sprzatanie.<pole>` |

### `set`

Jedna akcja do zmiany każdej wartości. Można zmienić kilka naraz:

```yaml
- set: { price: price * 1.2 }
- set:
    ticket.code: webhooks.karta_miejska.qr
    ticket.valid_from: booking.start - 15m
```

| Wartość | Gdzie |
| --- | --- |
| `price` | `booking.pricing` |
| `ticket.code`, `ticket.valid_from`, `ticket.valid_to` | `booking.requested`, `booking.confirmed` (bilet wychodzi po tych regułach) |
| `booking.note` | każda reguła z rezerwacją; notatka widoczna w panelu |

Plan nie może ustawić niczego spoza tej listy. Prawą stroną zawsze jest wyrażenie.

### Warunki w `do`

Te same słowa co w regule: `if`, `do`, `else`. Można je zagnieżdżać.

```yaml
do:
  - if: customer.group == clubs
    do:
      - set: { price: price * 0.9 }
    else:
      - if: booking.weekday in [sat, sun]
        do:
          - set: { price: price * 1.2 }
```

Wybór jednej z kilku gałęzi: `choose`. Pierwszy pasujący `if` wygrywa.

```yaml
do:
  - choose:
      - if: booking.starts_in < 3h
        do:
          - set: { price: price * 0.7 }
      - if: booking.weekday in [sat, sun]
        do:
          - set: { price: price * 1.2 }
      - else:
          - set: { price: price + 5zł }
```

## 4. Wyrażenia

Warunki i wartości to proste wyrażenia: `== != < <= > >=`, `and or not`, `in`, `+ - * / %`, czasy `30m 2h 7d`, kwoty `20zł`. Pętli nie ma. Zamiast liczyć coś po liście, korzysta się z gotowych liczników.

| Zmienna | Co to |
| --- | --- |
| `booking.start`, `booking.end`, `booking.weekday`, `booking.starts_in`, `booking.part`, `booking.price`, `booking.recurring`, `booking.answers.<pole>` | bieżąca rezerwacja |
| `reason` | powód z `close`, `cancel` albo blokady szkoły (w wiadomości `cancelled`) |
| `customer.name`, `customer.group`, `customer.bookings_today`, `customer.bookings_this_week`, `customer.no_shows` | klient |
| `spaces.<nazwa>.bookings_today`, `spaces.<nazwa>.next_booking_in`, `spaces.<nazwa>.is_booked`; w regule rezerwacji skrót `space.…` | przestrzeń |
| `schedules.<nazwa>.active`, `.covers_booking`, `.next_start` | grafiki |
| `fields.<nazwa>` | pola z `extra_fields` |
| `webhooks.<nazwa>.<pole>` | odpowiedź wysłanego webhooka |
| `event.<pole>` | dane zdarzenia, np. pola przychodzącego webhooka |
| `price` | cena z cennika (w `booking.pricing`) |
| `ticket.code`, `ticket.valid_from`, `ticket.valid_to` | bilet |
| `links.manage`, `links.open`, `links.cancel`, `links.rebook` | linki generowane przez system |
| `secrets.<nazwa>` | klucze z CMS-u; tylko w webhookach |
| `now`, `today`, `sunset` | czas |
| `facility.name`, `facility.address` | karta obiektu z CMS-u (tylko odczyt) |

## 5. Wiadomości

Domyślne wiadomości istnieją zawsze: `ticket`, `reminder`, `cancelled`. W `messages` można je nadpisać albo dodać własne i wysyłać przez `- notify: customer` + `message: nazwa`.

```yaml
messages:
  ticket:
    subject: "Bilet: {{ facility.name }}, {{ booking.start | date }}"
    body: |
      Cześć {{ customer.name }}!

      {{ @code(ticket.code) }}
      {{ @button("Otwórz furtkę", links.open) }}

      Wejście od strony boiska:
      {{ @photo(wejscie) }}
      {{ @map }}

      {% if booking.part %}Masz {{ booking.part }}.{% endif %}
      {{ @calendar }}
```

### Wstawianie wartości

`{{ wyrażenie }}` z filtrami: `| date`, `| time`, `| money`, `| upper`, `| default("…")`. Warunki: `{% if %} … {% else %} … {% endif %}`. Bez pętli.

### Wstawki (`@`)

Wstawka z `@` to gotowy element wiadomości. Wszystkie mają tę samą składnię: `{{ @nazwa(argumenty) }}`.

| Wstawka | Co wstawia |
| --- | --- |
| `@qr(wartość)` | obraz kodu QR, np. `@qr(ticket.code)` albo `@qr(webhooks.karta_miejska.qr)` |
| `@barcode(wartość)` | kod kreskowy |
| `@code(wartość)` | duży, czytelny kod PIN |
| `@button("tekst", link)` | przycisk z linkiem, np. `@button("Odwołaj", links.cancel)` |
| `@photo(nazwa)` | zdjęcie z galerii obiektu w CMS-ie albo z pola typu `photo` |
| `@map` | mapka z zaznaczonym wejściem do obiektu |
| `@calendar` | przycisk „Dodaj do kalendarza” i plik `.ics` |
| `@wallet` | bilet do Apple Wallet i Google Wallet |
| `@dates` | lista terminów serii cyklicznej |
| `@divider` | linia oddzielająca |

W SMS-ie wstawki zamieniają się na tekst albo link (QR i zdjęcie jako link do obrazka, przycisk jako sam link). Przy publikacji system sprawdza, czy każda wstawka i każda zmienna istnieje w danej wiadomości.

## 6. Czego plan nie może

- Zmienić godzin szkoły, godzin otwarcia, cen ani limitów platformy. Te są w CMS-ie albo ustawieniach platformy.
- Zmienić wbudowanych grafików (może je tylko czytać).
- Nadać sobie ID ani nazwy. Obiekt w CMS-ie ma przypięty plan.
- Usunąć blokady szkoły.
- Otworzyć urządzenia innego obiektu.
- Zwrócić więcej, niż klient zapłacił.
