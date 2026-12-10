---
name: mosir-scheduling
description: Two-layer facility calendar (school-reserved time vs MOSiR operator time), slot availability, collision detection, recurring series for clubs, 15-minute payment hold and booking state machine. Use when implementing or testing availability, bookings, school schedule changes (S3), semester series (S4), expiry (S2) or double-booking protection.
---

# Kalendarz dwuwarstwowy i rezerwacje

Kontekst domeny: skill `mosir-domain`. Ten skill opisuje JAK to zbudować poprawnie.

## Model czasu

- Przechowuj w UTC, prezentuj i licz reguły w `Europe/Warsaw` (zmiana czasu w marcu/październiku!). Używaj biblioteki (`date-fns-tz`, `luxon`, `Temporal` polyfill) — nigdy ręcznych offsetów `+01:00`.
- Wszystkie przedziały są **półotwarte** `[start, end)`. Rezerwacja 19:00–20:00 i 20:00–21:00 NIE kolidują.
- Kolizja: `a.start < b.end && b.start < a.end`. Jedna funkcja `overlaps()` z testami brzegowymi, używana wszędzie.

## Warstwy (od najsilniejszej)

1. **SCHOOL** — lekcje, zajęcia, remont, dzień otwarty, egzaminy. Tworzy tylko dyrektor. Absolutna.
2. **OPERATOR_BLOCK** — serwis, turniej MOSiR, przerwa techniczna.
3. **BOOKINGS** — rezerwacje klientów (jednorazowe i serie).
4. **OPERATOR_OPEN** — okna sprzedaży (np. pn–pt 15:00–22:00, sob–nd 8:00–22:00, wakacje cały dzień).

`dostępne = OPERATOR_OPEN − SCHOOL − OPERATOR_BLOCK − aktywne BOOKINGS` (aktywne = `PENDING_PAYMENT` z niewygasłym hold + `CONFIRMED` + `CHECKED_IN`).

Generuj sloty z tej różnicy (np. siatka 60 min dla Orlika, 90 min dla sali, wejścia/tory na basenie jako pojemność > 1). Sloty licz na żądanie — nie materializuj milionów wierszy.

## Maszyna stanów rezerwacji

```
PENDING_PAYMENT --pay--> CONFIRMED --first valid code use--> CHECKED_IN --end--> COMPLETED
PENDING_PAYMENT --hold expired (15 min)--> EXPIRED
CONFIRMED --user/operator cancel--> CANCELLED (+ Payment REFUNDED)
CONFIRMED --new SCHOOL block overlaps--> NEEDS_RESCHEDULE --accept proposal--> CONFIRMED (nowy termin)
```

Przejścia tylko przez jedną funkcję/serwis (`transition(booking, event)`), który odrzuca niedozwolone przejścia. Każde przejście zapisuje `Event`. Obiekty niemutowalne: zwracaj nowy stan.

## Ochrona przed podwójną rezerwacją (pytanie jury!)

Nie polegaj na "sprawdź, potem wstaw". Wybierz jeden mechanizm i opisz go w README:
- **Postgres:** `EXCLUDE USING gist (facility_id WITH =, tstzrange(start, end, '[)') WITH &&) WHERE (status IN (...))` — najlepsza odpowiedź.
- **SQLite / prostsze:** transakcja `BEGIN IMMEDIATE` + sprawdzenie kolizji + insert w tej samej transakcji; albo unikalny indeks na `(facility_id, slot_start)` gdy sloty są dyskretne.
- Test: dwa równoległe żądania na ten sam slot → dokładnie jedno 201, drugie 409.

## Hold 15 minut (S2)

- Przy utworzeniu: `holdExpiresAt = now + 15 min` (stała `PAYMENT_HOLD_MINUTES`).
- Wygaszanie: **leniwe** (zapytania dostępności ignorują wygasłe holdy) **+ sweeper** (cron/setInterval co ~30 s) zmieniający status na `EXPIRED`, unieważniający kod i zapisujący zdarzenie. Leniwe sprawdzanie gwarantuje poprawność nawet gdy sweeper nie ruszył.
- Webhook płatności po wygaśnięciu: nie wskrzeszaj rezerwacji, jeśli slot zajęty → zwrot (REFUNDED).
- Do demo: wstrzykiwalny zegar (`Clock` interfejs / `now()` z kontekstu) + endpoint dev "przewiń czas o 15 min". Bez tego S2 trwa 15 minut na scenie.

## Serie cykliczne (S4)

- Zapisz regułę (RRULE: `FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=...`, biblioteka `rrule`) + **zmaterializuj wystąpienia** jako osobne rezerwacje z `seriesId` — łatwiej o kolizje, odwołanie pojedynczego treningu i faktury.
- Przy tworzeniu serii: raport kolizji per wystąpienie (z warstwą SCHOOL, dni wolne/ferie). Nie odrzucaj całości — pokaż, które terminy wypadają, i pozwól zaakceptować resztę.
- Zmiana pojedynczego treningu = edycja jednego wystąpienia, seria zostaje.

## Zmiana planu szkoły (S3)

Dodanie bloku SCHOOL:
1. Zapisz blok (dyrektor zawsze może).
2. Znajdź aktywne rezerwacje, które się nakładają → `NEEDS_RESCHEDULE`, unieważnij ich kody.
3. Wylicz propozycje: najbliższe wolne sloty tej samej długości w tym obiekcie, potem w obiekcie tego samego typu.
4. Powiadomienie (mock: zapis do tabeli `Notification` + widok "skrzynka" w UI).

## Testy, które muszą istnieć

- `overlaps` brzegi: styk, zawieranie, identyczne, zmiana czasu DST.
- Rezerwacja w godzinach szkolnych → odrzucona (także przez API z pominięciem UI).
- Wyścig dwóch rezerwacji → jedna wygrywa.
- Hold: przed 15 min slot zajęty, po 15 min wolny, status EXPIRED, kod unieważniony.
- Seria wt/czw na semestr: liczba wystąpień, pominięte dni z blokadą szkolną.
- S3: dzień otwarty → kolidujące rezerwacje NEEDS_RESCHEDULE + propozycje.
