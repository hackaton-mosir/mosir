# QA portalu Ride — 10 grudnia 2026

Przegląd wykonano na `feat/ride-portal`, w Chromium przez istniejący pakiet Playwright. Podgląd T3 dwukrotnie przekroczył limit czasu przy pobieraniu zrzutu; dalszy audyt używał lokalnego Chromium. Bez nowych zależności i bez zrzutów w repozytorium.

## Zakres

64 kombinacje trasy i szerokości: 320, 360, 768, 1440 px, wysokość 844 px. Trasy: `/`, `/szukaj`, puste wyniki, wszystkie pięć `/o/[slug]`, poprawne podsumowanie, bramka hold, pięć stanów `/r/[token]` oraz `/moje-rezerwacje`. We wszystkich `document.documentElement.scrollWidth <= innerWidth`. Dodatkowo stan `slot_taken` sprawdzono w E2E.

Zrzuty wszystkich kombinacji przejrzano wizualnie. Przy 360 px porównano makiety Ride: start, wyniki, ogłoszenie, podsumowanie, bramka, hold, bilet, wygasła i konflikt. Zachowano produkcyjną szerokość treści, realne terminy i komunikaty o ograniczeniach adaptera. Pasek górny, główne CTA i dolna nawigacja mają 56 px; sloty 64 px; strzałki galerii 44 × 44 px. PIN ma cyfry 36 px i pola wysokości 72 px, zwężane przy 320 px.

## Znalezione problemy

| Trasa | Szerokość | Problem | Poprawka |
| --- | --- | --- | --- |
| `/bramka/[token]`, `/r/[token]` hold | wszystkie | Bursztynowy tekst na tle `/15` poniżej 4,5:1; axe zgłaszał 4,12:1 | `--state-hold`: jasność 0,55 → 0,52 |
| Formularze, filtry, sortowanie | wszystkie | Obrys pola 1,44:1 | `--input`: jasność 0,88 → 0,63 |
| `/o/[slug]`, alternatywy w podsumowaniu i rezerwacji | wszystkie | Zielone obrysy kontrolek z alfa 40% zbyt słabe; slot 1,81:1 | Pełny `border-slot-free` |
| Galeria, odrzucenie płatności, zamknięcie arkusza zwrotu | wszystkie | Obrysy akcji korzystały z dekoracyjnego `--border` | `border-input`; separatory zachowują `--border` |
| `/o/[slug]/rezerwuj` | 360, klawiatura | Po błędzie fokus próbował wejść w pole wyłączone przez trwającą akcję | Efekt czeka na `pending === false`; E2E sprawdza e-mail i zgodę |
| Bilet i konflikt: arkusz zwrotu | 320, klawiatura | Vaul domyślnie nie przenosi fokusu do arkusza | `autoFocus`; Esc i powrót fokusu sprawdzone |
| `/o/[slug]` | 320–1440 | Powody blokady slotu miały 11 px zamiast skali 12 px | `text-xs`, zachowane 64 px wysokości |
| Podsumowanie i wygasła/konflikt | kod | Dwa niemal identyczne algorytmy alternatyw | Jeden czysty `lib/portal/alternatives.ts`; opcje wykluczenia początku i rozłącznych propozycji zachowują dotychczasowe zachowanie |

Przegląd pozostałych funkcji pomocniczych nie ujawnił kolejnego duplikatu algorytmu wymagającego scalenia. Ekrany i komponenty portalu nie importują `lib/mock`; adapter i typy pozostają w `lib/portal`.

## Kontrast

Pomiary z końcowych stylów Chromium: konwersja kolorów CSS do sRGB przez canvas, złożenie alfa na tle przodków i wzór luminancji WCAG. Wyniki są przybliżone do dwóch miejsc; axe używa nieco innego zaokrąglenia rasteryzacji (np. zielona cena 5,25 zamiast 5,22).

| Para | Przed | Po |
| --- | ---: | ---: |
| Cena wolnego slotu / zielone tło 10% | 5,22:1 | 5,22:1 |
| Obrys wolnego slotu / jego tło | 1,81:1 | 5,22:1 |
| Tekst szkoły / niebieskie tło 10% | 5,98:1 | 5,98:1 |
| Hold / bursztynowe tło 15% | 4,15:1 (axe 4,12) | 4,62:1 |
| Konflikt / czerwone tło 10% | 4,94:1 | 4,94:1 |
| Opłacona / zielone tło 15% | 4,87:1 | 4,87:1 |
| `muted-foreground` / `muted` i `secondary` | 6,86:1 | 6,86:1 |
| Obrys pola lub selecta / biel | 1,44:1 | 3,50:1 |

Nowy obrys `--input` względem `--secondary` ma około 3,07:1. Zmiany tokenów zapisano w tabeli design systemu. Dekoracyjne separatory i nieaktywne kontrolki nie wymagają kontrastu obrysu 3:1.

## Dostępność i zachowanie

- Axe-core z istniejącego `node_modules`: zero naruszeń WCAG 2 A/AA i 2.1 AA na 16 badanych widokach przy 360 px oraz w trzech otwartych arkuszach przy 320 px.
- S1 wykonany klawiaturą: start → wyniki → obiekt → slot → podsumowanie → walidacja → bramka → hold → płatność → bilet. Skrypt wymaga widocznego fokusu na każdym użytym elemencie.
- Filtry oraz oba warianty arkusza zwrotu: fokus wewnątrz po otwarciu, Esc zamyka, fokus wraca do przycisku. Portal nie używa obecnie `Sheet`.
- Błędy e-maila i zgody mają `aria-describedby`, wartości pozostają po błędzie. Ikony samodzielnych akcji mają nazwy; statusy mają tekst i ikony, slot wybrany ma `aria-pressed`.
- `prefers-reduced-motion`: zmierzona długość przejścia 0,00001 s, galeria nie animuje przesunięcia.
- Długie polskie nazwy na obiekcie i bilecie przy 320 px nie powodują przepełnienia. Po przewinięciu ostatni wiersz pozostaje 24 px nad stopką.
- Emulacja 320 × 420 px przy aktywnym e-mailu: CTA jest statyczne, checkbox pozostaje widoczny i osiągalny. Obszar kliknięcia checkboxa to 44 px dzięki pseudoelementowi; link regulaminu jest odnośnikiem w tekście.

## Weryfikacja

`npx tsc --noEmit`, `npm run lint`, `npx vitest run` (104/104, 12 plików), `npm run build`, `BASE_URL=http://localhost:3120 npm run test:e2e`: PASS. Liczba testów jednostkowych spadła ze 107 po usunięciu powtarzających się przypadków alternatyw; zachowano pokrycie reguł i dodano asercję rozłączności i niemutowania danych. `npm audit --omit=dev`: zero podatności. Przegląd diffu i skan portalu pod kątem sekretów, surowego HTML i bezpośrednich importów mocków nie wykazał problemów.

Smoke E2E jest zależny wyłącznie od istniejącego Playwrighta. S1 obejmuje walidację, płatność i PIN z oknem ważności; S2-lite otwiera dwa poprawne formularze przed zapisem, sprawdza odpowiedź serwera `slot_taken` dla drugiego oraz odliczanie holda i brak PIN-u przed płatnością.

## Pozostałe ograniczenia

Fizycznej klawiatury ekranowej i Safari/Firefox nie testowano; krótki viewport jest emulacją Chromium. Pełne wygaśnięcie po 15 minutach jest testowane zegarem w testach jednostkowych, a smoke E2E obejmuje S2-lite. Adapter pozostaje jednoprocesowym magazynem w pamięci, z ustalonym tygodniem demonstracyjnym. Zwroty, przeniesienie rezerwacji, prawdziwa płatność i wysyłka linków nadal wymagają osobnych adapterów zgodnie z dokumentacją fundamentu.
