# Design system Ride

Pierwszy wariant „Sport po dzwonku”, dostępny w makiecie pod `/makiety/ride/start`. Interfejs prowadzi od znalezienia obiektu przez wybór terminu i płatność do biletu z PIN-em. Białe powierzchnie, prawie czarny tekst i mocne nagłówki porządkują ekran. Zieleń, błękit, bursztyn i czerwień przekazują stan. Zdjęcia i mapa mogą zachować naturalne kolory.

## Tokeny

Wartości pochodzą z selektora `[data-mk-variant="ride"]`. Komponenty korzystają z nazw semantycznych, takich jak `bg-primary`, `text-muted-foreground` i `border-border`. [Tokeny Ride](../app/makiety/variants.css) · [Mapowanie Tailwind i wartości bazowe](../app/globals.css)

| Token CSS | Wartość | Zastosowanie |
| --- | --- | --- |
| `--background`, `--card`, `--popover` | `oklch(1 0 0)` | Tło strony, karty i arkusze |
| `--foreground`, `--card-foreground`, `--popover-foreground` | `oklch(0.14 0 0)` | Tekst i ikony |
| `--primary` / `--primary-foreground` | `oklch(0.14 0 0)` / `oklch(1 0 0)` | Główna akcja i aktywny wybór |
| `--secondary` / `--secondary-foreground` | `oklch(0.955 0 0)` / `oklch(0.14 0 0)` | Skróty, pola wyszukiwania i akcje poboczne |
| `--muted` / `--muted-foreground` | `oklch(0.955 0 0)` / `oklch(0.44 0 0)` | Stonowane powierzchnie i tekst pomocniczy |
| `--accent` / `--accent-foreground` | `oklch(0.94 0 0)` / `oklch(0.14 0 0)` | Neutralny stan najechania lub wyróżnienia |
| `--border` / `--input` | `oklch(0.9 0 0)` / `oklch(0.63 0 0)` | Separatory i obrysy pól |
| `--ring` | `oklch(0.14 0 0)` | Fokus klawiatury |
| `--slot-free`, `--state-ok` | `oklch(0.48 0.14 150)` | Wolny termin, potwierdzenie płatności |
| `--slot-taken` | `oklch(0.52 0 0)` | Zajęty termin |
| `--slot-school` | `oklch(0.47 0.13 262)` | Zajęcia i blokady szkoły |
| `--state-hold` | `oklch(0.52 0.14 62)` | Czas na płatność i ostrzeżenia |
| `--state-conflict` | `oklch(0.53 0.21 27)` | Konflikt i alert krytyczny |
| `--destructive` | `oklch(0.577 0.245 27.325)` | Błąd pola i akcja anulowania. Dziedziczy wartość z motywu bazowego shadcn |
| `--radius` | `0.75rem` | Podstawowy promień 12 px. Skróty i przyciski ikon mogą mieć `rounded-full` |
| `--mk-shadow` | `0 1px 0 oklch(0 0 0 / 0.06)` | Delikatna krawędź karty |

Obrysy interaktywnych kontrolek używają `--input` (co najmniej 3:1 względem bieli i `--secondary`); `--border` pozostaje subtelnym separatorem. Bursztyn w produkcji jest ciemniejszy od oryginalnej makiety, aby tekst na powierzchni `/15` spełniał WCAG AA.

## Typografia i odstępy

| Rola | Ustawienie |
| --- | --- |
| Nagłówek startu | Archivo 800, 32 px w Ride |
| Nazwa obiektu | Archivo 800, ok. 30 px |
| Nagłówek sekcji | Archivo 800, 20 px, `text-xl` |
| Tytuł paska i karty | Archivo 800, 18 px, `text-lg` |
| Treść i pola | Geist, 16 px. CTA główne ma wagę 600 |
| Tekst pomocniczy | Geist, 14 px. Krótkie etykiety, metadane i ceny w slotach mogą mieć 12 px |
| PIN i licznik | Systemowy font monospace, cyfry tabelaryczne tam, gdzie wartości się zmieniają |

Nagłówki `.mk-heading` mają interlinię `1.05` i odstęp między literami `-0.03em`. Fonty ładuj przez `next/font` z zestawami `latin` i `latin-ext`. [Konfiguracja fontów](../app/layout.tsx) · [Styl nagłówków](../app/makiety/variants.css)

- Punktem wyjścia jest jedna kolumna przy 360 px z marginesami treści po 16 px. Sprawdź również 320 px i długie polskie nazwy.
- Stosuj 8 px między elementami siatki i skrótami, 12–16 px w obrębie karty oraz 24–32 px między sekcjami.
- Cele dotykowe mają co najmniej 44 × 44 px. Pole i akcja drugorzędna mają zwykle 44–52 px wysokości, a główne CTA, górny pasek i pozycja dolnej nawigacji 56 px.
- W produkcji dobierz szerokość treści do zadania. Formularz i bilet zachowują czytelną pojedynczą kolumnę. Panel operatora może wykorzystać szerszy ekran do pokazania tygodnia i szczegółów. Ramka 390 × 844 px należy do podglądu makiet. [Ramka telefonu](../components/mockups/phone-frame/PhoneFrame.tsx)

## Komponenty

| Komponent | Reguła implementacji |
| --- | --- |
| Przycisk | Użyj `Button` z shadcn/ui. Główna akcja ma prawie czarne wypełnienie, biały tekst i wysokość 56 px. Akcje dodatkowe mają wariant `outline`, `secondary` lub `ghost`. Zachowaj jedną dominującą akcję na ekran. [Klasy CTA](../components/mockups/ui.ts) · [Button](../components/ui/button.tsx) |
| Karta obiektu | Zdjęcie w proporcji około 390:120 w wynikach Ride, następnie nazwa, szkoła, odległość, cena „od” i do trzech dostępnych godzin. Nazwa i zdjęcie prowadzą do ogłoszenia. Kliknięcie godziny przekazuje obiekt i termin prosto do podsumowania. [ListingCard](../components/mockups/listing-card/ListingCard.tsx) |
| Wyszukiwanie i skróty | Na starcie umieść stylizowaną mapę nad jasnym panelem z zapytaniem, lokalizacją, czasem i dużym przyciskiem „Szukaj wolnych terminów”. Skróty mają 44 px wysokości i przewijają się poziomo w obrębie sekcji. [StartScreen](../components/mockups/screens/StartScreen.tsx) · [SearchPanel](../components/mockups/search/SearchPanel.tsx) |
| Pasek dni i siatka godzin | Pasek ma siedem dni i strzałki. Kafelki godzin w trzech kolumnach mają po 64 px wysokości i 8 px odstępu. Wybrane sąsiednie sloty aktualizują przedział i sumę w CTA. [DayStrip](../components/mockups/day-strip/DayStrip.tsx) · [SlotGrid](../components/mockups/slot-grid/SlotGrid.tsx) |
| Górny i dolny pasek | Górny pasek pokazuje tytuł i powrót. Dolna nawigacja portalu zawiera „Odkrywaj”, „Szukaj” i „Rezerwacje”. Na ekranie wyboru lub zakupu rolę dolnego paska przejmuje `StickyCta`. Uwzględnij bezpieczny obszar urządzenia i zostaw miejsce na ostatnie pole lub wiersz. [AppBar](../components/mockups/app-bar/AppBar.tsx) · [BottomNav](../components/mockups/bottom-nav/BottomNav.tsx) · [StickyCta](../components/mockups/sticky-cta/StickyCta.tsx) |
| Dolny arkusz | `Drawer` obsługuje podpowiedzi, filtry, zakres dat i potwierdzanie anulowania. Tytuł określa zadanie. Przy dłuższej treści przewija się środek, a akcje pozostają w stopce. Kwotę zwrotu pokaż przed potwierdzeniem. [Filtry](../components/mockups/filters/FiltersDrawer.tsx) · [Anulowanie](../components/mockups/ticket/CancelDrawer.tsx) |
| Formularz | Używaj `Label`, `Input` i `Checkbox`. Błąd podaj tekstem przy właściwym polu i połącz z nim przez `aria-describedby`. Zachowaj wartości po błędzie. Placeholder służy jako przykład wartości. [Formularz rezerwacji](../components/mockups/booking/ContactForm.tsx) |
| Bilet | Kolejność to status, obiekt i adres, termin, PIN z oknem ważności, kwota i instrukcja wejścia. PIN ma czarne obramowania, cyfry 36 px i pola ok. 60 × 72 px w makiecie Ride. Na wąskim ekranie dopasuj pola do długości kodu. [Ticket](../components/mockups/ticket/Ticket.tsx) · [PinDisplay](../components/mockups/ticket/PinDisplay.tsx) |
| Panel CMS i symulator | Zachowaj typografię, tokeny i stany portalu. Pulpit pokazuje liczby, gotowość obiektów i zdarzenia. W kalendarzu mobilnym pokaż wybrany dzień i pasek tygodnia, a szczegóły otwieraj w `Sheet`. [PanelShell](../components/mockups/panel/PanelShell.tsx) · [WeekView](../components/mockups/week-view/WeekView.tsx) |

## Stany i komunikaty

| Stan | Wzorzec Ride |
| --- | --- |
| Wolny | Delikatna zielona powierzchnia `bg-slot-free/10`, godzina w głównym kolorze tekstu, cena w zieleni. Kafelek jest przyciskiem. |
| Wybrany | Prawie czarne wypełnienie, białe dane, ikona zaznaczenia i `aria-pressed="true"`. Cena i zakres na pasku wynikają z wyboru. |
| Zajęty, szkolny, zamknięty lub przeszły | Czytelna godzina i powód. Zajęty slot ma przekreślenie, szkolny błękitną powierzchnię, zamknięty szarą, a „Za późno” obrys przerywany i ikonę zegara. Zablokowane kafelki nie są przyciskami. |
| Oczekiwanie na płatność | Bursztynowa plakietka, licznik `mm:ss`, pasek postępu i akcja „Zapłać”. Po wygaśnięciu pokaż „Termin wrócił do puli” i propozycje terminów. |
| Konflikt lub błąd | Podaj przyczynę i dostępną akcję. Przy kolizji z blokadą szkoły pokaż propozycje przeniesienia wraz z kwotą zwrotu. |
| Sukces | Zielona ikona i etykieta „Opłacona”. Kolejnym krokiem jest odczytanie PIN-u i instrukcji wejścia. |
| Pusto i ładowanie | Dla pustej listy powiedz, czego zabrakło, i daj akcję „Poluzuj filtry”. Podczas ładowania użyj `Skeleton` o wymiarach docelowej treści. |

Interfejs mówi po polsku i opisuje skutek działania. Stosuj „Rezerwuj · 120 zł”, „Działa 18:50–20:05” i „wt 15 gru, 19:00–20:00”. Daty i godziny formatuj w `Europe/Warsaw`, ceny i odległości w formacie polskim. [Formatowanie w repozytorium](../lib/format.ts)

## Przeniesienie do aplikacji

1. Ustaw tokeny Ride w layoucie aplikacji. Jeśli Ride będzie wspólnym motywem produktu, przenieś wartości do `:root`. Zachowaj mapowanie `@theme inline`, żeby komponenty shadcn/ui i klasy Tailwinda czytały te same tokeny. Umieść kontener portali arkuszy i list wyboru w zasięgu motywu.
2. Przenieś `AppBar`, `BottomNav`, `StickyCta`, karty, siatkę slotów i bilet. W produkcyjnych ekranach podaj im rzeczywiste adresy akcji oraz dane zgodne z kontraktami aplikacji. Zacznij od ścieżki start → wyniki → termin → podsumowanie → płatność → bilet.
3. Porównaj ścieżkę z wariantem Ride przy 360 px, wykonaj test przepełnienia przy 320 px i sprawdź układ przy 768 oraz 1440 px. Sprawdź osobno widok z klawiaturą ekranową, długie nazwy i przyklejony CTA. Poziome przewijanie powinno dotyczyć lokalnych pasków i karuzel.
4. Sprawdź obsługę klawiaturą, widoczny fokus, zamykanie arkuszy klawiszem Esc i powrót fokusu do przycisku otwierającego. Ikony samodzielnych przycisków wymagają nazw dostępnych. Etykieta i ikona powinny przekazywać to samo znaczenie co kolor. Sprawdź kontrast WCAG AA na końcowych parach tekst–tło, zwłaszcza w stanach z przezroczystością i na obrysach kontrolek. Zachowaj obsługę `prefers-reduced-motion`.

[Plan makiet i wykaz ekranów](./plan-makiety-design.md)
