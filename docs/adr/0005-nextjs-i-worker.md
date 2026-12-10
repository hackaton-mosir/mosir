# ADR 0005: Next.js i osobny worker zamiast NestJS

Status: przyjęta (10.12.2026)

## Kontekst

Pierwotna specyfikacja zakładała osobny backend NestJS, kolejkę i kilka usług. Na hackathon mamy jedną dobę i cztery osoby, a jury ocenia działające demo, jakość kodu i uruchomienie jedną komendą.

## Decyzja

- Jedna aplikacja Next.js 16 obsługuje portal, panel, dyspozytora, narzędzia `/dev` i API (`/api/v1/*`, route handlery korzystające z adapterów `src/server/*` i wspólnej osłony `src/server/http.ts`).
- Osobny proces `src/worker.ts` (uruchamiany przez `tsx`) co sekundę wykonuje zaległe zadania z tabeli `job`. Ten sam kod domeny co w web.
- Logika jest w modularnym monolicie `src/modules/*` z warstwami `domain/` (czyste funkcje), `app/` (przypadki użycia) i `index.ts` (publiczne API). Granice pilnuje dependency-cruiser.
- Pętla nie siedzi w `instrumentation.ts`, bo `next dev` przeładowuje serwer, a `next build` startuje dodatkowe procesy.

## Konsekwencje

- `docker compose up --build` stawia Postgresa, migrację z seedem, web i worker.
- Brak warstwy sieciowej między modułami: wywołania są funkcjami, a transakcja obejmuje cały przepływ.
- Wydzielenie usługi w przyszłości jest możliwe po granicy modułu: zdarzenia i zadania już przechodzą przez outbox.
