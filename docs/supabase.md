# Supabase (produkcja)

Baza produkcyjna to Postgres 17 w Supabase (projekt `rrnnhdsqpqfujxoggnrs`, region eu-west-1). Aplikacja łączy się z nią
wyłącznie przez `pg` + Drizzle z poziomu serwera; nie korzysta z Data API (PostgREST), Auth ani Storage.

## Połączenia

| Proces | Adres | Dlaczego |
| --- | --- | --- |
| Web (Vercel) | transaction pooler, port **6543** | krótkie połączenia serverless; używamy tylko `pg_advisory_xact_lock` i transakcji |
| Worker (`src/worker.ts`) i `npm run db:migrate` | session pooler, port **5432** (ten sam host) | `runDueJobs` trzyma sesyjne blokady advisory (`pg_advisory_lock*`), które nie działają przez transaction pooler |

TLS jest weryfikowany względem certyfikatu Supabase Root 2021 CA zaszytego w `src/core/supabase-ca.ts` (ważny do 2031-04-26).
Dla hostów `*.pooler.supabase.com` i `*.supabase.co` `src/core/db-config.ts` ustawia `ssl: { ca, rejectUnauthorized: true }` i usuwa `sslmode` z URL.
Nie dopisuj `sslmode=` do `DATABASE_URL`.

## Migracje

Jedno źródło prawdy: migracje Drizzle w `src/db/migrations`. Nie używaj `apply_migration` z MCP Supabase, bo rozjedzie historię (`drizzle.__drizzle_migrations`).

```sh
DATABASE_URL='<session pooler URI>' APP_URL=... SESSION_SECRET=... npm run db:migrate
```

Jednorazowo przed pierwszą migracją na nowym projekcie: `CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA extensions;`
(migracja `0001` ma `IF NOT EXISTS`, więc wtedy rozszerzenie nie ląduje w `public`).

## Bezpieczeństwo

- Migracja `0006_rls_lockdown` włącza RLS na wszystkich tabelach `public` **bez żadnych polityk** i odbiera `anon`/`authenticated` wszystkie uprawnienia (także domyślne dla nowych obiektów).
  Anon key nie odczyta ani nie zapisze niczego; serwer łączy się jako właściciel (omija RLS).
- Test `tests/integration/rls.int.test.ts` wywala CI, jeśli nowa tabela nie ma RLS. Po `CREATE TABLE` w nowej migracji dodaj `ALTER TABLE ... ENABLE ROW LEVEL SECURITY`.
- Advisor Supabase pokaże INFO `rls_enabled_no_policy` dla każdej tabeli. To zamierzone (deny by default).
- Sekrety produkcyjne (`SESSION_SECRET`, `PIN_SECRET_V1`, `PIN_LOOKUP_SECRET`, `TOKEN_PEPPER`, `MOCK_GATEWAY_SECRET`) są w zmiennych Vercel (Production). `PIN_LOOKUP_SECRET` i `TOKEN_PEPPER` są częścią zapisanych skrótów: ich zmiana unieważnia istniejące PIN-y i linki `/r/<token>`.

## Worker i konta pracowników

Supabase Cron uruchamia co minutę POST /api/internal/jobs przez pg_net. Zastosuj scripts/schedule-worker.sql po utworzeniu sekretu mosir_worker w Vault. Ustaw tę samą wartość jako WORKER_SECRET na Vercelu, a WORKER_DATABASE_URL skieruj na session pooler. Przeterminowane zadania są odbierane przy kolejnym przebiegu kolejki.

Panel pracownika weryfikuje e-mail i hash scrypt z `staff_user.password_hash`; hasła nie są przechowywane w konfiguracji Vercel. Migracja `0008_staff_auth.sql` dodaje pola uwierzytelniania; istniejące konta bez hasha nie mogą logować się hasłem. Automatyczne zaproszenia i ustawianie hasła pierwszego operatora należą do kolejnego etapu. `SESSION_SECRET` podpisuje sesje, a opcjonalny `SESSION_SECRET_PREVIOUS` pozwala zweryfikować stare podpisy podczas rotacji. Nie uruchamiaj seeda kont demo na produkcji. Publiczna bramka symuluje płatność po otwarciu podpisanego linku otrzymanego przy rezerwacji.
