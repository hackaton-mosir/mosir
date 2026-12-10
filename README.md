# Sport po dzwonku

Portal rezerwacji szkolnych obiektów sportowych MOSiR Lublin, oparty na Next.js 16.5 i design systemie Ride.

```bash
npm ci
npm run dev
```

Otwórz http://localhost:3000. Ścieżka rezerwacji: `/` → `/szukaj` → `/o/orlik-husarska` → `/o/[slug]/rezerwuj?start=…&slots=1` → `/bramka/[token]` → `/r/[token]`. `/moje-rezerwacje` pokazuje formularz odzyskania linków (wysyłka e-mail jest wyłączona). Makiety: `/makiety/ride/start`.

Dane demonstracyjne obejmują 15–21 grudnia 2026. Rezerwacje są przechowywane w pamięci jednego procesu; restart serwera resetuje dane. Płatności są symulatorem. Baza z transakcjami, prawdziwa bramka, wysyłka e-mail i anulowanie/zwroty wymagają osobnych adapterów. Kontrakt danych i ograniczenia: [fundament portalu](docs/portal-foundation.md).

| Adres | Stan |
| --- | --- |
| `/r/k7Q2-4821` | Opłacona, PIN 4821 |
| `/r/h8L4-1200` | Hold przez 15 minut od startu procesu |
| `/r/e2X6-0000` | Wygasła |
| `/r/m3P9-1177` | Konflikt ze szkołą |
| `/r/c5N1-0000` | Anulowana |

## Testy

```bash
npm test
npx tsc --noEmit
npm run lint
npm run build
npx playwright install chromium # jednorazowo
npm run test:e2e               # przy uruchomionym npm run dev
# inny serwer: BASE_URL=http://localhost:3120 npm run test:e2e
```

Smoke test używa klawiatury w S1: wyszukanie → termin → walidacja → rezerwacja → płatność → bilet z PIN-em. S2-lite sprawdza odrzucenie drugiej próby na ten sam slot (`slot_taken`) oraz działający licznik holda. Każde uruchomienie zajmuje jeden termin; restart serwera odtwarza pulę. Pełne wygaśnięcie po 15 minutach i reguły biznesowe sprawdzają testy jednostkowe.
