# Plan implementacji MVP

Dokument rozwija `docs/krytyka-architektury.md` do poziomu, z którego da się pisać kod: struktura plików, tabele i constrainty, sygnatury modułów, przepływy krok po kroku z kolejnością operacji w transakcji, problemy, na które trafimy, i sposób ich rozwiązania. Przyjmuje trzy decyzje z krytyki jako domyślne: tylko Next.js plus worker, YAML sprawdzany zod-em zamiast CEL, osobne role dyrektora szkoły i operatora MOSiR. Jeśli zespół którąś odrzuci, w sekcji 20 jest lista sekcji do zmiany.

Fakty o Next.js 16.5 sprawdziliśmy w `node_modules/next/dist/docs/`. Wersje bibliotek pochodzą z `npm view` z 10.12.2026. Plan uwzględnia makiety z `feat/makiety-design` (shadcn/ui w `components/`, `lib/format.ts`, `app/makiety`).

## Spis treści

1. Stack i wersje
2. Procesy i uruchomienie
3. Struktura repozytorium i granice
4. Rdzeń: kontekst, transakcje, zdarzenia, zegar, zadania
5. Czas i strefy
6. Model danych
7. Kalendarz
8. Cennik
9. Rezerwacje
10. Płatności i testowa bramka
11. Dostęp, PIN i symulator zamków
12. Dyspozytor (etap 2)
13. Powiadomienia
14. Plan obiektu i ustawienia
15. Warstwa HTTP w Next.js
16. Front
17. Seed, reset i skróty demo
18. Testy, CI, jakość
19. Katalog problemów i rozwiązań
20. Kolejność pracy i podział
21. Założenia do sprawdzenia

---

## 1. Stack i wersje

| Warstwa | Wybór | Wersja | Dlaczego |
| --- | --- | --- | --- |
| Runtime | Node.js | **≥ 22.13** albo 24 LTS | ESLint 10 wymaga `^22.13`. Na obecnym 22.12 `npm ci` pokazuje `EBADENGINE`. Dopisać `engines` w `package.json` i plik `.nvmrc` |
| Web i API | Next.js (już w repo) | 16.5.1 | Portal, panel, dyspozytor, strony dev i route handlery w jednej aplikacji |
| UI | React, Tailwind, shadcn/ui (już w repo) | 19.3.1, 4.3.3 | Komponenty z makiet w `components/` |
| Baza | PostgreSQL z `btree_gist` | 16 | `EXCLUDE` z operatorami `=` i `<>` na zwykłych kolumnach |
| Dostęp do bazy | Drizzle ORM z `pg` | drizzle-orm 0.45, drizzle-kit 0.31, pg 8.23 | Schemat w TS, transakcje z jawnym `tx`, surowy SQL tam, gdzie trzeba, błędy Postgresa dostępne wprost. Prisma ma obecnie w `latest` wersję 8 RC i nie obsługuje `tstzrange` |
| Walidacja | zod | 4.6 | Kontrakty API, plan obiektu, ustawienia, zmienne środowiskowe |
| Plan | `yaml` | 2.9 | `parseDocument` z `LineCounter` daje numery linii dla błędów |
| Czas | `date-fns` (już w repo) i `@date-fns/tz` | 4.x, 1.5 | `date-fns` przyszło z makietami, więc dokładamy tylko `TZDate` do stref zamiast drugiej biblioteki. Używane tylko w `src/core/time.ts` i `lib/format.ts` |
| Worker | `tsx` | 4.23 | Uruchamia `src/worker.ts` bez builda, obsługuje aliasy `@/` z `tsconfig` |
| Testy | Vitest (już w repo), `@playwright/test` | 3.2, 1.65 | Jednostkowe, integracyjne z bazą, E2E S1. W repo jest paczka `playwright`, a do testów potrzebny jest runner `@playwright/test` |
| Granice | dependency-cruiser | 18.9 | Zasady importów sprawdzane w CI |
| Pomocnicze | `concurrently`, `server-only` | — | Wspólne uruchomienie web i workera na Windows, ochrona modułów serwerowych |

**Czego nie bierzemy:** NestJS, pnpm workspaces, CEL, Monaco, Testcontainers, Mailpit, Redis, broker. Uzasadnienie jest w `docs/krytyka-architektury.md`.

### Porządki w zależnościach po makietach

- `shadcn` (CLI) jest w `dependencies`. Przenieść do `devDependencies`, bo nie jest potrzebny w runtime.
- `playwright` zamienić na `@playwright/test`, jeśli zdążymy z E2E.
- Dodać: `drizzle-orm`, `pg`, `zod`, `yaml`, `@date-fns/tz` (runtime) oraz `drizzle-kit`, `@types/pg`, `tsx`, `concurrently`, `dependency-cruiser` (dev).

## 2. Procesy i uruchomienie

```
┌──────────────┐  HTTP   ┌───────────────────────────┐        ┌──────────────┐
│ przeglądarka │ ──────► │ web: next start (:3000)   │ ─────► │ postgres:16  │
└──────────────┘         │  strony, /api/v1/*, /dev  │        │  (:5432)     │
                         └───────────────────────────┘        └──────▲───────┘
                         ┌───────────────────────────┐               │
                         │ worker: tsx src/worker.ts │ ──────────────┘
                         │  zadania, outbox, zamki   │
                         └───────────────────────────┘
```

- **web** obsługuje wszystkie żądania. Przy `POST /api/v1/dev/clock/advance` sam od razu odpala zaległe zadania, więc demo nie zależy od workera.
- **worker** to pętla co 1 s: zaległe zadania (budziki, maile, komendy do zamków, zwroty), a potem uśpienie. Ten sam kod domeny co web.

### Dlaczego worker nie siedzi w `instrumentation.ts`

`register()` uruchamia się raz na instancję serwera, ale w trybie dev serwer potrafi się przeładować, a przy `next build` startują dodatkowe procesy. Pętla w `instrumentation.ts` dałaby połączenia z bazą podczas builda i podwójne pętle w dev. Osobny proces jest przewidywalny, a dzięki `FOR UPDATE SKIP LOCKED` dwie pętle i tak nie przetworzą jednego zadania dwa razy.

### Skrypty `package.json`

| Skrypt | Co robi |
| --- | --- |
| `dev` | `concurrently -n web,worker "next dev" "tsx watch src/worker.ts"`. Na Windows nie da się użyć `&`, stąd `concurrently` |
| `db:migrate` | `drizzle-kit migrate` |
| `db:seed` | `tsx src/db/seed/index.ts` |
| `db:reset` | migracje od zera i seed (lokalnie, nie w produkcji) |
| `typecheck` | `next typegen && tsc --noEmit`. Typy `RouteContext` generuje Next, bez `typegen` CI się wyłoży |
| `lint`, `deps` | `eslint .`, `depcruise src app` |
| `test`, `test:int`, `test:e2e` | Vitest (unit), Vitest (z bazą), Playwright |

### Docker Compose (jedna komenda dla jury)

| Usługa | Obraz i komenda | Zależy od |
| --- | --- | --- |
| `postgres` | `postgres:16-alpine`, healthcheck `pg_isready` | — |
| `migrate` | obraz aplikacji, `npm run db:migrate && npm run db:seed` | `postgres` healthy |
| `web` | obraz aplikacji, `next start` | `migrate` z `service_completed_successfully` |
| `worker` | obraz aplikacji, `tsx src/worker.ts` | `migrate` z `service_completed_successfully` |

`docker compose up` stawia całość z danymi demo. Zmienne dev (`DEV_MODULES=1`, sekrety demo) są w `docker-compose.yml` i opisane jako demo-only. `.env.example` zawiera tylko placeholdery.

### Zmienne środowiskowe

Parsowane zod-em w `src/core/env.ts` przy starcie. Brak sekretu przerywa start, zamiast wybuchnąć przy pierwszym webhooku.

| Zmienna | Do czego |
| --- | --- |
| `DATABASE_URL` | Połączenie z bazą |
| `APP_URL` | Adres, pod który testowa bramka wysyła webhook i wraca przeglądarka |
| `DEV_MODULES` | `1` włącza zegar, reset, testową bramkę, symulator, skrzynkę, logowanie z listy |
| `SESSION_SECRET` | Podpis ciasteczka sesji panelu |
| `PIN_SECRET_V1` | Wyliczanie PIN-ów (`key_version = 1`) |
| `PIN_LOOKUP_SECRET` | Odcisk PIN-u do wykrywania kolizji bez trzymania PIN-u |
| `TOKEN_PEPPER` | Dodatek do skrótu tokenów zarządzania |
| `MOCK_GATEWAY_SECRET` | HMAC webhooków testowej bramki |

## 3. Struktura repozytorium i granice

```
app/                                   # tylko routing i UI, zero logiki domeny
  (portal)/page.tsx                    # lista obiektów, „wolne dziś wieczorem”
  (portal)/o/[slug]/page.tsx           # profil obiektu, kalendarz, tryb „co tydzień”
  (portal)/o/[slug]/rezerwuj/page.tsx
  (portal)/r/[token]/page.tsx          # status, licznik, bilet, konflikt
  panel/logowanie/page.tsx
  panel/page.tsx
  panel/obiekty/[id]/ustawienia/page.tsx
  panel/obiekty/[id]/rezerwacje/page.tsx
  panel/obiekty/[id]/zdarzenia/page.tsx
  dyspozytor/page.tsx                  # etap 2
  dev/page.tsx                         # zegar, reset, skróty scenariuszy
  dev/bramka/[sessionId]/page.tsx
  dev/symulator/page.tsx
  dev/poczta/page.tsx
  api/v1/**/route.ts                   # cienkie adaptery (sekcja 15)
  makiety/                             # makiety z feat/makiety-design, zostają jako materiał projektowy
components/
  ui/                                  # shadcn/ui (generowane, nie edytujemy ręcznie)
  mockups/                             # komponenty z makiet; przy podłączaniu danych przenosimy do
  portal/, panel/, dispatch/, dev/     #   katalogów według obszaru i zastępujemy dane z lib/mock danymi z API
lib/
  format.ts                            # daty i ceny, zawsze pl-PL i Europe/Warsaw (już jest)
  utils.ts                             # cn() dla klas Tailwind
proxy.ts                               # blokada /dev i /api/v1/dev bez DEV_MODULES
src/
  contracts/                           # zod: żądania, odpowiedzi, kody błędów, mapa zdarzeń
  core/
    env.ts  db.ts  ctx.ts  clock.ts  time.ts  ids.ts  errors.ts
    events.ts                          # emit, rejestr handlerów, event_log
    jobs.ts                            # tabela job: budziki i outbox w jednym
    locks.ts                           # advisory locks z porządkiem kluczy
    logger.ts                          # JSON, maskowanie e-maili, correlation_id
  modules/
    calendar/  { index.ts, domain/, app/, db.ts }
    pricing/   { index.ts, domain/ }
    booking/   { index.ts, domain/, app/, db.ts }
    payments/  { index.ts, app/, db.ts, provider.ts, providers/mock/ }
    access/    { index.ts, domain/, app/, db.ts, driver.ts, drivers/sim/ }
    dispatch/  { index.ts, app/, db.ts }                    # etap 2
    notify/    { index.ts, templates/, app/, transport.ts }
    plans/     { index.ts, load.ts, merge.ts, schema.ts, lines.ts }
    settings/  { index.ts, types/, app/, db.ts }
  composition.ts                       # podpięcie handlerów zdarzeń i zadań, wybór sterowników
  server/                              # DAL dla stron (import 'server-only'), auth panelu
  db/
    schema/                            # schemat Drizzle, jeden plik na moduł
    migrations/                        # wygenerowane + ręczne SQL (EXCLUDE, rozszerzenia)
    seed/
  worker.ts
plans/
  templates/orlik-samoobslugowy.yaml
  templates/sala-z-obsluga.yaml
  demo/*.yaml
```

### Warstwy wewnątrz modułu

| Katalog | Zawartość | Wolno |
| --- | --- | --- |
| `domain/` | Czyste funkcje: maszyny stanów, wycena, siatka slotów, rozwijanie serii, PIN | Tylko `src/core/time.ts`, `src/contracts`. Zero bazy, zero `Ctx` |
| `app/` | Use case'y: `hold`, `confirm`, `expire`. Biorą `Ctx`, czytają i piszą przez `db.ts`, wołają `domain/` | `src/core`, publiczne `index.ts` modułów niżej w grafie |
| `db.ts` | Zapytania do własnych tabel | `src/core/db.ts`, schemat własnych tabel |
| `index.ts` | Publiczne API modułu: use case'y, zapytania, handlery do podpięcia | — |

### Graf zależności modułów (bez cykli)

```
pricing   calendar   settings   plans
    ▲        ▲          ▲         ▲
    └──── booking ──────┴─────────┘
              ▲
   payments   access (nie importują booking — reagują na zdarzenia)
       ▲         ▲
       └── notify, dispatch (czytają publiczne zapytania booking/access)
```

- `access` odczytuje publiczne API `settings` przy tworzeniu grantu, aby zapamiętać długość PIN-u; późniejsze odczyty biletu i wgrywanie kodu korzystają wyłącznie z grantu.
- Ruch „w górę” (np. kalendarz wykrył konflikt, a reagują rezerwacje) idzie przez zdarzenia podpięte w `composition.ts`.
- **Krok potwierdzenia** to port: `booking` definiuje interfejs `ConfirmationStep`, a `payments` go implementuje i jest wstrzykiwany w `composition.ts`. Rezerwacje nie importują płatności, a płatności nie importują rezerwacji.

### Reguły dependency-cruiser (CI)

1. `src/core` nie importuje `src/modules`, `src/server`, `app`.
2. `src/modules/X/**` importuje z innego modułu tylko `src/modules/Y/index.ts`, i tylko zgodnie z grafem wyżej.
3. `domain/` nie importuje `db.ts`, `app/`, `src/core/db.ts`, `drizzle-orm`, `pg`.
4. `components/**` i `lib/**` importują tylko `src/contracts`, `components`, `lib` i paczki UI. Nigdy `src/core`, `src/modules`, `src/server`. Większość komponentów z makiet ma `'use client'`, więc to zabezpiecza przed wciągnięciem kodu serwera do przeglądarki.
5. `app/**` nie importuje `src/modules/**/db.ts` ani `domain/` bezpośrednio, tylko `src/server` albo `index.ts`.
6. `no-circular` w całym `src`.

### Pułapka `server-only`

Paczka `server-only` rzuca błąd przy imporcie poza warunkiem `react-server`. Worker (`tsx`) i Vitest tego warunku nie mają. **Zasada:** `import 'server-only'` tylko w `src/server/**`. Przed wciągnięciem modułów domeny do przeglądarki chroni reguła 4, a nie ta paczka.

## 4. Rdzeń: kontekst, transakcje, zdarzenia, zegar, zadania

### Kontekst wykonania

```ts
type Ctx = {
  tx: Tx;                       // transakcja Drizzle, jedyna droga do bazy w use case'ach
  now: Instant;                 // czas biznesowy, pobrany RAZ na początku żądania lub zadania
  actor: Actor;                 // { kind: 'customer' | 'staff' | 'system' | 'device', id? }
  correlationId: string;
  causationId?: string;
  emit<K extends EventType>(type: K, payload: EventPayload<K>, opts?: { facilityId?: string; subjectId?: string }): Promise<void>;
  schedule(job: NewJob): Promise<void>;
  cancelJobs(dedupePrefix: string): Promise<void>;
};

function withCtx<T>(base: CtxBase, fn: (ctx: Ctx) => Promise<T>): Promise<T>; // BEGIN … COMMIT
```

- `Ctx` jest przekazywany jawnie, bez `AsyncLocalStorage`. Łatwo pokazać, gdzie jest transakcja, a AI rzadziej to psuje.
- `ctx.now` jest stały w całej transakcji. Dwa odczyty zegara w jednym przepływie nie dadzą różnych wyników.
- Izolacja `READ COMMITTED`. Poprawność zapewniają advisory locki, compare-and-set i constrainty, a nie `SERIALIZABLE`. Brak pętli ponowień przy błędach serializacji.

### Zdarzenia: synchronicznie w transakcji

`ctx.emit` robi trzy rzeczy, wszystkie w bieżącej transakcji:

1. `INSERT INTO event_log` (typ, payload, `facility_id`, `subject_id`, `correlation_id`, `causation_id`, `occurred_at = ctx.now`).
2. Wywołuje po kolei handlery zarejestrowane w `composition.ts` dla tego typu, z kontekstem potomnym (`causationId` = id tego zdarzenia).
3. Pilnuje limitu głębokości 8. Przekroczenie oznacza pętlę zdarzeń, rzuca błąd i wycofuje transakcję.

**Zasada handlerów:** tylko baza, zero sieci. Wszystko zewnętrzne (mail, komenda do zamka, zwrot w bramce) to `ctx.schedule()`, czyli wiersz w `job` zapisany w tej samej transakcji. Przetwarza go worker po commicie.

Co to daje:
- **Atomowość.** Płatność, potwierdzenie, grant i zadanie wysłania biletu zapisują się razem albo wcale. Nie ma stanu „zapłacone, a kodu brak”.
- **Odporność na restart.** Nic nie wisi w pamięci.
- **Ścieżkę skalowania.** `event_log` i `job` są outboxem. Broker dochodzi za tym samym interfejsem.

Mapa zdarzeń jest w `src/contracts/events.ts`, więc `emit('reservation.held', payload)` sprawdza typ payloadu w czasie kompilacji.

### Zadania: budziki i outbox w jednej tabeli

| Kolumna | Znaczenie |
| --- | --- |
| `type` | np. `booking.hold_expired`, `notify.send`, `access.reconcile_device`, `payments.refund`, `calendar.extend_horizon` |
| `payload` | JSON z identyfikatorami, bez e-maili i PIN-ów |
| `run_at` | Czas biznesowy. Outbox: `ctx.now`. Budzik: przyszłość |
| `status` | `pending`, `done`, `failed`, `cancelled` |
| `attempts`, `last_error`, `retry_after` | Ponowienia z rosnącym odstępem: 5 s, 30 s, 2 min, 10 min, potem `failed` i zdarzenie `job.failed`. `retry_after` jest w czasie **ściennym** (niżej) |
| `dedupe_key` | Unikalny częściowy indeks `WHERE status = 'pending'`. np. `hold:<reservationId>`, `reconcile:<deviceId>` |

Pętla przetwarzania (web przy przewinięciu zegara, worker co 1 s):

```sql
-- w osobnej transakcji na każde zadanie
SELECT * FROM job
WHERE status = 'pending' AND run_at <= $now
  AND (retry_after IS NULL OR retry_after <= $wall_now)
ORDER BY run_at, id
LIMIT 1
FOR UPDATE SKIP LOCKED;
-- handler(ctx z now = …), potem UPDATE status = 'done'
```

- Błąd handlera wycofuje jego transakcję, a w **osobnej** transakcji zapisuje `attempts + 1` i `retry_after`. Zadanie, które zawsze wybucha, nie blokuje kolejki.
- `run_at` (kiedy zadanie ma się wykonać w świecie biznesowym) i `retry_after` (kiedy wolno ponowić po błędzie) to dwie różne kolumny. Ponowienia liczymy od **czasu ściennego**, bo inaczej przewinięcie zegara o tydzień „ponowiłoby” wszystkie błędne zadania naraz, a zamek offline dostałby serię komend w jednej sekundzie.

### Dwa zegary

| Zegar | Źródło | Do czego |
| --- | --- | --- |
| **Biznesowy** (`ctx.now`) | Czas systemowy plus przesunięcie z tabeli `engine_clock` (tylko przy `DEV_MODULES=1`; inaczej zawsze czas systemowy) | Holdy, okna kodów, sloty, budziki, symulowany świat: bramka i zamki |
| **Ścienny** (`Date.now()`) | System | Podpisy webhooków (okno ±5 min), ważność ciasteczek, limity zapytań, ponowienia zadań |

Gdyby podpis webhooka sprawdzać czasem biznesowym, przewinięcie zegara o dzień unieważniłoby każdy webhook. Gdyby holdy liczyć czasem ściennym, S2 trwałoby 15 minut na scenie. To rozróżnienie musi być w kodzie od pierwszego dnia: `Date.now()` poza `clock.ts`, `logger.ts`, `jobs.ts`, weryfikacją podpisów i komponentami klienckimi blokuje reguła ESLint `no-restricted-syntax` (sekcja 18).

### Przewijanie zegara

`advance(minutes)` **nie** ustawia od razu zegara na cel. Kroczy po zadaniach:

```
cel = teraz + minutes
pętla:
  zadanie = najwcześniejsze pending z run_at <= cel
  jeśli brak → przerwij
  ustaw zegar na zadanie.run_at, przetwórz zadanie (ctx.now = run_at)
ustaw zegar na cel
```

Dzięki temu dziennik ma realistyczne czasy („światło zgaszone 21:05”, a nie „o 9:00 następnego dnia”), a łańcuchy (wygaśnięcie, potem mail) wykonują się w kolejności. Cofanie zegara jest zabronione (422). Reset demo to reseed (sekcja 17).

### Advisory locki

```ts
lockKeys(ctx, ['resource:'+id1, 'resource:'+id2, 'email:'+hash]) // pg_advisory_xact_lock, klucze posortowane
```

Klucze zawsze sortujemy, żeby dwie transakcje nie zablokowały się nawzajem. Lock jest zwalniany przy końcu transakcji. To nie zastępuje `EXCLUDE`. Lock ustala kolejność i daje czytelne błędy, a constraint jest ostateczną gwarancją.

### Błędy

```ts
class DomainError extends Error { code: ErrorCode; status: 400|401|403|404|409|410|422|429; details?: unknown }
```

`ErrorCode` to unia w `src/contracts/errors.ts`, wspólna z frontem, który z niej buduje polskie komunikaty. Nieznany błąd daje 500 z `errorId` i wpisem w logu, bez szczegółów technicznych w odpowiedzi.

Postgres przez Drizzle: błąd zapytania jest opakowany (oryginał w `cause`). Pomocnik `pgCode(e)` przechodzi łańcuch `cause` i zwraca `code` oraz `constraint`. Mapowanie: `23P01` (exclusion) na 409 `slot_taken`, `23505` (unique) zależnie od constraintu.

## 5. Czas i strefy

- W bazie wszystko jest `timestamptz` (UTC). W API daty to ISO 8601 z `Z`. Formatowanie do strefy robi front.
- Reguły planu (godziny operatora, warstwa szkoły, cennik) są w **czasie lokalnym obiektu**. Konwersja odbywa się wyłącznie w `src/core/time.ts` (`TZDate` z `@date-fns/tz`):

```ts
type Instant = Date;                          // zawsze UTC
type LocalDate = string;                      // '2026-12-15'
type LocalTime = string;                      // '19:00'
localToInstant(date: LocalDate, time: LocalTime, zone: string): Instant
instantToLocal(i: Instant, zone: string): { date: LocalDate; time: LocalTime; weekday: 1..7 }
eachLocalDay(from: LocalDate, to: LocalDate): LocalDate[]
addLocalDays(date: LocalDate, n: number): LocalDate
```

### Zmiana czasu

| Przypadek | Co się dzieje | Rozwiązanie |
| --- | --- | --- |
| Seria wt 18:00 przez 28.03.2027 | 18:00 lokalnie to raz 17:00 UTC, raz 16:00 UTC | Rozwijamy serię w czasie lokalnym i każdy termin konwertujemy osobno. Nigdy „start + 7 × 24 h” |
| Godzina nieistniejąca (28.03, 02:00–03:00) | Biblioteka przesuwa ją do przodu albo do tyłu, zależnie od implementacji | Walidator planu odrzuca godziny operatora i szkoły w przedziale 02:00–03:00 (`not_allowed_dst_window`). Obiekty sportowe i tak wtedy nie działają |
| Godzina podwójna (31.10, 02:00–03:00) | Niejednoznaczna | Jak wyżej |
| Okno dnia w pętli dni | `+ 24 h` w dniu zmiany czasu daje złą datę | `eachLocalDay` iteruje po datach lokalnych, nie po milisekundach |

### Testy z dziwną strefą

Vitest ustawia `TZ=Pacific/Kiritimati` (UTC+14) w `test.env`. Każde niejawne użycie strefy lokalnej procesu (`new Date('2026-12-15')`, `getHours()`) od razu wysypie testy, zamiast wybuchnąć dopiero na komputerze z inną strefą. Dodatkowo reguła ESLint zabrania `getHours`, `setHours`, `getDay` i pokrewnych poza `src/core/time.ts` i `lib/format.ts`.

## 6. Model danych

Konwencje: `id uuid` (generowany w aplikacji, `crypto.randomUUID()`), kwoty jako `integer` w groszach, czasy jako `timestamptz`, statusy jako `text` z `CHECK` (łatwiej migrować niż enumy Postgresa), `created_at` wszędzie. Każda tabela ma jednego właściciela, który jako jedyny do niej pisze.

### Rdzeń, szkoły, obiekty

| Tabela | Kolumny | Ograniczenia | Właściciel |
| --- | --- | --- | --- |
| `engine_clock` | `id = 1`, `offset_ms bigint` | jeden wiersz | core |
| `job` | patrz sekcja 4 | `UNIQUE (dedupe_key) WHERE status = 'pending'`; indeks `(status, run_at)` | core |
| `event_log` | `id bigserial`, `type`, `payload jsonb`, `facility_id`, `subject_id`, `occurred_at`, `recorded_at`, `correlation_id`, `causation_id` | indeksy `(facility_id, occurred_at)`, `(subject_id, type, occurred_at)` | core |
| `school` | `id`, `name`, `slug`, `address` | `slug` unikalny | core |
| `staff_user` | `id`, `email`, `name`, `role` (`operator`, `school_admin`), `school_id` | `school_admin` wymaga `school_id` (`CHECK`) | core |
| `facility` | `id`, `school_id`, `slug`, `name`, `type`, `address`, `lat`, `lng`, `timezone`, `description`, `photo_path`, `amenities text[]`, `current_plan_version_id` | `slug` unikalny | core |
| `resource` | `id`, `facility_id`, `name` (`boisko`, `tor-1`), `capacity_label` | `(facility_id, name)` unikalne | core |
| `plan_version` | `id`, `facility_id`, `number`, `yaml`, `compiled jsonb`, `status`, `created_by`, `published_at` | `(facility_id, number)` unikalne; `UNIQUE (facility_id) WHERE status = 'published'` | plans |
| `setting_value` | `id`, `facility_id`, `key`, `version`, `value jsonb`, `created_by`, `created_at` | `(facility_id, key, version)` unikalne | settings |

### Kalendarz: dwa constrainty zamiast jednego

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE calendar_entry (
  id           uuid PRIMARY KEY,
  resource_id  uuid NOT NULL REFERENCES resource(id),
  facility_id  uuid NOT NULL REFERENCES facility(id),
  starts_at    timestamptz NOT NULL,
  ends_at      timestamptz NOT NULL,
  layer        smallint NOT NULL CHECK (layer IN (0, 1)),   -- 0 = blokada, 1 = rezerwacja
  kind         text NOT NULL CHECK (kind IN ('school', 'maintenance', 'booking')),
  source_key   text NOT NULL,          -- 'weekly:mon-fri:08:00-15:00', 'block:<uuid>', 'occ:<uuid>'
  public_note  text,                   -- „Dzień otwarty szkoły”
  expires_at   timestamptz,            -- tylko dla holdów
  active       boolean NOT NULL DEFAULT true,
  CHECK (starts_at < ends_at),
  CHECK ((layer = 0) = (kind <> 'booking'))
);

-- 1. Dwie rezerwacje nie nachodzą na siebie na jednym zasobie.
ALTER TABLE calendar_entry ADD CONSTRAINT cal_no_double_booking
  EXCLUDE USING gist (resource_id WITH =, (tstzrange(starts_at, ends_at, '[)')) WITH &&)
  WHERE (active AND layer = 1);

-- 2. Rezerwacja nie nachodzi na blokadę (szkoła, serwis). Blokady mogą nachodzić na siebie.
ALTER TABLE calendar_entry ADD CONSTRAINT cal_no_booking_in_blocked_time
  EXCLUDE USING gist (resource_id WITH =, (tstzrange(starts_at, ends_at, '[)')) WITH &&, layer WITH <>)
  WHERE (active);

CREATE INDEX cal_resource_time ON calendar_entry (resource_id, starts_at);
```

Dlaczego dwa constrainty: jeden `EXCLUDE (resource_id =, period &&)` zabroniłby też nakładania się blokad. Przerwa serwisowa w czasie lekcji albo dzień otwarty nachodzący na stały grafik szkoły wymagałyby wtedy scalania przedziałów w aplikacji i gubienia opisów. Operator `<>` na `layer` (z `btree_gist`) zabrania nakładania się tylko między warstwami. Blokady mogą się dowolnie nakładać, mają własne opisy i własne `source_key`, a gwarancja „rezerwacja nigdy w czasie szkoły” zostaje w bazie.

### Rezerwacje, płatności

| Tabela | Kolumny | Ograniczenia |
| --- | --- | --- |
| `reservation` | `id`, `facility_id`, `resource_id`, `plan_version_id`, `type` (`single`, `recurring`), `recurrence jsonb`, `status`, `email` (null po anonimizacji), `email_hash`, `price_amount`, `pricing_version`, `hold_expires_at`, `manage_token_hash`, `manage_token_expires_at`, `idempotency_key`, `confirmed_at`, `cancelled_at`, `cancel_reason` | `UNIQUE (manage_token_hash)`; `UNIQUE (idempotency_key)`; indeks `(email_hash, status)` |
| `occurrence` | `id`, `reservation_id`, `starts_at`, `ends_at`, `slots_count`, `price_amount`, `status`, `replaced_by_id` | indeks `(reservation_id)`, `(starts_at)` |
| `payment` | `id`, `reservation_id`, `provider`, `external_id`, `amount`, `status`, `paid_at`, `expires_at` | `UNIQUE (provider, external_id)`; `UNIQUE (reservation_id) WHERE status = 'paid'` |
| `refund` | `id`, `payment_id`, `occurrence_ids uuid[]`, `amount`, `reason`, `status` | suma pilnowana w aplikacji pod `SELECT … FOR UPDATE` na płatności |
| `mock_gateway_session` | `id`, `amount`, `return_url`, `webhook_url`, `expires_at`, `status`, `external_id` | właściciel: plugin bramki, udaje system zewnętrzny |

### Dostęp, symulator, dyspozytor, powiadomienia

| Tabela | Kolumny | Ograniczenia |
| --- | --- | --- |
| `device` | `id`, `facility_id`, `name`, `driver`, `config jsonb`, `online`, `battery_pct`, `last_seen_at` | `(facility_id, name)` unikalne. Wiersze tworzone przy publikacji planu po nazwie, więc id są stabilne między wersjami |
| `access_point` | `id`, `facility_id`, `name`, `device_id`, `position` | `(facility_id, name)` unikalne |
| `access_grant` | `id`, `reservation_id`, `facility_id`, `path_name`, `status` (`pending`, `active`, `revoked`, `expired`), `key_version`, `pin_version`, `pin_length`, `pin_lookup` | indeks `(reservation_id)`; `CHECK (pin_length BETWEEN 4 AND 8)` |
| `credential_assignment` | `id`, `grant_id`, `occurrence_id`, `access_point_id`, `device_id`, `window_start`, `window_end`, `pin_lookup`, `status` (`to_install`, `installed`, `to_remove`, `removed`), `device_code_ref` | `(grant_id, occurrence_id, access_point_id)` unikalne |
| `sim_device` | `device_id`, `locked`, `online`, `battery_pct`, `keypad_locked_until`, `switch_on` | właściciel: sterownik `sim` |
| `sim_code` | `id`, `device_id`, `pin_lookup`, `valid_from`, `valid_to`, `ref` | pamięć zamka; tylko HMAC PIN-u, nigdy nie trafia do API panelu |
| `alert` | `id`, `facility_id`, `device_id`, `type`, `severity`, `status` (`open`, `acknowledged`, `resolved`), `opened_at`, `resolved_at` | `UNIQUE (device_id, type) WHERE status <> 'resolved'` (deduplikacja) |
| `service_task` | `id`, `alert_id`, `facility_id`, `description`, `bring`, `status` | — |
| `dev_mailbox` | `id`, `to`, `subject`, `body`, `sent_at` | tylko w dev, tu ląduje „wysłany” mail |

Kolizje PIN-ów wykrywa `pin_lookup = HMAC(PIN_LOOKUP_SECRET, pin)`. Sam PIN nie leży w żadnej tabeli domeny (sekcja 11).

### Migracje

- `drizzle-kit generate` dla tabel i indeksów (Drizzle obsługuje indeksy częściowe przez `.where()`).
- `drizzle-kit generate --custom` dla rzeczy, których Drizzle nie wyrazi: `CREATE EXTENSION btree_gist`, oba `EXCLUDE`, `CHECK` między kolumnami.
- **Pułapka:** przy kolejnym `generate` Drizzle nie wie o ręcznych constraintach. Nie usunie ich, ale też ich nie odtworzy po `drop`. Test integracyjny sprawdza, że constrainty istnieją (`SELECT conname FROM pg_constraint`).

## 7. Kalendarz

### Publiczne API

```ts
freeSlots(ctx, facilityId, fromDate: LocalDate, days: number): Promise<DaySlots[]>
checkPeriods(ctx, resourceId, periods: Period[]): Promise<PeriodState[]>   // free | taken | school | maintenance
occupy(ctx, resourceId, periods: { occurrenceId, start, end, expiresAt? }[]): Promise<void>
markConfirmed(ctx, occurrenceIds): Promise<void>          // expires_at = null
release(ctx, occurrenceIds): Promise<void>                // active = false
recomputeBlocks(ctx, facilityId): Promise<void>           // warstwa szkoły i serwisu z ustawień
```

### Siatka slotów (czysta funkcja w `domain/slots.ts`)

```
dla każdego dnia lokalnego w zakresie:
  okna operatora tego dnia (weekly_schedule) → przedziały UTC
  start = początek okna; dopóki start + slot ≤ koniec okna:
     kandydat [start, start + slot)
     stan:
       'school' | 'maintenance' – nachodzi na aktywny wiersz layer = 0 (z public_note)
       'taken'                  – nachodzi na aktywną rezerwację, której expires_at jest puste albo > now
       'too_soon'               – start < now + lead_time
       'closed'                 – cennik nie pokrywa (no_price) albo poza horizon
       'free'                   – w przeciwnym razie, z ceną
     start += slot
```

- Siatka zaczyna się od początku okna operatora, nie od północy. Okno 15:30–22:00 ze slotem 90 min daje 15:30, 17:00, 18:30, 20:00.
- Jedno zapytanie na zasób pobiera wszystkie wiersze z zakresu, reszta dzieje się w pamięci. Przy 5 obiektach i 14 dniach to kilkaset wierszy.
- Wygasłe, a jeszcze nieprzetworzone holdy (`expires_at <= now`) są w widoku od razu wolne. To jest „leniwe wygaszanie” po stronie odczytu.

### Warstwa blokad: zapis przez różnicę, nie od zera

`recomputeBlocks` po zmianie `blokady_szkoly`, `dni_wolne_od_szkoly`, `przerwy_serwisowe`, po publikacji planu i raz na dobę (`calendar.extend_horizon`):

1. Wylicza zbiór pożądany D: wiersze `(source_key, starts_at, ends_at, kind, public_note)` na horyzont 200 dni. Stały grafik szkoły (`mon-fri 08:00–15:00`) generuje wiersz na każdy dzień nauki, z pominięciem dni z `dni_wolne_od_szkoly` (ferie, przerwa świąteczna). Każda blokada z panelu ma własne `uuid` nadane przy zapisie ustawienia, więc `source_key = 'block:<uuid>'` jest stabilny.
2. Blokuje zasoby obiektu (advisory lock).
3. Pobiera istniejące wiersze E z `layer = 0`.
4. Nowe wiersze N = D − E. Dla nich szuka aktywnych rezerwacji, które nachodzą: `layer = 1 AND active AND (starts_at, ends_at) nachodzi na N`.
5. Dla każdej kolizji emituje `calendar.conflict_detected { occurrenceIds, blockSourceKey }`. Handler rezerwacji w tej samej transakcji oznacza terminy jako `conflicted` i zwalnia ich wiersze (`active = false`).
6. Usuwa E − D, wstawia N. Kolejność jest ważna: wstawienie przed zwolnieniem rezerwacji wywołałoby `23P01`.
7. Dopiero teraz, gdy nowe blokady są w bazie, rezerwacje liczą propozycje terminów. Wcześniej zaproponowałyby właśnie zablokowany slot.

Wiersze sprzed dzisiaj zostają, bo są historią do raportu. Usunięcie blokady nie przywraca automatycznie terminów `conflicted`. Rezerwujący dostał już propozycje i decyduje sam (świadoma decyzja, opisana w README).

### Problem: wyścig zapisu blokady z nowym holdem

Hold i przeliczenie blokad biorą ten sam advisory lock na zasób, więc wykonują się po kolei. Jeśli hold był pierwszy, przeliczenie znajdzie go w kroku 4 i oznaczy jako konflikt. Jeśli przeliczenie było pierwsze, hold zobaczy blokadę i dostanie 422 `school_time`. Gdyby ktoś zapomniał o locku, `EXCLUDE` i tak odrzuci jedną z transakcji.

## 8. Cennik

```ts
quote(model: PricingModel, table: PriceTable, period: { start: Instant; end: Instant }, zone: string):
  { amount: number; version: string } | { error: 'no_price' }
```

- Okres dzielimy na kawałki po 15 minut. Każdy kawałek bierze stawkę za godzinę z wiersza, w którym leży jego początek (dzień tygodnia i godzina lokalna).
- **Zaokrąglenie raz, na końcu:** `amount = round_half_up(Σ stawka_gr × 15 / 60)`. Liczymy `Σ stawka_gr × 15` na liczbach całkowitych i dzielimy raz. Zaokrąglanie każdego kawałka z osobna dałoby inne sumy dla tej samej godziny w zależności od podziału.
- `version` to skrót SHA-256 wartości cennika. Rezerwacja zapisuje cenę i wersję, więc późniejsza zmiana cennika jej nie dotyczy.
- **Seria:** cena każdego terminu liczona osobno i zapisana w `occurrence.price_amount`. Zwrot za jeden termin to dokładnie jego cena.
- Ceny dla klubów i firm z briefu wymagają typu klienta, a bez kont go nie znamy. W MVP jest jeden cennik. W README: „typ klienta dojdzie z kontem klubu”.

## 9. Rezerwacje

### Statusy

```
reservation: held ──pay──► confirmed ──(wszystkie terminy zakończone)──► completed
               │                │
               └─expire─► expired └─(wszystkie terminy anulowane)─► cancelled

occurrence:  active ──► completed
               ├──► cancelled
               └──► conflicted ──► rebooked (nowy termin w replaced_by_id)
                                └─► refunded
```

`domain/state.ts` to czysta funkcja `transition(state, event) → { state, effects } | DomainError`. Każde przejście w bazie jest **compare-and-set**: `UPDATE … SET status = $new WHERE id = $id AND status = $expected`. Zero zmienionych wierszy oznacza, że ktoś był pierwszy, a use case wraca do aktualnego stanu, zamiast nadpisać.

### Hold (`POST /api/v1/reservations`), kolejność operacji

Poza transakcją:
1. zod na wejściu (`.strict()`). Nagłówek `Idempotency-Key` (uuid generowany przez formularz przy wyrenderowaniu).
2. Limit na IP (w pamięci procesu, 10 na godzinę).
3. Załadowanie modelu obiektu (sekcja 14) i bieżących ustawień.
4. Walidacja domenowa (czysta): typ dozwolony, wyrównanie startu do siatki, `slots ≤ max_slots`, `lead_time`, `horizon`, godziny operatora, wycena. Dla serii rozwinięcie terminów i porównanie z `expected_starts` przysłanym z podglądu.

W transakcji:
5. Jeśli `idempotency_key` już istnieje, zwracamy istniejącą rezerwację (201, ta sama odpowiedź). Podwójne kliknięcie nie robi drugiego holda ani mylącego 409.
6. Advisory locki: `email:<hash>` i `resource:<id>`, posortowane.
7. **Przetworzenie wygasłych holdów na tym zasobie**: `booking.expireDue(ctx, resourceId)`. To ta sama funkcja co budzik `booking.hold_expired`, więc wygasły hold staje się `expired` z pełnym łańcuchem (płatność, grant, mail), zanim zajmiemy slot. Dzięki temu `EXCLUDE` nigdy nie odrzuci holda przez wiszący, przeterminowany wiersz.
8. Limit aktywnych holdów na e-mail (`status = 'held' AND hold_expires_at > now`).
9. `calendar.checkPeriods`. Szkoła albo serwis daje 422 `school_time`/`maintenance`, inna rezerwacja 409 `slot_taken`. Sprawdzamy jawnie, bo samo `23P01` nie mówi, z czym była kolizja.
10. Zapis: `reservation` (`held`, cena, wersja planu, `hold_expires_at = now + hold`), `occurrence`, `calendar.occupy` z `expires_at`, token zarządzania (32 bajty, w bazie `sha256(token + pepper)`).
11. `confirmationStep.start(ctx, reservation)`: płatności zakładają wiersz `payment` (`pending`, `expires_at = hold_expires_at`).
12. `ctx.schedule({ type: 'booking.hold_expired', run_at: hold_expires_at, dedupe_key: 'hold:'+id })`.
13. `ctx.emit('reservation.held', { reservationId, occurrences: [{id, start, end}] })`. Handler dostępu zakłada grant `pending`.
14. COMMIT. Błąd `23P01` mimo kroku 9 (błąd w kodzie) daje 409 `slot_taken`.

Po transakcji:
15. `paymentProvider.createSession(payment)`, czyli wywołanie zewnętrzne **poza transakcją**. Dla prawdziwej bramki to HTTP i nie może trzymać otwartej transakcji. Porażka nie psuje rezerwacji: hold istnieje, a `/r/:token` ma przycisk „Zapłać”, który tworzy sesję ponownie.
16. 201: `{ id, status, hold_expires_at, server_now, occurrences, price, payment_url, manage_url }`.

### Potwierdzenie (handler `payment.succeeded`)

```sql
UPDATE reservation SET status = 'confirmed', confirmed_at = $now, hold_expires_at = NULL
WHERE id = $id AND status = 'held' AND hold_expires_at > $now
```

- 1 wiersz: `calendar.markConfirmed`, `ctx.cancelJobs('hold:'+id)`, budziki na każdy termin (`occurrence.ended` na koniec, a przypomnienie 2 h przed startem tylko wtedy, gdy start jest dalej niż 2 h), `emit('reservation.confirmed', { occurrences z oknami })`.
- 0 wierszy: rezerwacja wygasła albo jest w innym stanie. `emit('reservation.payment_rejected', { reason: 'late_payment' })`, a płatności zlecają pełny zwrot.

### Wygaśnięcie (`booking.hold_expired` i krok 7 holda)

CAS `held → expired WHERE hold_expires_at <= now`, potem `calendar.release`, `emit('reservation.expired')`. Handlery: płatność `pending → expired` i unieważnienie sesji w bramce, grant `pending → revoked` (kod nigdy nie trafił na zamek), mail „termin wrócił do puli”. Jeśli status był inny, nic się nie dzieje (idempotentnie).

### Seria (S4)

- **Rozwinięcie** w czasie lokalnym: każda data z `[date_from, date_to]` z dniem tygodnia z `days`, start `localToInstant(data, time_from)`, koniec `start + slots × slot`. Limit `recurring.horizon` i `min_occurrences`.
- **Podgląd** (`POST …/series-preview`): stan i cena każdego terminu, suma za wolne.
- **Zakup:** klient odsyła `expected_starts` (wolne terminy, które widział). Serwer liczy je od nowa pod lockiem. Jeśli zbiory się różnią, odpowiada 409 `series_changed` z odświeżonym podglądem. Nie pobieramy pieniędzy za inny zestaw terminów niż ten, który klient zatwierdził.
- Hold serii zajmuje wszystkie terminy w jednej transakcji, a jedna płatność obejmuje całość.

### Konflikt (S3)

Handler `calendar.conflict_detected`, dla każdego terminu:
- termin `active` w rezerwacji `confirmed`: CAS na `conflicted`, `calendar.release`, budzik `occurrence.conflict_deadline` na start terminu (brak decyzji do startu oznacza pełny zwrot za termin), `emit('reservation.conflicted', { occurrenceIds })`. Dostęp zdejmuje okna tych terminów, a mail zawiera 3 propozycje;
- termin w rezerwacji `held` (nieopłaconej): cała rezerwacja przechodzi na `expired` z powodem `school_block`. Spóźniona wpłata dostanie zwrot jak każda spóźniona.

**Propozycje** nie są zapisywane. Mail dostaje migawkę, a `/r/:token` liczy je na żywo przez `freeSlots` (ten sam zasób, ta sama długość, najbliższe 14 dni, maks. 3). Zapisane propozycje zestarzałyby się w minutę.

**Zmiana terminu** (`…/occurrences/:id/rebook`): pod lockiem CAS `conflicted → rebooked`, nowy termin `active` z `replaced_by_id`, `calendar.occupy`, nowe okno w grancie, budziki, mail z biletem. Bez dopłaty i bez zwrotu różnicy (ten sam czas trwania).

### Anulowanie

- Dozwolone dla terminów `active` w rezerwacji `confirmed`, jeśli `now < start − cancel_until`. Później 409 `too_late` z `deadline`.
- MVP: pełny zwrot przy konflikcie i przy anulowaniu przez szkołę, a przy anulowaniu przez klienta pełny zwrot do `cancel_until`, później brak anulowania. Zwroty częściowe są poza MVP.

## 10. Płatności i testowa bramka

### Kontrakt dostawcy

```ts
interface PaymentProvider {
  id: 'mock' | 'payu' | 'p24';
  createSession(input: { paymentId: string; amount: number; currency: 'PLN'; expiresAt: Instant;
                         returnUrl: string; webhookUrl: string; description: string }): Promise<{ externalId: string; redirectUrl: string }>;
  verifyWebhook(req: { rawBody: string; headers: Headers }): WebhookResult;   // rzuca przy złym podpisie
  cancelSession(externalId: string): Promise<void>;
  refund(externalId: string, amount: number, reason: string): Promise<{ refundExternalId: string }>;
}
type WebhookResult = { externalId: string; eventId: string; status: 'paid' | 'failed'; amount: number };
```

### Testowa bramka jako „system zewnętrzny”

- Ma własną tabelę `mock_gateway_session` i własną stronę `/dev/bramka/[sessionId]` z kwotą, licznikiem i przyciskami **Zapłać (BLIK)**, **Odrzuć**, **Nic nie rób**.
- „Zapłać” zmienia sesję na `paid` i wysyła webhook **prawdziwym żądaniem HTTP** (`fetch(APP_URL + '/api/v1/payments/mock/webhook')`) z podpisem. Wywołanie funkcji bezpośrednio pominęłoby weryfikację podpisu, czyli dokładnie to, co chcemy pokazać.
- Bramka odrzuca płatność po `expires_at` (czasem biznesowym, bo bramka jest częścią symulowanego świata). Spóźniona wpłata jest więc możliwa tylko przez przycisk „Wyślij webhook ponownie” w `/dev`, który służy do pokazania idempotencji i gałęzi zwrotu.
- Podpis: nagłówek `X-Mock-Signature: t=<unix_s>,v1=<hex(HMAC_SHA256(secret, t + "." + rawBody))>`. Weryfikacja: `|teraz_ścienny − t| ≤ 300 s`, `crypto.timingSafeEqual` po sprawdzeniu równej długości.

### Webhook (`POST /api/v1/payments/[provider]/webhook`)

1. `const raw = await req.text()`, **przed** jakimkolwiek `req.json()`. Podpis liczy się z surowych bajtów.
2. `provider.verifyWebhook`. Zły podpis: 400 i wpis w logu, bez zmian w bazie.
3. Transakcja: `SELECT … FROM payment WHERE provider = $1 AND external_id = $2 FOR UPDATE`.
4. Kwota z webhooka różna od `payment.amount`: 422 i alert w logu. Nie potwierdzamy.
5. `paid`: CAS `pending → paid`. Zero wierszy i status `paid` oznacza powtórkę, więc odpowiadamy 200 bez zmian. Zero wierszy i status `expired` oznacza spóźnioną wpłatę: zmiana na `paid` i od razu zlecenie zwrotu `late_payment`. Unikalny indeks „jedna opłacona płatność na rezerwację” złapie drugą wpłatę z drugiej karty przeglądarki: tę płatność też oznaczamy i zwracamy jako `duplicate`.
6. `emit('payment.succeeded')`. W tej samej transakcji idą potwierdzenie rezerwacji, aktywacja grantu i zadanie wysłania biletu.
7. Błąd w którymkolwiek handlerze wycofuje całość i daje 500, a bramka ponawia. Dlatego handlery muszą być idempotentne (CAS).

### Zwrot

`payments.refund(ctx, { paymentId, occurrenceIds, reason })`: `FOR UPDATE` na płatności, sprawdzenie `suma_zwrotów + kwota ≤ amount`, wiersz `refund` (`pending`), zadanie `payments.refund` (wywołanie bramki poza transakcją), po sukcesie `succeeded` i `emit('payment.refunded')`.

## 11. Dostęp, PIN i symulator zamków

### PIN

```
raw   = HMAC_SHA256(PIN_SECRET_v{key_version}, grant_id + ":" + pin_version)
n     = grant.pin_length                       // z ustawienia dlugosc_pinu obiektu przy utworzeniu grantu (hold), 4–8
pin   = (uint32_be(raw[0..4]) mod 10^n).toString().padStart(n, "0")
lookup = HMAC_SHA256(PIN_LOOKUP_SECRET, pin)
```

- **Długość ustawia operator obiektu** (`dlugosc_pinu`, 4–8 cyfr, domyślnie 6). Grant zapamiętuje długość z chwili utworzenia rezerwacji (hold), więc zmiana ustawienia nie zmienia PIN-ów już wydanych.
- **Słabe PIN-y** (same jednakowe cyfry, rosnące i malejące ciągi, np. `0000`, `123456`) zwiększają `pin_version`.
- **Kolizja:** przy aktywacji grantu lock na urządzenia ścieżki (posortowane), zapytanie o `pin_lookup` aktywnych przydziałów na tych urządzeniach, a przy trafieniu `pin_version + 1` (maks. 10 prób, potem błąd). Sprawdzamy **synchronicznie przy potwierdzeniu**, bo PIN pokazujemy klientowi od razu. Wykrycie kolizji dopiero przy wgrywaniu na zamek zmieniłoby PIN, który klient już widział.
- **Rotacja sekretu:** grant pamięta `key_version`. Nowy sekret dotyczy tylko nowych grantów, a stare PIN-y na zamkach dalej się zgadzają.
- PIN nie leży w żadnej tabeli domeny ani w `event_log`. Bilet, mail i strona `/r/:token` wyliczają go na bieżąco. Symulator `sim_code` przechowuje tylko HMAC PIN-u. Jawny PIN jest w bilecie i skrzynce demo `dev_mailbox`.

### Grant i przydziały

- `reservation.held`: grant `pending` z `path_name` z planu. Przydziałów jeszcze nie ma.
- `reservation.confirmed`: grant `active`, PIN wyliczony i sprawdzony, przydziały `to_install` dla każdej pary (termin × punkt ścieżki) z oknem `[start − 10 min, end + 5 min]` (wartości z `access.valid` w planie), zadanie `access.reconcile_device` na każde urządzenie (z `dedupe_key`).
- `reservation.conflicted`: przydziały tych terminów `to_remove`, rekoncyliacja.
- `reservation.cancelled`, `expired`: grant `revoked`, wszystkie przydziały `to_remove`.
- Po końcu okna przydziały przechodzą na `to_remove` (zadanie `access.window_ended`), żeby nie zapychać pamięci zamka.

### Sterownik

```ts
interface DeviceDriver {
  id: 'sim';
  capabilities: { timedCodes: true; maxCodes: number; switch?: boolean; intercom?: boolean };
  installCode(device: DeviceRef, code: { pin: string; from: Instant; to: Instant }): Promise<{ ref: string }>;
  removeCode(device: DeviceRef, ref: string): Promise<void>;
  remoteUnlock(device: DeviceRef, reason: string): Promise<void>;
  setSwitch(device: DeviceRef, on: boolean): Promise<void>;
  // rzuca DeviceOfflineError, CapacityExceededError
}
```

Symulator umie dokładnie tyle, co zakładamy o TTLock: kod czasowy z jednym zakresem, pojemność 150. Seria to wiele kodów czasowych z tym samym PIN-em, po jednym na termin. **Założenie do sprawdzenia:** czy TTLock przyjmie ten sam PIN w kilku kodach o rozłącznych okresach. Jeśli nie, następnym krokiem jest wgrywanie kodu kolejnego terminu dopiero po końcu poprzedniego (sekcja 21).

### Rekoncyliacja (`access.reconcile_device`)

```
dla przydziałów urządzenia:
  to_install → driver.installCode → installed, device_code_ref = ref
  to_remove  → driver.removeCode   → removed   (bez ref: od razu removed)
DeviceOfflineError → zadanie wraca z backoffem; device.online wywołuje rekoncyliację od razu
```

Komendy są idempotentne: przed `installCode` sterownik symulatora sprawdza, czy kod z tym `ref` już istnieje.

### Symulator (`/dev/symulator`)

- Dla każdego obiektu i punktu ścieżki: klawiatura, stan zamka, przełącznik online/offline, suwak baterii, przycisk domofonu, lista wgranych kodów (okna i `ref`, **bez PIN-ów**), ostatnie zdarzenia.
- Klawiatura (`POST /api/v1/dev/sim/devices/[id]/keypad`): jeśli `keypad_locked_until > now`, wynik to `rejected (keypad_locked)`. W przeciwnym razie zamek szuka kodu z tym PIN-em i oknem obejmującym `now` (czas biznesowy). Wynik trafia jako zdarzenie sterownika do modułu dostępu: `credentials.accepted` (z `grant_id` znalezionym po `ref`) i `lock.opened`, albo `credentials.rejected`.
- Po 5 błędach w 10 minut zamek sam blokuje klawiaturę na 5 minut, jak prawdziwe zamki. Alert dla dyspozytora to osobna sprawa (sekcja 12).
- Zamek offline dalej sprawdza kody, które ma. Nie dostaje nowych ani nie traci starych do powrotu online.

## 12. Dyspozytor (etap 2)

| Funkcja | Implementacja |
| --- | --- |
| Alert S6 | Handler `credentials.rejected`: `COUNT(*)` w `event_log` dla `subject_id = device` z ostatnich 10 min ≥ 5 daje `INSERT INTO alert … ON CONFLICT DO NOTHING` (deduplikacja przez indeks częściowy) i `emit('alert.opened')` |
| Bateria S7 | Suwak w symulatorze zgłasza stan, a `device.battery_pct` się aktualizuje. Spadek poniżej 20 otwiera alert `LOW_BATTERY` i `service_task` z miejscem i opisem „co zabrać” (zapisanym w planie przy urządzeniu) |
| Offline | Brak `last_seen_at` przez 5 min (zadanie co minutę) otwiera alert `OFFLINE`; powrót go zamyka |
| Światło S8 | **Wyzwalane stanem, nie krawędzią.** Na granicach okien (`start − 10 min`, `end + 5 min`) zadanie `dispatch.evaluate_lights(facility)` liczy stan pożądany „czy jakiś potwierdzony termin obejmuje teraz” i przełącza tylko przy różnicy |
| Domofon S8 | Przycisk w symulatorze daje `intercom.called`. Karta u dyspozytora pokazuje obiekt, bieżący termin (rezerwacja bez e-maila), stan zamków i przycisk „Otwórz zdalnie” z obowiązkowym powodem |
| Zdalne otwarcie | `driver.remoteUnlock`, zdarzenie `lock.opened { by: 'remote', operatorId, reason }` |
| Kod serwisowy (etap 3) | Grant typu `service` na jeden punkt dostępu, 30 min, bez rezerwacji, zawsze z powodem |

**Dlaczego światło wyzwalane stanem:** rezerwacje 19–20 i 20–21 jedna po drugiej. Reguła „zgaś o końcu + 5 min” zgasiłaby światło o 20:05 w trakcie drugiej rezerwacji. Przy wyzwalaniu stanem o 20:05 obejmuje nas okno drugiej rezerwacji, więc światło zostaje. To samo dotyczy anulowania: zadanie przelicza stan od razu.

### Odświeżanie panelu

Polling co 3 s: `GET /api/v1/dispatch/overview` (stan obiektów) i `GET /api/v1/dispatch/feed?after=<id>` (zdarzenia).

**Problem:** `bigserial` przydziela numery przy INSERT, a nie przy COMMIT. Zdarzenie z niższym id może się pojawić po wyższym, więc kursor `id > after` czasem je zgubi. **Rozwiązanie:** feed zwraca zdarzenia z `recorded_at > now − 30 s` (zakładka), a klient odrzuca duplikaty po id. SSE i WebSocket nie są potrzebne dla jednego dyspozytora.

## 13. Powiadomienia

- Handler zdarzenia zleca zadanie `notify.send { kind, reservationId, occurrenceIds? }`. Payload nie zawiera e-maila ani PIN-u.
- Worker w chwili wysyłki pobiera dane (e-mail, obiekt, terminy), wylicza PIN, renderuje szablon i wysyła przez `MailTransport`.
- `DevInboxTransport` zapisuje do `dev_mailbox`, a `/dev/poczta` to pokazuje. `SmtpTransport` (nodemailer) to następny krok. W produkcji treść z PIN-em nie zostaje w bazie.
- Szablony w kodzie (`templates/*.ts`): `ticket`, `expired`, `conflicted`, `cancelled`, `refunded`, `reminder`. Edycja w panelu jest poza MVP.
- Rezerwacja zanonimizowana (e-mail = null) oznacza, że zadanie kończy się bez wysyłki.

## 14. Plan obiektu i ustawienia

### Ładowanie planu

```
yaml → parseDocument(src, { lineCounter }) → błędy składni z linią
     → toJS → scalenie z szablonem (extends)
     → rozwiązanie odwołań settings.x (sprawdzenie, że istnieją i mają zgodny typ)
     → zod (schemat złożony z sekcji modułów, .strict())
     → walidacja semantyczna
     → FacilityModel (typowany)
```

- **Schemat złożony z modułów:** każdy moduł eksportuje `planSection = { name: 'booking', schema: z.object({...}).strict() }`. `plans/schema.ts` składa je w jeden obiekt. Nieznana sekcja (np. `lighting` bez modułu dispatch) daje błąd `unknown_section` „Sekcja `lighting` wymaga modułu Dyspozytor, który nie jest włączony”. To jest demo rozszerzalności.
- **Scalanie:** mapy scalają się rekurencyjnie, listy i wartości proste z planu zastępują te z szablonu. Prosta, przewidywalna zasada opisana w README.
- **Numery linii:** ścieżka błędu zod (`['booking', 'slot']`) → `doc.getIn(path, true)` → `node.range[0]` → `lineCounter.linePos`. Jeśli ścieżki nie ma w planie, bo wartość przyszła z szablonu, szukamy w dokumencie szablonu i oznaczamy plik.
- **Walidacja semantyczna:** ścieżki zawierają tylko istniejące punkty, punkty mają urządzenia ze sterownikiem z rejestru, `slot` jest wielokrotnością `granularity`, godziny nie leżą w oknie zmiany czasu.
- **Cache:** `Map<planVersionId, FacilityModel>` w każdym procesie. Wersje planu są niezmienne, więc cache nigdy nie wymaga unieważniania, a web i worker nie muszą się synchronizować.

### Publikacja w MVP

- Plany demo leżą w `plans/demo/*.yaml` i trafiają do bazy przez seed.
- Panel pokazuje plan i ma pole tekstowe z przyciskiem „Sprawdź”, który zwraca błędy z liniami. „Opublikuj” działa dla zmian, które nie ruszają urządzeń ani ścieżek. **Zmiana urządzeń albo ścieżek przy aktywnych przyszłych grantach jest odrzucana** (`paths_in_use`). Przenoszenie grantów na nowe przydziały (F8 w specyfikacji) jest kosztowne i poza MVP.

### Ustawienia

| Typ | Wartość | Właściciel w planie Orlika i sali |
| --- | --- | --- |
| `weekly_schedule` | `[{ days: [1..7], from, to }]` | `godziny_dostepnosci`: szkoła |
| `date_blocks` | `[{ id, from, to, note_internal, note_public }]` | `blokady_szkoly`: szkoła; `przerwy_serwisowe`: szkoła |
| `date_list` | `[LocalDate]` | `dni_wolne_od_szkoly`: szkoła (ferie, przerwa świąteczna; wtedy stały grafik szkoły nie obowiązuje) |
| `price_table` | `[{ days, from, to, price_per_hour }]` | `cennik`: szkoła |
| `duration` | minuty | `czas_na_platnosc`: szkoła |
| `number` | liczba z limitami | `dlugosc_pinu` (4–8): szkoła |

- Każdy typ to `{ schema: zod, component: 'WeeklySchedule' | …, validate(value, limits) }`. Panel renderuje formularz po nazwie komponentu.
- Zapis (`PUT …/settings/[key]`): sprawdzenie roli `school_admin` i własnej szkoły, walidacja, nowa wersja w `setting_value`, `emit('settings.changed', { key })`. Handler kalendarza przelicza blokady, jeśli klucz jest użyty w `calendar`. Wszystko w jednej transakcji: dyrektor zapisuje dzień otwarty, a konflikty, maile i zdjęcie okien z kodów dzieją się atomowo.
- `id` każdej blokady nadaje serwer przy pierwszym zapisie. Dzięki temu `source_key` w kalendarzu jest stabilny.

### Gotowość obiektu

`readiness(facility)` zwraca listę braków: brak opublikowanego planu, brak wymaganego ustawienia, cennik nie pokrywa godzin operatora, punkt ścieżki bez urządzenia, brak adresu. Obiekt z brakami nie pokazuje się w portalu, a panel pokazuje listę z linkami do pól.

## 15. Warstwa HTTP w Next.js

### Wzorzec route handlera

```ts
// app/api/v1/reservations/route.ts
export const POST = route({
  auth: 'public',                  // 'public' | 'manage-token' | 'staff' | 'dev'
  body: CreateReservationRequest,  // zod z src/contracts
  handler: (input, env) => booking.hold(env, input),
});
```

`route()` w `src/server/http.ts` robi: blokadę `dev` bez `DEV_MODULES` (404), parsowanie i walidację, limity, sesję personelu z `req.cookies` (nie z `next/headers`, żeby handler dało się wywołać w teście jako zwykłą funkcję), budowę `Ctx` (`withCtx`), mapowanie `DomainError` na status, `errorId` przy 500, nagłówek `x-correlation-id`.

- Parametry ścieżki: `RouteContext<'/api/v1/manage/[token]'>` i `await ctx.params`. Typy generuje `next typegen`.
- Handlery `POST`, `PUT`, `DELETE` nigdy nie są cache'owane. Handlery `GET` przy `cacheComponents` wykonują się przy każdym żądaniu, jeśli czytają bazę albo obiekt żądania, a nasze zawsze to robią. Eksport `dynamic` jest przy `cacheComponents` niedozwolony, więc go nie używamy.
- **Wszystkie mutacje idą przez route handlery**, nie przez server actions. Jedna droga, testowalna przez HTTP i opisana w README jako API.

### Endpointy MVP

| Grupa | Endpointy |
| --- | --- |
| Publiczne | `GET /facilities` (lista z 3 najbliższymi wolnymi slotami), `GET /facilities/[slug]`, `GET /facilities/[slug]/availability?from&days`, `POST /facilities/[slug]/series-preview`, `POST /reservations` |
| Link zarządzania | `GET /manage/[token]`, `POST /manage/[token]/pay`, `POST /manage/[token]/cancel`, `POST /manage/[token]/occurrences/[id]/rebook`, `POST /manage/[token]/occurrences/[id]/refund` |
| Webhooki | `POST /payments/[provider]/webhook` |
| Panel | `POST`, `DELETE /panel/session`; `GET /panel/facilities`; `GET /panel/facilities/[id]/settings`; `PUT /panel/facilities/[id]/settings/[key]`; `GET /panel/facilities/[id]/reservations`; `POST /panel/reservations/[id]/cancel`; `GET /panel/facilities/[id]/events`; `POST /panel/facilities/[id]/plan/validate` |
| Dyspozytor | `GET /dispatch/overview`, `GET /dispatch/feed`, `POST /dispatch/devices/[id]/unlock`, `POST /dispatch/alerts/[id]/ack`, `POST /dispatch/alerts/[id]/resolve` |
| Dev | `GET`, `POST /dev/clock`; `POST /dev/clock/advance`; `POST /dev/reset`; `GET /dev/state`; `POST /dev/gateway/[sessionId]/pay`, `…/fail`, `…/resend-webhook`; `GET /dev/sim/devices`; `POST /dev/sim/devices/[id]/keypad`, `…/connectivity`, `…/battery`, `…/intercom` |

### Sesja i role panelu

- Ciasteczko `httpOnly`, `Secure` (poza localhost), `SameSite=Lax`, wartość `base64url(payload).HMAC(SESSION_SECRET)`, payload `{ userId, role, schoolId, exp }`, ważność 12 h czasu ściennego.
- Logowanie w MVP to wybór użytkownika z seeda, **tylko przy `DEV_MODULES=1`**. Bez tej flagi endpoint zwraca 404.
- `proxy.ts` przekierowuje `/panel/*` i `/dyspozytor` bez ciasteczka na logowanie (wygoda), ale **autoryzacja jest w `route()` i DAL-u**. Dokumentacja Next 16 odradza opieranie się w proxy na współdzielonych modułach i globalnych obiektach.

| Akcja | `school_admin` (dyrektor) | `operator` (MOSiR) |
| --- | --- | --- |
| Ustawienia z `owner: school` | swoje obiekty | podgląd |
| Ustawienia z `owner: operator` | podgląd | wszystkie |
| Rezerwacje, dziennik | swoje obiekty | wszystkie |
| Anulowanie rezerwacji | nie | tak |
| Dyspozytor, zdalne otwarcie | nie | tak |
| Plan obiektu | podgląd | edycja |

### Cache Components (`cacheComponents: true` jest już w `next.config.ts`)

- Strona, która odpytuje bazę poza `<Suspense>`, wywołuje w Next 16.5 błąd **blocking-route** („uncached data during prerendering”). Wzorzec dla każdej strony: statyczna powłoka (nagłówek, nawigacja), a dane w komponencie async wewnątrz `<Suspense fallback={…}>`.
- Strony w całości dynamiczne (panel, `/dev`, `/dyspozytor`, `/r/[token]`) mogą zamiast tego eksportować `export const instant = false`.
- Nic z danych biznesowych nie dostaje `'use cache'`. Wolne sloty, ceny i statusy muszą być świeże.
- `next build` uruchamiamy w CI od pierwszego dnia, żeby te błędy wychodziły od razu, a nie o 9:00 przed zgłoszeniem.
- Przy `cacheComponents` Next przy nawigacji ukrywa poprzednią trasę przez `<Activity>` zamiast ją odmontować. Efekty (polling, licznik) są sprzątane i odtwarzane przy powrocie, więc interwały zakładamy w `useEffect` ze sprzątaniem.

## 16. Front

### Ścieżka mieszkańca (S1)

| Ekran | Dane | Szczegóły, które łatwo zepsuć |
| --- | --- | --- |
| `/` | `GET /facilities` | Karta: zdjęcie, nazwa, typ, cena „od”, 3 najbliższe wolne godziny jako przyciski prosto do `/o/[slug]/rezerwuj` |
| `/o/[slug]` | `availability` co 60 s przy aktywnej karcie | Pasek 7 dni; sloty `free` (cena), `taken`, `school` (z `public_note`), `too_soon`, `closed`. Zaznaczanie sąsiednich slotów do `max_slots`. Przełącznik „Co tydzień” tylko, gdy plan pozwala |
| `/o/[slug]/rezerwuj` | `POST /reservations` | `Idempotency-Key` z `crypto.randomUUID()` przy renderze. Przycisk blokowany po kliknięciu. `slot_taken` daje powrót do kalendarza z odświeżeniem i komunikatem |
| bramka | `/dev/bramka/[id]` | Po płatności przekierowanie na `/r/[token]` |
| `/r/[token]` | `GET /manage/[token]` co 2 s, dopóki `held` | Licznik z `server_now` (niżej). Po `confirmed` bilet: PIN duży, okno ważności, instrukcja wejścia ze ścieżki („brama, potem zaplecze”) |

### Licznik a sztuczny zegar

Komponent `HoldCountdown` z makiet przyjmuje `deadline` (ms czasu przeglądarki) i woła `onExpire`. To pasuje do poniższego schematu: `deadline = hold_expires_at − offset`, a `onExpire` tylko odświeża status.

Przeglądarka nie zna zegara biznesowego. Licznik `Date.now()` do `hold_expires_at` byłby zły po przewinięciu zegara, a także przy rozjechanym zegarze telefonu. Każda odpowiedź API zawiera `server_now`. Klient liczy `offset = server_now − Date.now()` i odlicza `hold_expires_at − (Date.now() + offset)`. Przy zerze **nie zakłada** wygaśnięcia, tylko pobiera status. Decyduje serwer.

### Formatowanie dat

Zawsze z jawną strefą `Europe/Warsaw`, na serwerze i w przeglądarce. Brak jawnej strefy daje różny HTML na serwerze w UTC i w przeglądarce w Polsce, czyli błąd hydratacji. Moduł już istnieje: `lib/format.ts` z makiet (`warsawParts`, format „wt 15 gru, 19:00–20:00”, „120 zł”) i ma testy w `lib/format.test.ts`. Rozszerzamy go, nie piszemy drugiego.

### Panel i dyspozytor

- Formularze ustawień generowane z typu: `WeeklySchedule`, `DateBlocks`, `DateList`, `PriceTable`, `Duration`. Błędy walidacji przy polu z `details` odpowiedzi.
- Widok tygodnia rezerwacji: blokady szkoły na szaro z opisem, rezerwacje, holdy z licznikiem.
- Dyspozytor: siatka 5 kart obiektów (stan zamków, bateria, światło, bieżąca i następna rezerwacja), kolumna alertów według krytyczności, karta domofonu na górze, gdy jest wezwanie.

### `/dev`: pulpit demo

Zegar biznesowy z przyciskami +15 min, +1 h, „ustaw na …”, przycisk reset oraz skróty scenariuszy (sekcja 17). Link do symulatora, poczty i stanu silnika (`/dev/state`: zaległe zadania, aktywne holdy, przydziały do wgrania).

## 17. Seed, reset i skróty demo

### Daty demo

Zegar biznesowy po resecie: **wtorek 15.12.2026, 17:00** czasu polskiego (zgodnie z makietami, szczegóły w `docs/plan-pracy.md` sekcja 1). Slugi obiektów jak w `lib/mock/facilities.ts`.

| Scenariusz | Dane w seedzie |
| --- | --- |
| S1 | `orlik-husarska` wolny we wtorek 15.12 19:00–20:00. Inne godziny tego wieczoru częściowo zajęte, żeby kalendarz nie był pusty |
| S2 | Ta sama ścieżka co S1, bez płatności, a potem +15 min |
| S3 | `sala-husarska`: potwierdzona rezerwacja w sobotę 19.12 10:00–11:30. Dyrektor dodaje dzień otwarty 9:00–14:00 |
| S4 | `sala-husarska`: wt i czw 18:00–19:30 od 15.12 do 28.01.2027, 14 terminów. Blokady szkoły 17.12 (jasełka) i 14.01 (zawody), przerwy operatora 24.12 (Wigilia) i 31.12 (Sylwester), więc podgląd pokaże 10 wolnych i 4 z powodem. Przerwa świąteczna 23.12–31.12 jako `dni_wolne_od_szkoly` |
| S6–S8 | `orlik-krasnicka`: kłódka bramy z baterią 18% (alert od razu po starcie), potwierdzona rezerwacja we wtorek 20:00–21:00 do pokazania światła o 21:05 |
| S9 (opcja) | Historia listopada: generator z ustalonym ziarnem (mulberry32, seed 42), wstawiane bezpośrednio jako `completed`, plus stałe „przed pilotażem” do porównania |

- 5 obiektów z briefu: basen (bez sprzedaży w MVP, oznaczony „wkrótce”), 2 Orliki, 2 sale. 2 szkoły, 1 operator MOSiR, 2 dyrektorów.
- **Przyszłe dane przez use case'y** (`booking.hold` i symulowany webhook), żeby przeszły przez te same niezmienniki co w produkcji. **Historia** wstawiana bezpośrednio, bo use case'y nie pozwolą zarezerwować przeszłości, i to jest poprawne.
- Seed jest deterministyczny: stałe uuid dla obiektów i użytkowników (np. `00000000-0000-4000-8000-000000000001`), żeby linki w README działały po każdym resecie.

### Reset (`POST /api/v1/dev/reset`)

`TRUNCATE … RESTART IDENTITY CASCADE` na wszystkich tablicach poza tabelą migracji, potem seed i ustawienie zegara. Cel: poniżej 3 s. Przycisk na `/dev` i skrót w README.

### Skróty scenariuszy na `/dev`

| Przycisk | Co robi |
| --- | --- |
| S1: „wtorek 18:55” | Przewija zegar do 15.12 18:55, otwiera symulator bramy Orlika Husarska |
| S1: „wtorek 20:10” | Przewija do 20:10, żeby pokazać, że PIN już nie działa (okno kończy się o 20:05) |
| S2: „+15 min” | Przewija o 15 min |
| S3: „dyrektor” | Loguje jako dyrektor SP 31 i otwiera ustawienia blokad `sala-husarska` |
| S6: „5 złych PIN-ów” | Wpisuje 5 losowych PIN-ów na bramie `orlik-krasnicka` |
| S8: „wtorek 21:04 → 21:06” | Pokazuje światło przed i po |

## 18. Testy, CI, jakość

### Poziomy

| Poziom | Co | Jak |
| --- | --- | --- |
| Jednostkowe (`domain/`) | `overlaps` na brzegach, siatka slotów (okna, blokady, lead time, horizon), wycena przez granice wierszy i zaokrąglenie, rozwinięcie serii przez zmianę czasu 28.03.2027, maszyny stanów (dozwolone i zabronione przejścia), PIN (deterministyczny, słabe PIN-y, kolizja zwiększa wersję), okna grantu, plan (każdy kod błędu, numer linii, scalanie z szablonem) | Vitest, bez bazy, `TZ=Pacific/Kiritimati` |
| Integracyjne | **Wyścig:** 2 równoległe holdy na ten sam slot z dwóch połączeń dają dokładnie jeden sukces. **Constraint:** bezpośredni INSERT rezerwacji w czas szkoły z pominięciem aplikacji kończy się `23P01`. To dowód dla jury, że gwarancja jest w bazie. Hold wygasa po przewinięciu zegara. Powtórzony webhook nie zmienia stanu. Spóźniona wpłata daje zwrot. Druga wpłata daje zwrot `duplicate`. Blokada szkoły robi z jednego terminu serii `conflicted`, reszta zostaje. Rekoncyliacja z zamkiem offline | Vitest, prawdziwy Postgres (baza `mosir_test` w tym samym kontenerze), `fileParallelism: false`, `TRUNCATE` przed każdym plikiem |
| Scenariusze przez HTTP | S1, S2, S3, S4: import route handlerów i wywołanie z `new Request(...)`, bez stawiania serwera | Vitest |
| E2E przeglądarki | S1 na ekranie 390 px | Playwright, jeśli zdążymy |

### CI (GitHub Actions)

Usługa `postgres:16`, `npm ci`, `npm run typecheck` (z `next typegen`), `npm run lint`, `npm run deps`, `npm test`, `npm run test:int`, `next build`. Czerwony build blokuje merge (o ile zespół włączy ochronę gałęzi; przy pushach prosto na `main` CI jest przynajmniej sygnałem).

### Reguły ESLint ponad `eslint-config-next`

- `no-restricted-syntax`: `Date.now()`, `new Date()` bez argumentów oraz `getHours`, `getDay` i pokrewne poza `src/core/time.ts`, `clock.ts`, `logger.ts`, `jobs.ts`, plikami podpisów i `*.client.tsx`.
- `no-console` (zamiast tego `logger`).
- Zakaz `any` poza adapterami (`@typescript-eslint/no-explicit-any`).
- `max-lines` 400 na plik. Automatyczna analiza punktuje duże pliki.

### `.gitattributes`

Przy pierwszym commicie Git na Windows ostrzegł o zamianie LF na CRLF. Dodajemy `* text=auto eol=lf`, żeby skrypty, YAML-e planów i snapshoty testów nie różniły się między komputerami zespołu.

## 19. Katalog problemów i rozwiązań

| # | Problem | Objaw | Rozwiązanie | Sekcja |
| --- | --- | --- | --- | --- |
| 1 | Wygasły, nieprzetworzony hold blokuje slot | 409 na wolnym w kalendarzu slocie | Hold najpierw przetwarza wygasłe holdy zasobu tą samą funkcją co budzik; widok slotów ignoruje `expires_at <= now` | 9, 7 |
| 2 | Webhook i budzik w tej samej chwili | Rezerwacja potwierdzona i wygasła albo zapłacona bez kodu | CAS z warunkiem na status i `hold_expires_at`; przegrany robi zwrot | 9, 10 |
| 3 | Proces pada po commicie, przed reakcją | Zapłacone bez kodu | Handlery w tej samej transakcji, efekty zewnętrzne jako zadania | 4 |
| 4 | Dwie wpłaty z dwóch kart | Podwójne obciążenie | Indeks „jedna opłacona na rezerwację” i automatyczny zwrot `duplicate` | 10 |
| 5 | Podwójne kliknięcie „Rezerwuj” | Drugi hold albo mylące 409 | `Idempotency-Key` | 9 |
| 6 | Blokada szkoły nachodzi na stały grafik | `23P01` przy zapisie dnia otwartego | Dwa constrainty: `layer <>` pozwala blokadom nachodzić na siebie | 6 |
| 7 | Propozycje terminów wskazują nową blokadę | Klient wybiera termin, który właśnie zablokowano | Propozycje liczone po wstawieniu nowych blokad i na żywo w `/r/:token` | 7, 9 |
| 8 | Zegar biznesowy w weryfikacji podpisu | Webhooki odrzucane po przewinięciu zegara | Dwa zegary: podpisy, ciasteczka, limity i ponowienia na czasie ściennym | 4 |
| 9 | Przewinięcie zegara o dni | Zdarzenia z czasem docelowym zamiast rzeczywistego, zła kolejność | Kroczenie po zadaniach z `ctx.now = run_at` | 4 |
| 10 | Seria przez zmianę czasu | Treningi przesunięte o godzinę po 28.03 | Rozwijanie w czasie lokalnym, test na tej dacie | 5 |
| 11 | Niejawna strefa procesu | Działa u nas, nie działa w CI albo u jury | `TZ=Pacific/Kiritimati` w testach, reguła ESLint | 5 |
| 12 | Hydratacja dat | Ostrzeżenia React, różne godziny | Jawna strefa w `Intl.DateTimeFormat` | 16 |
| 13 | Licznik w przeglądarce po przewinięciu zegara | Licznik pokazuje 14 min, a hold już wygasł | `server_now` i offset; przy zerze pytamy serwer | 16 |
| 14 | Kolizja PIN-ów na jednym zamku | Dwie grupy z tym samym kodem | `pin_lookup` i zwiększanie `pin_version` przy potwierdzeniu | 11 |
| 15 | Zamek offline przy wgrywaniu | Brak kodu na miejscu | Rekoncyliacja z ponowieniami, natychmiast po powrocie online; alert, jeśli kod nie dotarł 2 h przed startem (etap 2) | 11 |
| 16 | Światło gaśnie między rezerwacjami | Ciemno o 20:05 w trakcie drugiej rezerwacji | Wyzwalanie stanem | 12 |
| 17 | Feed dyspozytora gubi zdarzenia | Brak alertu na liście | Zakładka 30 s i deduplikacja po id | 12 |
| 18 | `server-only` w workerze lub teście | Błąd przy imporcie | `server-only` tylko w `src/server`, reszta chroniona przez dependency-cruiser | 3 |
| 19 | Dane z bazy poza `<Suspense>` | Błąd blocking-route w buildzie | `<Suspense>` albo `instant = false`, `next build` w CI od początku | 15 |
| 20 | Brak typów `RouteContext` w CI | `tsc` nie przechodzi | `next typegen` przed `tsc` | 2 |
| 21 | Pula połączeń mnożona przez hot reload | `too many clients` w dev | Pula trzymana w `globalThis` w `src/core/db.ts` | 2 |
| 22 | Ręczne constrainty znikają | Podwójne rezerwacje po regeneracji migracji | Test integracyjny sprawdzający `pg_constraint` | 6 |
| 23 | Wywołanie bramki w transakcji | Długie transakcje, locki | Sesja bramki tworzona po commicie, zwroty jako zadania | 9, 10 |
| 24 | Zajmowanie slotów zmyślonymi e-mailami | Puste sloty zablokowane | Limit na IP, limit na e-mail, hold 5–30 min; CAPTCHA jako następny krok | 9 |
| 25 | Zmiana ścieżki w planie przy aktywnych grantach | Kod na zamku, którego już nie ma w planie | Publikacja odrzucana (`paths_in_use`) w MVP | 14 |
| 26 | Usunięcie blokady szkoły | Klient z `conflicted` nie wie, co się stało | Bez automatycznego przywracania; decyzja w README | 7 |
| 27 | Windows w zespole | `&` w skryptach, CRLF, różne Node | `concurrently`, `.gitattributes`, `engines` i `.nvmrc` | 2, 18 |
| 28 | Zadanie, które zawsze wybucha | Kolejka stoi | Osobna transakcja na zapis błędu, backoff, `failed` po 5 próbach | 4 |
| 29 | Pętla zdarzeń | Przepełnienie stosu, wisząca transakcja | Limit głębokości 8 | 4 |
| 30 | Wycena przez granicę wierszy cennika | Różnica groszy między widokiem a płatnością | Jedna funkcja `quote` i jedno zaokrąglenie; cena zapisana w rezerwacji, nie liczona ponownie | 8 |

## 20. Kolejność pracy i podział

### H0–H1: wszyscy razem, zamrożenie kontraktów

Pliki, które po tej godzinie zmienia się tylko po uzgodnieniu z resztą:

- `src/contracts/` (żądania, odpowiedzi, kody błędów, mapa zdarzeń),
- `src/db/schema/` i migracja z `EXCLUDE`,
- `src/core/ctx.ts`, `events.ts`, `jobs.ts`, `clock.ts`,
- `src/composition.ts` (lista handlerów, nawet jeśli puste),
- sygnatury publicznych funkcji z sekcji 7–11 (puste implementacje rzucające `not_implemented`).

W tej godzinie też `.gitattributes`, `engines`, docker compose z Postgresem, CI z `typecheck`, `lint` i `next build`.

### H1–H6: cztery tory równolegle

| Osoba | Zakres | Gotowe, gdy |
| --- | --- | --- |
| A | Rdzeń (zegar, zadania, emit), kalendarz, rezerwacje: hold, wygaśnięcie, potwierdzenie | Test wyścigu i test wygaśnięcia przechodzą |
| B | Płatności, testowa bramka z podpisem, dostęp, PIN, sterownik i strona symulatora | Webhook potwierdza rezerwację, PIN otwiera bramę w symulatorze w oknie i nie otwiera poza nim |
| C | Portal: `/`, `/o/[slug]`, rezerwacja, `/r/[token]`. Podłączenie komponentów z makiet (`SlotGrid`, `DayStrip`, `HoldCountdown`, `Ticket`, `SeriesForm`) do API zamiast `lib/mock` | Ścieżka klika się do bramki na danych z seeda |
| D | Plany i ustawienia (ładowarka, błędy z linią), seed 5 obiektów, `/dev` z zegarem i resetem, logowanie do panelu | `docker compose up` daje działający seed, reset działa poniżej 3 s |

### H6: twardy checkpoint

S1 i S2 przechodzą w przeglądarce od początku do końca. Dopóki nie przechodzą, wszyscy pomagają w torze, który blokuje, i nikt nie zaczyna nowych funkcji.

### H6–H12

- A: S3 (przeliczanie blokad, konflikt, propozycje, rebook, zwrot) i S4 (podgląd i zakup serii).
- B: dyspozytor: alerty S6 i S7, światło S8, domofon, zdalne otwarcie.
- C: panel: formularze ustawień (gotowe w makietach: `WeeklyScheduleForm`, `DateBlocksForm`, `PriceTableForm`, `HoldDurationForm`), widok tygodnia rezerwacji (`WeekView`), dziennik.
- D: testy scenariuszy przez HTTP, README (decyzje, diagramy Mermaid, AI w projekcie), skróty na `/dev`.

### H12–H16

Lint i typy do zera, `next build` czysty, Playwright S1, nagranie zapasowego wideo S1 i S2, próba demo z zegarem, lista pytań jury z odnośnikami do kodu. Reszta czasu to zapas.

### Jeśli zespół odrzuci decyzje z krytyki

| Decyzja odrzucona | Co zmienić |
| --- | --- |
| Zostaje NestJS | Sekcje 2, 3, 15: `apps/api` z kontrolerami zamiast route handlerów, Next tylko jako front. Sekcja 4 bez zmian, bo rdzeń jest niezależny od frameworka |
| Zostaje CEL | Sekcja 14: dodatkowy krok kompilacji wyrażeń, sekcja `rules`, funkcje bez efektów ubocznych z modułów. Reszta bez zmian |
| Jedna rola zamiast dyrektora i operatora | Sekcje 14 i 15: kolumna `owner` zostaje w planie, ale nie ogranicza zapisu |

## 21. Założenia do sprawdzenia

1. **TTLock:** czy ten sam PIN można wgrać jako kilka kodów czasowych o rozłącznych okresach, czy blokada klawiatury po błędnych próbach działa sama i ile kodów mieści konkretny model (zakładamy 150).
2. **Brief:** czy jury oczekuje logowania Google/Apple dla mieszkańców (brief wymienia je w obszarze 02), czy wystarczy nasze uzasadnienie „tylko e-mail, minimalizacja danych”.
3. **Ferie zimowe 2027 w lubelskim:** daty do `dni_wolne_od_szkoly` w seedzie.
4. **Retencja `event_log`:** 12 miesięcy przyjęte jako założenie, do potwierdzenia przez MOSiR.
5. **Drizzle:** sposób opakowania błędów Postgresa w wersji 0.45 sprawdzić w pierwszej godzinie testem z `23P01`. Pomocnik `pgCode` przechodzi łańcuch `cause`, więc działa w obu wariantach.
