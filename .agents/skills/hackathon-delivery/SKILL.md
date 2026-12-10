---
name: hackathon-delivery
description: Delivery checklist for the "Sport po dzwonku" hackathon - scope triage, README with design decisions, seed data, one-command run, demo script per scenario S1-S9, readiness for automatic code analysis, jury Q&A prep (double booking, 15-min hold, offline lock, 5 vs 40 facilities, AI usage) and the pitch. Use when planning the next hours of work, writing README/docs, preparing the demo or presentation, or before the repo submission deadline.
---

# Dostarczenie na hackathon

Termin: repo do **11.12 10:00**, potem automatyczna analiza kodu, od 11:30 speech + pytania. Kontekst: `mosir-domain`.

## Triage zakresu (zawsze najpierw)

1. S1 + S2 działają od końca do końca (rezerwacja → płatność mock → kod → wejście w symulatorze; porzucenie → wygaśnięcie).
2. Jedno–dwa rozszerzenia doprowadzone do końca (rekomendacja: 05 panel dyspozytora + 03/04 kody i check-in — najlepiej się demonstrują).
3. Dopiero potem kolejne scenariusze. Niedokończony ekran = usuń z nawigacji.

Pytanie kontrolne przed każdą nową funkcją: "czy to poprawi demo S1/S2 albo odpowiedź na pytanie jury?" Jeśli nie — odłóż.

## Wymagane w repo

- [ ] `README.md`: problem (2 zdania), rozwiązanie, zrzut/GIF, **uruchomienie jedną komendą** (np. `npm i && npm run dev` lub `docker compose up`), konta testowe dla każdej roli, lista scenariuszy z instrukcją "kliknij tu".
- [ ] Sekcja **Decyzje projektowe** (wymagana przez organizatora): jak rozdzieliliśmy czas szkoły i operatora; jak generujemy i unieważniamy kody; co gdy technologia zawodzi; z czego świadomie zrezygnowaliśmy.
- [ ] Diagram architektury (Mermaid w README) i model danych (ERD Mermaid).
- [ ] **Seed**: 5 obiektów pilotażu, harmonogramy szkolne, klienci (mieszkaniec, klub, grupa, firma), rezerwacje w różnych stanach, kody, zdarzenia, alert baterii 18%, dane za listopad do raportu S9. Komenda `npm run seed` odtwarza stan demo deterministycznie.
- [ ] `.env.example`, brak sekretów w repo, `.gitignore` dla baz/plików lokalnych.
- [ ] Testy przechodzą (`npm test`), lint czysty — automatyczna analiza trafia do jury.
- [ ] Sekcja **AI w projekcie**: co wygenerował model, jak weryfikowaliście (testy, review), gdzie AI się myliło (np. strefy czasowe, wyścig rezerwacji, przedziały domknięte). Jury o to pyta.

## Gotowość do automatycznej analizy

Czytelna struktura katalogów po domenie (`scheduling/`, `booking/`, `payments/`, `access/`, `devices/`, `dashboard/`), brak martwego kodu i `console.log`, brak plików > 800 linii, typy (TypeScript strict), linter + formatter skonfigurowane, brak zakomitowanych `node_modules`/`.env`/baz. Przed zgłoszeniem uruchom skill `verification-loop`.

## Skrypt demo (≈ 1 min na scenariusz)

Przygotuj panel "Demo" (tylko w trybie dev) z przyciskami: reset seed, przewiń zegar +15 min, ustaw baterię 18%, wpisz zły kod ×5, naciśnij domofon, przewiń do 21:05. Demo nie może zależeć od czekania ani od internetu. Nagraj zapasowe wideo przepływu S1+S2.

S3, zmianę cen, godzin, przerw i publikację planu pokazuj jako dyrektor = administrator obiektu (`school_admin`) właściwej szkoły. Operator MOSiR dopuszcza obiekty i tworzy konta; ustawienia oraz plany widzi tylko do odczytu.

Kolejność: S1 (mieszkaniec na telefonie — widok mobilny!) → S2 (przewinięcie zegara) → wybrane rozszerzenie → panel dyspozytora jako finał.

## Pytania jury — przygotuj odpowiedzi z odniesieniem do kodu

| Pytanie | Gdzie jest odpowiedź |
|---------|---------------------|
| Dwie osoby na ten sam slot? | constraint/transakcja + test wyścigu (`mosir-scheduling`) |
| Co z blokadą 15 min, gdy serwer padnie? | leniwe wygaszanie + sweeper |
| Zamek bez połączenia? | kody czasowe wypchnięte z wyprzedzeniem, kod serwisowy, klucz awaryjny |
| 5 obiektów vs 40? | brak twardych założeń w kodzie, obiekty i ścieżki z danych, indeksy, sloty liczone na żądanie, jeden dyspozytor na N obiektów |
| RODO? | OAuth, minimum danych, retencja logów, hash kodów, brak danych kart |
| Co zrobiło AI i gdzie się myliło? | sekcja README |

## Speech (10 pkt) — struktura 3–4 min

Problem (puste Orliki, klucz u woźnego) → dla kogo (mieszkaniec, szkoła, MOSiR, gmina) → demo na żywo S1/S2 → rozszerzenie → wartość (liczby z modelu Tarnowskie Góry: 3 etaty zamiast 12) → następny krok (sandbox PayU, TTLock, pilotaż na Husarskiej). Mniej slajdów, więcej konkretu — slajdy skillem `frontend-slides`.
