---
name: mosir-domain
description: Domain model, roles, business rules and jury scenarios (S1-S9) for the "Sport po dzwonku" MOSiR Lublin x Techni Schools hackathon - school sports facilities (pool, gyms, Orlik pitches) opened to residents after school. Use before designing data models, writing features, seed data, UI copy or answering "what should the system do" questions in this repo.
---

# MOSiR "Sport po dzwonku" — domena

Pełny brief organizatora: `references/challenge-brief.md`. Czytaj go, gdy potrzebujesz cytatu lub szczegółu, którego tu nie ma.

## Problem w jednym zdaniu

Szkolne baseny, sale i Orliki stoją puste po 15:00. Szkoła zostaje właścicielem (ma pierwszeństwo), MOSiR staje się operatorem po godzinach: sprzedaż, rezerwacje, dostęp bez klucza, nadzór zdalny. Cel pilotażu: +50% wykorzystania popołudni bez naruszenia funkcji szkoły.

## Role (aktorzy)

| Rola | Co robi w systemie |
|------|--------------------|
| Mieszkaniec / grupa | przegląda wolne sloty, rezerwuje, płaci (mock), dostaje kod, robi check-in |
| Klub sportowy (trener) | rezerwacja cykliczna na semestr, kod cykliczny, zmiana pojedynczego terminu |
| Dyrektor szkoły = administrator obiektu (`school_admin`) | zarządza obiektami swojej szkoły: pisze i publikuje plan, ustala ceny, godziny dostępności, przerwy serwisowe, czas na płatność, długość PIN-u i blokady szkolne; widzi kto wchodził |
| Operator MOSiR (`operator`) | dopuszcza szkoły i obiekty do platformy, tworzy konta administratorów; ustawienia i plany wszystkich obiektów tylko odczytu |
| Dyspozytor MOSiR | jeden panel na 5 obiektów: kalendarze, zamki, baterie, alerty, domofon, światło, zdalne otwarcie |
| Serwis MOSiR | dostaje zadania z alertów (bateria < 20%, naruszenie, offline) |
| Gmina | raport miesięczny pilotażu (godziny, wykorzystanie, przychód, incydenty) |

## Obiekty pilotażu (5) — dane seed

| Obiekt | Typ | Model operacyjny | Ścieżka dostępu |
|--------|-----|------------------|-----------------|
| Basen przyszkolny | POOL | wysokotechnologiczny, ratownik, ESOK | wejście → kołowrót → szafka |
| Orlik ul. Husarska | PITCH | samoobsługa | kłódka bramy → zaplecze sanitarne; oświetlenie |
| Orlik #2 | PITCH | samoobsługa | kłódka bramy → zaplecze sanitarne; oświetlenie |
| Sala gimnastyczna #1 | GYM | półautomat | drzwi wejściowe → szatnia → sala |
| Sala gimnastyczna #2 | GYM | półautomat | drzwi wejściowe → szatnia → sala |

Kod do sali NIGDY nie otwiera reszty szkoły — ścieżka dostępu to jawna, skończona lista zamków.

## Model danych (minimalny, od organizatora)

```
School 1─* Facility(type: POOL|GYM|PITCH)
Facility 1─* AccessPoint(order, kind: MAIN_ENTRANCE|LOCKER_ROOM|FACILITY|TURNSTILE|LOCKER|GATE|SANITARY)
AccessPoint 1─1 Device(lock|padlock|turnstile; status, batteryPct, online, passageMode)
Facility 1─* ScheduleBlock(layer: SCHOOL|OPERATOR, kind: LESSONS|RENOVATION|OPEN_DAY|EVENT|MAINTENANCE, start, end, rrule?)
Facility 1─* Booking(type: SINGLE|SERIES, status, start, end, seriesId?)
Customer(kind: RESIDENT|CLUB|GROUP|COMPANY) 1─* Booking
Booking 1─1 Payment(status: PENDING|PAID|EXPIRED|REFUNDED, provider: MOCK_PAYU|MOCK_P24, expiresAt)
Booking 1─* AccessCode(kind: TIMED|ONE_TIME|RECURRING|SERVICE, validFrom, validTo, accessPointIds, revokedAt)
Event(type: UNLOCK|FAILED_ATTEMPT|CHECK_IN|DAMAGE_REPORT|ALERT|TAMPER|LIGHT_ON|LIGHT_OFF|INTERCOM_CALL, at, deviceId?, bookingId?, actor)
```

Kanoniczne statusy rezerwacji: `PENDING_PAYMENT → CONFIRMED → CHECKED_IN → COMPLETED`, oraz `EXPIRED` (brak płatności), `CANCELLED`, `NEEDS_RESCHEDULE` (kolizja z nową blokadą szkolną). Szczegóły maszyny stanów: skill `mosir-scheduling`.

## Twarde reguły biznesowe (testuj każdą)

1. **Czas szkoły wygrywa zawsze.** Rezerwacje komercyjne zablokowane w warstwie SCHOOL — bez wyjątków, także dla admina. Domyślnie szkoła 8:00–15:00 w dni nauki.
2. **Blokada 15 minut.** Rezerwacja bez płatności trzyma slot 15 min; po czasie → `EXPIRED`, slot wraca do puli, nieaktywny kod usunięty.
3. **Jeden slot = jedna rezerwacja.** Dwie osoby na ten sam slot to pytanie jury — wymuś unikalność na poziomie bazy/transakcji, nie tylko w UI.
4. **Kod ważny tylko w oknie rezerwacji** i tylko na zamkach ze ścieżki obiektu.
5. **5 błędnych prób** na urządzeniu → alert dla dyspozytora + zdarzenie w logu (+ czasowa blokada klawiatury).
6. **Bateria < 20%** → alert w dashboardzie + zadanie dla serwisu.
7. **Światło** włączane na czas rezerwacji, gaszone 5 min po końcu (S8: koniec 21:00 → off 21:05).
8. **RODO:** minimum danych osobowych; mieszkańcy i kluby bez kont — e-mail przy rezerwacji i link zarządzania `/r/<token>`. „Moje rezerwacje” wysyła linki mailem. Żadnych danych kart, logi z okresem retencji.
9. Strefa czasowa: `Europe/Warsaw`; w bazie UTC.

## Scenariusze jury (S1 + S2 = minimum)

| # | Scenariusz | Obszar |
|---|-----------|--------|
| S1 | Grupa rezerwuje Orlik Husarska wt 19–20, płaci, dostaje kod bramy + sanitariatów ważny na czas rezerwacji | 01,02,03 |
| S2 | Brak płatności w 15 min → slot wraca, kod usunięty, status „wygasła” | 02 |
| S3 | Dyrektor dodaje dzień otwarty sob 9–14 → sloty znikają, kolidujące rezerwacje dostają powiadomienie + propozycję przeniesienia | 01 |
| S4 | Klub siatkarski, sala, wt+czw 18:00–19:30 na semestr → kod cykliczny tylko w tych godzinach | 01,03 |
| S5 | Check-in ze zdjęciem rozdartej siatki → szkoda w historii obiektu z datą i poprzednią rezerwacją | 04 |
| S6 | 5 błędnych prób na kłódce → alert + log | 04 |
| S7 | Kłódka 18% baterii → alert + zadanie serwisu; operator otwiera zdalnie lub wydaje kod serwisowy | 05,06 |
| S8 | Światło off 21:05; wcześniej wezwanie z domofonu, dyspozytor widzi obiekt + rezerwację na jednym ekranie | 05 |
| S9 | Raport za listopad: godziny na 5 obiektach, wykorzystanie popołudni, przychód, incydenty, porównanie przed pilotażem | 06 |

Każdy scenariusz powinien mieć: seed danych, który go odtwarza, test (najlepiej E2E) i przycisk/skrót w demo.

## Kryteria oceny (100 pkt)

Kod i architektura 25 (struktura, model danych, README, automatyczna analiza) · Działające demo 20 (min. S1, S2) · Trafność 20 · UX 15 (rezerwacja bez instrukcji, czytelny panel operatora) · Speech 10 · Bezpieczeństwo i potencjał 10.

Jury pyta o: dwie osoby na jeden slot, blokadę 15 min, zamek bez połączenia, skalę 5 vs 40 obiektów, co wygenerowało AI i jak to sprawdziliście.

## Zasada zakresu

Rdzeń = obszary 01 (kalendarz dwuwarstwowy) + 02 (rezerwacja i płatność). Dodaj 1–2 rozszerzenia (03–06). Jeden przepływ od początku do końca > sześć niedokończonych ekranów. Sprzęt (zamki, światło, domofon, kamery) tylko symulowany — skill `mosir-devices-simulator`.
