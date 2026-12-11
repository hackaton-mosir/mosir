---
name: mosir-plan-dsl
description: Write, edit, review and fix facility plans in the "Sport po dzwonku" DSL (YAML) for MOSiR Lublin school sports facilities - spaces, devices (locks, turnstiles, lights) and their drivers, payments, extra schedules and fields for the CMS, webhooks, actions (customer links and admin buttons), rules (when/if/do) and message templates with @link/@button/@qr embeds. Use when asked to create a plan for a new facility, change how a facility works, add an automation, explain a plan, or fix plan validation errors.
---

# DSL obiektu — skill dla agenta

Plan obiektu to YAML, który opisuje, jak ludzie (klient, administrator, zewnętrzny system) i zdarzenia wpływają na obiekt: rezerwacje, urządzenia, wiadomości. Twoje zadanie to napisać albo zmienić plan tak, żeby **przeszedł walidację za pierwszym razem** i zmieniał tylko to, o co prosi użytkownik.

Pełna dokumentacja: `docs/dsl/` w repo (`jezyk.md`, `jak-pisac.md`, `jak-dziala.md`, `wtyczki.md`) albo przycisk „Pobierz pełną dokumentację” w edytorze planu. Na końcu tego pliku jest słownik wygenerowany z kodu i plany obiektów demo.

## Zasady, których nie łamiesz

1. **System robi sam to, co wspólne.** Lekcje, dni wolne, godziny otwarcia, ceny, płatność z blokadą terminu, bilet, kody PIN/QR, światło przed rezerwacją, wiadomość o odwołaniu. Nie pisz tego w planie.
2. **Plan opisuje działanie, CMS trzyma dane.** Nazwa, adres, ID urządzeń, ceny, godziny i blokady są w CMS-ie. Prośba „zmień cenę na 150 zł” to zmiana w panelu (zakładka „Ustawienia”), nie w planie. Wartość, którą dyrektor ma zmieniać sam, deklarujesz w `extra_fields`; dodatkowy kalendarz w `extra_schedules` (zakładka „Grafiki i dane”).
3. **Czas szkoły blokuje sprzedaż bez wyjątków.** Plan nie otwiera obiektu w czasie lekcji ani nie zmienia wbudowanych grafików.
4. **Minimalna zmiana.** Nie przepisuj sekcji, których prośba nie dotyczy.
5. **Nie wymyślaj.** Sekcje, rodzaje urządzeń, sterowniki, metody, zdarzenia, filtry i wstawki są w słowniku. Walidator odrzuca resztę i podpowiada poprawną nazwę.
6. **Zmiana wejścia przy aktywnych kodach jest odrzucana** (`paths_in_use`): urządzenia przestrzeni i ich kolejność. Uprzedź o tym, zanim to zaproponujesz.

Wszystkie ustawienia i dodatkowe grafiki edytuje `school_admin` własnej szkoły. `owner` w dodatkowych deklaracjach pozostaje dla zgodności ze starszymi planami (np. grafik ratowników `owner: operator`); nie daje operatorowi prawa zapisu. Wbudowane godziny dostępności (`godziny_dostepnosci`) i przerwy serwisowe należą do szkoły.

## Sekcje

```yaml
spaces:           # co się wynajmuje (wymagana; na razie jedna przestrzeń)
devices:          # urządzenia: type + driver (+ accepts: pin | qr, only: dark)
payment:          # przelewy24, payu, mock, invoice, on_site, free
extra_schedules:  # dodatkowe grafiki w CMS-ie: { label, owner }
extra_fields:     # dodatkowe wartości w CMS-ie: { type, label, default }
webhooks:         # receive (przychodzące) albo request/curl (wychodzące)
actions:          # nazwane kroki: who: customer (link) | admin | staff (przycisk)
rules:            # - name / when / if / do
messages:         # ticket, reminder, cancelled albo własne; subject + body
```

Każda nazwa w planie jest unikalna i odwołujesz się do niej wprost: `brama`, `boisko`, `ratownicy`, `dzienny_limit`.

## Ściąga składni

| Rzecz | Zapis |
| --- | --- |
| czas | `90m`, `2h`, `30d`, `15s` |
| kwota | `20zł` (wewnętrznie grosze) |
| procent | `20%` (= 0.2) |
| zakres | `booking.start..booking.end`, `x in 1..3` |
| krok | `- brama.open` albo `- brama.open: { for: 10m }` |
| ustawienie wartości | `- set: { price: price * 1.2 }` |
| warunek w krokach | `- if: …` / `do:` / `else:` |
| zapytanie | `bookings.where(date = today, space = boisko).cancel` |
| wyzwalacz | `booking.confirmed`, `2h before booking`, `every weekday 06:30`, `ratownicy.ended` |
| szablon | `{{ booking.start \| time }}`, `{% if … %}…{% endif %}` (bez pętli) |
| link/przycisk/QR | `{{ @button("Otwórz bramę", brama.open) }}`, `@link`, `@qr(target)` |
| wstawki | `@code`, `@photo`, `@map`, `@calendar`, `@wallet`, `@dates`, `@divider`, `@barcode` |

## Pułapki

- `booking.requested` i `booking.pricing` to decyzje: wolno tylko `if`, `choose`, `set` i `booking.reject`. Nie otwieraj tam urządzeń ani nie wysyłaj wiadomości.
- Klientowi (`@link`, `@button`, `@qr`, akcja `who: customer`) można dać tylko metody oznaczone w słowniku jako klienckie (np. `lock.open`, `booking.cancel`). `bookings.where(…)` i akcje admina są odrzucane.
- `extra_fields.type` to tylko `number`, `money`, `percent`, `duration`.
- Urządzenie należy do jednej przestrzeni. Urządzenie bez `accepts` otwiera się tylko metodą (link, przycisk, reguła).
- Wartości z przecinkiem albo dwukropkiem w mapach flow (`{ reason: … }`) bierz w cudzysłów.
- Nazwa reguły to zdanie opisujące skutek („Mieszkaniec ma limit rezerwacji dziennie”), nie „reguła 1”.
- Klucze i tokeny API tylko jako `{{ secrets.nazwa }}` w `request`/`curl`, `headers` i `body` webhooka wychodzącego, nigdy wpisane w plan. Wartość wpisuje dyrektor w panelu (Plan obiektu → Integracje). Brak wartości to ostrzeżenie „Sekret „x” nie jest ustawiony w CMS-ie”, nie błąd. Sekrety tylko przez `https://`, najlepiej w nagłówku.
- Webhook, którego treść czyta `booking.*`, `customer.*` albo `ticket.*`, można wysłać (`- nazwa.send`) tylko z reguły dotyczącej rezerwacji albo akcji `who: customer`. W webhooku nie ma wstawek `@…`.

## Jak pracujesz

1. **Czy to plan, czy dana w CMS-ie?** (zasada 2). Jeśli dana, powiedz to i zakończ.
2. **Przeczytaj plan obiektu** (demo na końcu pliku) i napisz najmniejszą zmianę.
3. **Sprawdź plan**, zanim oddasz wynik:
   - w repo: `npx tsx scripts/check-plan.ts plans/demo/<obiekt>.yaml` (błędy z linią i kolumną, ostrzeżenia, podsumowanie);
   - w panelu: edytor „Plan obiektu (DSL)” sprawdza na bieżąco;
   - przez API: `POST /api/v1/panel/facilities/{id}/plan/validate` z `{ "yaml": "..." }`.
4. **Napraw błędy i przeczytaj ostrzeżenia** (np. masowe odwołanie bez wiadomości).
5. **Opisz zmianę po ludzku:** co zobaczy klient i administrator. Publikuje dyrektor = administrator obiektu (`school_admin`) swojej szkoły przyciskiem „Opublikuj”. Operator MOSiR ma podgląd tylko do odczytu.

## Przykład: orlik z limitem i bramą z linku

Prośba: „Orlik, wejście kodem przez bramę, reflektory tylko po zmroku, mieszkaniec max 2 rezerwacje dziennie (dyrektor może zmienić), w bilecie przycisk otwierający bramę”.

```yaml
spaces:
  boisko:
    label: Całe boisko
    slot: 60m
    devices: [brama, swiatlo]
    sell:
      residents: {}

devices:
  brama:   { type: lock,  driver: ttlock, accepts: pin }
  swiatlo: { type: light, driver: shelly, only: dark }

payment: przelewy24

extra_fields:
  dzienny_limit: { type: number, default: 2, label: Ile rezerwacji dziennie może mieć jedna osoba }

rules:
  - name: Mieszkaniec ma ograniczoną liczbę rezerwacji dziennie
    when: booking.requested
    if: bookings.where(customer = customer, date = booking.date).count >= dzienny_limit
    do:
      - booking.reject: { reason: "Masz już {{ dzienny_limit }} rezerwacje tego dnia." }

messages:
  ticket:
    subject: "Bilet: {{ facility.name }}, {{ booking.start | date }}"
    body: |
      {{ booking.start | date }}, {{ booking.start | time }}–{{ booking.end | time }}

      {{ @button("Otwórz bramę", brama.open) }}
      Kod do bramy: {{ @code(ticket.code) }}
```

Opis dla użytkownika: „Brama wpuszcza po PIN-ie z biletu albo po przycisku w e-mailu (działa tylko w czasie rezerwacji). Reflektory włączają się same przed rezerwacją, jeśli jest ciemno. Limit 2 rezerwacji dziennie dyrektor zmieni w zakładce „Grafiki i dane”.”
