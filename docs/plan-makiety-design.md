# Plan: design aplikacji i klikalne makiety w shadcn

Dokument dla agenta implementującego. Cel: zbudować w pełni zmockowane, klikalne makiety UI („ala makieta”) w kilku wariantach wizualnych, żeby zespół mógł ocenić i wybrać design przed implementacją produkcyjną.

## Kontekst — przeczytaj najpierw

- `AGENTS.md` — zasady repo (Next.js 16.5 ma breaking changes: **przed pisaniem kodu przeczytaj odpowiednie strony w `node_modules/next/dist/docs/`**).
- `docs/Tab_1.md` — wizja; najważniejsze sekcje: „Front: wyszukiwarka, ogłoszenia, rezerwacja bez konta”, „Cykl życia rezerwacji w silniku”, „Typy rezerwacji”, „Scenariusz demo”.
- `docs/Specyfikacja_architektury.md` — sekcja **8. Portal publiczny** (trasy, stany, karta ogłoszenia, kalendarz dostępności, zasady wspólne), **9. Panel CMS**, **10. Przepływy F1–F9**, **14. Dane demo**.
- Skille: `.agents/skills/` — `frontend-design`, `frontend-patterns`, `mosir-domain`, `mosir-scheduling`.

Stan repo: czysty scaffold Next.js 16.5.1, React 19.3, Tailwind 4.3 (`@tailwindcss/turbopack`), font Geist w `app/layout.tsx`. **shadcn nie jest zainstalowany.** Brak backendu — makiety działają wyłącznie na danych mock.

## Wymagania

- **Mobile first.** Projekt od 360 px, jedna kolumna, obsługa jedną ręką, cele dotyku ≥ 44 px. Na desktopie makieta wyśrodkowana w ramce telefonu (390×844).
- **Wygląd inspirowany Uberem, bez kopiowania marki** — żadnego logo, nazwy ani fontu Uber Move. Bierzemy język wizualny: mocny kontrast czerń/biel, ciężka typografia nagłówków, duże pełne przyciski CTA, dolne arkusze (bottom sheet) zamiast modali, poziome chipy skrótów, listy z dużymi wierszami i ikoną po lewej, akcent kolorystyczny tylko semantycznie (stany).
- **Maksymalne wykorzystanie shadcn/ui.** Własne komponenty tylko tam, gdzie shadcn nic nie ma (siatka slotów, ramka telefonu, mapa, widok tygodnia, klawiatura zamka) — i nawet wtedy składane z prymitywów shadcn (`Button`, `Badge`, `Card`, `ToggleGroup`).
- **Kilka wariantów** na tych samych ekranach i danych, do porównania obok siebie.
- Wszystkie teksty po polsku. Daty: „wt 16 gru, 19:00–20:00”, ceny: „120 zł” (`Intl` z `pl-PL`, strefa `Europe/Warsaw`). `<html lang="pl">`.
- Dostępność: kontrast WCAG AA, etykiety pól, focus widoczny, `prefers-reduced-motion`.

## Warianty wizualne

| Wariant | Slug | Kierunek | Wyróżniki |
|---|---|---|---|
| A. „Ride” | `ride` | Najbliżej Ubera, czysta czerń i biel | Ekran startowy: stylizowana mapa u góry + wyszukiwarka jako dolny arkusz. Czarny CTA. Akcent tylko semantyczny: zielony = wolne, czerwony = konflikt/błąd, bursztyn = hold |
| B. „Night” | `night` | Ciemny motyw, wieczorne granie | Ciemne tło, karty z głębią (warstwy, cienie), limonkowy akcent na wolnych slotach i PIN-ie |
| C. „Miejski” | `miejski` | Struktura Ubera z charakterem MOSiR/Lublin | Ciepła biel, akcent czerwień/żółć Lublina, większe zdjęcia obiektów, układ bardziej katalogowy (jak Uber Eats) |

Implementacja wariantów: **te same komponenty**, różnią się tokenami CSS (`[data-variant="ride|night|miejski"]` w `app/makiety/variants.css`, nadpisujące zmienne shadcn: `--background`, `--foreground`, `--primary`, `--accent`, `--radius`, plus własne semantyczne `--slot-free`, `--slot-taken`, `--slot-school`, `--state-hold`, `--state-conflict`). Dopuszczalne drobne różnice układu przez prop `variant` (np. A ma mapę na starcie, C ma duże zdjęcie w karcie). Dzięki temu wybrany wariant przechodzi do produkcji bez przepisywania.

Typografia: Geist (tekst) + jeden font display do nagłówków (np. `Inter Tight` / `Archivo` z `next/font/google`, waga 700–800) — max 2 rodziny.

## Ekrany makiety

### Portal mieszkańca (scenariusze S1–S4)

| # | Slug ekranu | Odpowiada trasie | Zawartość i stany |
|---|---|---|---|
| 1 | `start` | `/` | „Czego szukasz?”, pola Gdzie / Od kiedy, chipy: Dziś wieczorem, Jutro, Weekend, Orlik, Sala. Sekcja „Wolne dziś wieczorem w pobliżu” (karty z 3 godzinami jako przyciski), kafle dyscyplin, 3 aktualności. Podpowiedzi wyszukiwania w `Command` |
| 2 | `wyniki` | `/szukaj` | Licznik wyników, sortowanie (najbliżej z wolnym / najtaniej / najwcześniej), filtry w `Drawer` od dołu (data, godziny, cena max, odległość, typ, dyscyplina, udogodnienia). Karta: zdjęcie, tytuł, szkoła, odległość, „od 80 zł/h”, 3 godziny |
| 2b | `wyniki-puste` | `/szukaj` | „Jutro po 18:00 brak wolnych Orlików. Najbliższy: czwartek 19:00, 1,2 km” + „Poluzuj filtry” |
| 3 | `ogloszenie` | `/o/:slug` | Komunikat na górze (`Alert`), galeria (`Carousel`), tytuł, szkoła, adres + mini mapa, dyscypliny, udogodnienia, przełącznik Jednorazowo / Co tydzień (`Tabs`/`ToggleGroup`), pasek 7 dni ze strzałkami, siatka slotów (wolny z ceną, zajęty, „zajęcia szkolne”, zamknięte, za późno), zaznaczanie sąsiednich slotów do `max_slots`, regulamin w `Accordion`, przyklejony dolny pasek „Rezerwuj · 120 zł” |
| 4 | `seria` | `/o/:slug` (tryb Co tydzień) | Wybór dni tygodnia (`ToggleGroup`), godziny, zakres dat (`Calendar` w `Drawer`), podgląd serii: lista terminów — wolne z ceną, zajęte z powodem („zajęcia szkolne”, „inna rezerwacja”), suma tylko za wolne |
| 5 | `podsumowanie` | `/o/:slug/rezerwuj` | Obiekt, termin lub lista terminów serii, cena, pole e-mail, `Checkbox` zgody z linkiem do regulaminu, jedno zdanie o danych, „Rezerwuj i zapłać” |
| 5b | `podsumowanie-zajety` | j.w. | Błąd `slot_taken`: komunikat + przycisk powrotu do kalendarza z odświeżonymi slotami |
| 6 | `bramka` | testowa bramka | Kwota, tytuł płatności, przyciski Zapłać / Odrzuć / Nic nie rób (wyraźnie oznaczone „Bramka testowa”) |
| 7a | `rezerwacja-hold` | `/r/:token` status `held` | Licznik do końca holda (`Progress` + mm:ss), „Zapłać” |
| 7b | `bilet` | `/r/:token` `confirmed` | Bilet: obiekt, adres, mapa, termin(y), cena, **duży PIN** (`InputOTP` tylko do odczytu lub własna prezentacja), okno ważności („działa 18:50–20:05”), instrukcja wejścia „Brama → Zaplecze” jako kroki, „Dodaj do kalendarza”, „Anuluj” → `Drawer` z kwotą zwrotu przed potwierdzeniem |
| 7c | `bilet-seria` | j.w. dla serii | Jeden PIN, lista terminów, anulowanie pojedynczego terminu |
| 7d | `rezerwacja-wygasla` | `expired` | „Termin wrócił do puli” + propozycje terminów |
| 7e | `rezerwacja-konflikt` | termin `conflicted` | Komunikat szkoły (np. „Dzień otwarty”), 3 propozycje terminów, „Wybierz inny termin”, „Zwróć pieniądze” z kwotą |
| 8 | `moje-rezerwacje` | `/moje-rezerwacje` | Pole e-mail, przycisk, ten sam komunikat po wysłaniu (`sonner` toast + stan) |

### Panel CMS (mobile first, czytelny też na desktopie)

| # | Slug | Trasa | Zawartość |
|---|---|---|---|
| 9 | `panel-pulpit` | `/panel` | Obiekty ze statusem gotowości i listą braków (zdania z linkiem do pola), rezerwacje dziś/jutro, zamki offline, 10 ostatnich zdarzeń |
| 10 | `panel-ustawienia` | `/panel/obiekty/:id/ustawienia` | Formularze typów ustawień: `weekly_schedule` (godziny operatora per dzień), `date_blocks` (blokady szkoły z opisem publicznym), `price_table` (wiersze: dni, godziny, cena), `duration` (czas na płatność). Walidacja przy polu |
| 11 | `panel-rezerwacje` | `/panel/obiekty/:id/rezerwacje` | Widok tygodnia: warstwa szkoły, terminy, holdy (na telefonie widok dnia + przewijanie). Szczegóły rezerwacji w `Sheet`: płatność, zwroty, anuluj z powodem |

### Dev

| # | Slug | Trasa | Zawartość |
|---|---|---|---|
| 12 | `symulator` | `/symulator` | Zegar silnika z przyciskami przeskoku (+15 min, +1 h, „18:55”), lista zamków obiektu: klawiatura PIN, stan (zamknięty/otwarty), `Switch` online/offline, wgrane kody z oknami, log zdarzeń |

Pomijamy: edytor planu YAML (Monaco), szkoły, użytkownicy, aktualności — to nie wpływa na ocenę designu.

## Komponenty shadcn do zainstalowania

```
button badge card input label checkbox switch tabs toggle-group drawer sheet dialog
accordion carousel calendar popover select separator scroll-area skeleton progress
alert avatar sonner input-otp table command
```

## Struktura plików

```
app/makiety/
  page.tsx                       # indeks: siatka wariant × ekran (linki), przełącznik wariantu
  variants.css                   # tokeny A/B/C na [data-variant]
  [wariant]/[ekran]/page.tsx     # jeden ekran w PhoneFrame; generateStaticParams z listy
  _registry.ts                   # lista ekranów: slug, tytuł, grupa, komponent
components/ui/*                  # shadcn (generowane, nie edytować ręcznie bez potrzeby)
components/mockups/
  phone-frame/PhoneFrame.tsx
  listing-card/ListingCard.tsx
  day-strip/DayStrip.tsx
  slot-grid/SlotGrid.tsx         # stan zaznaczenia lokalny (client component)
  series-preview/SeriesPreview.tsx
  sticky-cta/StickyCta.tsx
  ticket/Ticket.tsx, PinDisplay.tsx, EntrySteps.tsx
  hold-countdown/HoldCountdown.tsx
  mock-map/MockMap.tsx           # stylizowana mapa SVG, bez zewnętrznego API
  week-view/WeekView.tsx
  lock-keypad/LockKeypad.tsx
  settings-forms/WeeklyScheduleForm.tsx, DateBlocksForm.tsx, PriceTableForm.tsx
  screens/                       # po jednym pliku na ekran z tabeli powyżej
lib/mock/
  facilities.ts                  # 5 obiektów z seeda (sekcja 14 specyfikacji)
  listings.ts slots.ts reservations.ts events.ts locks.ts
lib/format.ts                    # formatDateRange, formatPrice (pl-PL, Europe/Warsaw)
```

Pliki < 400 linii, komponenty < 50 linii na funkcję tam, gdzie to rozsądne. Dane mock niemutowalne (`as const`, `readonly`). Makiety pod `/makiety` nie kolidują z przyszłymi trasami produkcyjnymi.

## Dane mock (zgodne z seedem)

- 2 szkoły o fikcyjnych nazwach.
- 5 obiektów w Lublinie: **Orlik przy ul. Husarskiej** (slot 60 min, ceny 80 / 120 / 100 zł), drugi Orlik, sala gimnastyczna (slot 90 min), dwa obiekty w innych dzielnicach.
- Warstwa szkoły pn–pt 8:00–15:00, godziny operatora np. pn–pt 15:30–22:00, sb–nd 8:00–20:00.
- Komunikat: „12.12 boisko zamknięte, wymiana siatek”.
- Rezerwacje do biletu: S1 — Orlik Husarska, wt 19:00–20:00, PIN np. `4821`, okno 18:50–20:05, ścieżka „Brama → Zaplecze”. S4 — sala, wt i czw 18:00–19:30 do końca semestru, 2 terminy zajęte przez szkołę. S3 — sala, sobota 10:00–11:30, konflikt z „Dniem otwartym 9:00–14:00”.
- Zdjęcia: placeholdery (gradient + ikona dyscypliny albo lokalne SVG), z jawnymi `width`/`height`.

## Kroki implementacji

1. **Setup.** Przeczytaj docs Next 16.5 (`node_modules/next/dist/docs/`) dla App Router, `next/font`, dynamicznych segmentów i `LayoutProps`/`PageProps`. `npx shadcn@latest init` (Tailwind 4, CSS variables, ścieżka `components/ui`), dodaj komponenty z listy. Ustaw `lang="pl"`, fonty, metadane. Jeśli CLI nie współpracuje z wersjami, utwórz `components.json` ręcznie i użyj `shadcn add`.
2. **Tokeny i rama.** `variants.css` z trzema wariantami (light/dark zdefiniowane świadomie), `PhoneFrame`, `_registry.ts`, indeks `/makiety` z siatką linków i przełącznikiem wariantu (wariant w URL).
3. **S1, rdzeń.** Ekrany `start`, `wyniki`, `ogloszenie`, `podsumowanie`, `bramka`, `rezerwacja-hold`, `bilet` — klikalne przejścia między nimi w obrębie wariantu (np. godzina w karcie → podsumowanie → bramka → bilet).
4. **Stany S2/S3.** `wyniki-puste`, `podsumowanie-zajety`, `rezerwacja-wygasla`, `rezerwacja-konflikt`, `moje-rezerwacje`.
5. **S4, seria.** `seria`, `bilet-seria`.
6. **Panel i symulator.** `panel-pulpit`, `panel-ustawienia`, `panel-rezerwacje`, `symulator`.
7. **Weryfikacja.** `npx tsc --noEmit`, `npm run lint`, `npm run build`. Zrzuty ekranu Playwright dla każdego wariantu × ekranu przy 360, 768, 1440 px do `docs/makiety-screenshots/` (lub scratchpad) — tak, żeby dało się przejrzeć wszystko bez klikania. Sprawdź brak poziomego scrolla przy 320/360 px.
8. **README sekcja.** Krótko w `docs/plan-makiety-design.md` (ten plik) dopisz „Jak oglądać”: `npm run dev` → `http://localhost:3000/makiety`.

Kolejność priorytetów: jeśli czasu brakuje, kroki 1–4 we wszystkich trzech wariantach mają pierwszeństwo przed 5–6.

## Ryzyka

- **Średnie** — shadcn CLI z Next 16.5 / React 19.3 / Tailwind 4.3: fallback ręczny `components.json`.
- **Średnie** — `Carousel` (embla) i `Drawer` (vaul) z React 19.3: sprawdzić peer deps; w razie problemu galeria jako przewijany poziomo `ScrollArea`, drawer jako `Sheet side="bottom"`.
- **Niskie** — granica „inspirowane Uberem”: żadnych logotypów, nazw, ikon marki ani fontu Uber Move.
- Mapa: w MVP wyników nie ma mapy; w makiecie stylizowana mapa SVG (`MockMap`) tylko jako element wizualny ekranu startowego, ogłoszenia i biletu.

## Kryteria akceptacji

- `/makiety` pokazuje siatkę 3 wariantów × wszystkich ekranów; każdy ekran otwiera się i wygląda poprawnie przy 360 px.
- Ścieżka S1 jest klikalna od startu do biletu w każdym wariancie.
- Wszystkie stany z tabeli (hold, wygasła, konflikt, pusty wynik, slot zajęty, seria) mają swój ekran.
- Komponenty UI pochodzą z shadcn tam, gdzie to możliwe; warianty różnią się tokenami, nie kopiami komponentów.
- `tsc`, `lint` i `build` przechodzą; zrzuty ekranu wygenerowane.

## Decyzje przyjęte domyślnie (do zmiany przez zespół)

- 3 warianty: `ride`, `night`, `miejski`.
- Panel CMS i symulator wchodzą do makiet, ale po portalu.
- Mapa jako statyczne SVG, bez zewnętrznego dostawcy map.

## Jak oglądać

Uruchom `npm run dev` i otwórz [indeks makiet](http://localhost:3000/makiety).
W indeksie wybierz ekran i wariant albo porównaj trzy wersje tego samego ekranu.
