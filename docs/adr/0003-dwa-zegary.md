# ADR 0003: Dwa zegary — biznesowy i ścienny

Status: przyjęta (10.12.2026)

## Kontekst

Demo musi pokazać 15-minutowy hold, okno PIN-u i gaszenie światła o 21:05 w kilka minut. Jednocześnie podpisy webhooków, sesje i ponowienia zadań muszą działać w prawdziwym czasie.

## Decyzja

- **Zegar biznesowy** (`ctx.now`, `clock.now()`) to czas systemowy plus przesunięcie z tabeli `engine_clock`, tylko przy `DEV_MODULES=1`. Używają go holdy, sloty, okna kodów, budziki, bramka testowa i zamki symulatora.
- **Zegar ścienny** (`Date.now()`) służy podpisom webhooków (okno ±300 s), ciasteczkom sesji, limitom zapytań i ponowieniom zadań (`retry_after`).
- `ctx.now` jest ustalany raz na transakcję. `advance(minutes)` nie skacze od razu do celu, tylko wykonuje zaległe zadania po kolei z `ctx.now = run_at`. Zegara nie da się cofnąć; do powrotu służy reset demo.
- ESLint zabrania `Date.now()` i `new Date()` bez argumentów w logice backendu; wyjątki obejmują rdzeń, adaptery podpisów, UI, skrypty i testy. Testy działają w strefie `Pacific/Kiritimati`, żeby wyłapać niejawne użycie strefy procesu.

## Konsekwencje

- Przewinięcie zegara o godzinę nie unieważnia podpisów ani sesji, a dziennik ma realistyczne czasy („światło wyłączone 21:05”).
- Przeglądarka nie zna zegara biznesowego: odpowiedzi JSON API mają `serverNow`, a licznik holda liczy przesunięcie względem niego i przy zerze pyta serwer o stan.
- Kursory czasowe (feed dyspozytora) muszą używać tego samego zegara co filtr po stronie serwera; pomyłka w tym miejscu jest opisana w [rejestrze błędów AI](../ai-bledy.md) (#3).
