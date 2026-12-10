# Krytyka architektury i proponowana wersja MVP

Przegląd dokumentów `docs/Tab_1.md` (wizja) i `docs/Specyfikacja_architektury.md` względem briefu MOSiR (`.agents/skills/mosir-domain/references/challenge-brief.md`) i czasu do zgłoszenia (11.12, 10:00). Kodu tu nie ma, są decyzje do podjęcia przez zespół.

## Werdykt

Projekt jest przemyślany jak na produkt, ale za duży na około 20 godzin pracy 4 osób. Do tego ma dwa błędy merytoryczne względem briefu, które kosztują punkty za trafność.

Fundamenty są dobre: `EXCLUDE` w Postgresie, rozwinięte terminy serii, budziki w bazie, stan pożądany i zgłoszony dla zamków, sztuczny zegar, idempotentne webhooki. Problemem jest wszystko, co zbudowano wokół nich: własny DSL z CEL, Monaco, dry-run, silnik reguł, dwa frameworki, monorepo z kilkunastoma pakietami, CMS z aktualnościami, wyszukiwarka z geolokalizacją. Spec opisuje około 22 tabel, około 50 endpointów i około 25 ekranów. Jury woli jeden przepływ od początku do końca niż sześć niedokończonych ekranów.

## Problemy, od najważniejszego

### 1. Trafność: marketplace zamiast modelu mieszanego

- W docs szkoła ustala ceny, godziny sprzedaży, płatności i zwroty. Brief mówi, że MOSiR jest operatorem i prowadzi sprzedaż i rezerwacje, a szkoła ustala godziny zastrzeżone, remonty i dni otwarte. Opisany model to Rzeszów i Booksy, a nie Tarnowskie Góry.
- Usunięta rola dyrektora („nie ma osobnej roli dyrektora”). Brief wymienia dyrektora jako użytkownika, a scenariusz S3 brzmi „Dyrektor dodaje dzień otwarty”.
- Dyspozytor jest dopiero w etapie 2, choć brief opiera się na modelu „jeden dyspozytor na kilka obiektów” (3 etaty zamiast 12). To najlepiej wyglądający fragment demo.

**Poprawka:** dwuwarstwowy kalendarz to kalendarz z dwoma właścicielami. Każde ustawienie w planie dostaje pole `owner: school | operator`.

- **Dyrektor** edytuje tylko `blokady_szkoly` i widzi dziennik wejść.
- **Operator MOSiR** ustala godziny, cennik, plan, urządzenia i ma dashboard dyspozytora.

### 2. Zakres a czas

| Element | Koszt | Wartość dla jury |
| --- | --- | --- |
| CEL i silnik reguł z `wait` | wysoki; jedyna reguła w przykładowym planie to „powiadom admina o konflikcie” | prawie zero, bo to może być zachowanie domyślne |
| Monaco i `monaco-yaml` w Next 16 z Turbopackiem | web workery i konfiguracja | niska |
| Dry-run, czyli odtwarzanie zdarzeń z tygodnia | wysoki | zero |
| Aktualności, artykuły, dyscypliny, upload zdjęć, komunikaty, `/moje-rezerwacje`, ICS | 5–8 ekranów i endpointów | zero, bo nie ma ich w żadnym scenariuszu |
| Geolokalizacja i sortowanie „najbliżej wolne” przy 5 obiektach | średni | niska |
| Zwroty częściowe zależne od czasu | średni | niska |
| 4 strategie poświadczeń (`native`, `gateway`, `token`, `manual`) | średni | używana jest tylko `native` |

### 3. Stack: dwa frameworki, monorepo i sprzeczność w dokumentach

- W repo jest już scaffold Next 16 na npm w katalogu głównym. Spec zakłada pnpm workspaces, `apps/api` w NestJS, `apps/web` i około 12 pakietów. Samo ustawienie buildów (import pakietów TS z workspace'u do Nesta, `transpilePackages`, project references, CORS i sesja między portami 3000 i 4000) to kilka godzin.
- Sekcja Stack uzasadnia NestJS przez `@nestjs/event-emitter` jako szynę i `@nestjs/schedule` jako zegar. Spec mówi z kolei, że silnik nie zależy od Nesta, ma własną szynę, budziki w bazie i sztuczny zegar. `@nestjs/schedule` działa na prawdziwym czasie, więc ze sztucznym zegarem się nie łączy. Z Nesta zostaje samo DI.
- Granice modułów można wymusić bez monorepo: jeden pakiet, katalogi jako moduły, `dependency-cruiser` albo `no-restricted-imports`.

### 4. Szyna w pamięci po commicie gubi reakcje

W F2 i F3 zdarzenie trafia do `event_log` w transakcji, a słuchacze dostają je po commicie, w pamięci procesu. Jeśli proces padnie między commitem a dostarczeniem, płatność jest `paid`, rezerwacja `confirmed`, a Dostęp nigdy nie aktywuje grantu: klient zapłacił i nie ma kodu. Zdanie „po restarcie silnik nadrabia” jest prawdziwe tylko dla budzików, nie dla reakcji z szyny.

**Poprawka:** opisana niżej w części o architekturze. Synchroniczne handlery działają w tej samej transakcji, a efekty uboczne są zapisywane jako wiersze w tabelach.

### 5. Hold, `EXCLUDE` i wyścigi

- **Leniwe wygaszanie nie działa z `EXCLUDE`.** Wygasły hold, którego budzik jeszcze nie odpalił, ma `active = true` i blokuje INSERT. Przed wstawieniem holda trzeba w tej samej transakcji wyłączyć wygasłe holdy na tym zasobie. Zasada „moduł nie czyta tabel innego modułu” tego zabrania, bo `calendar_entry` nie zna `hold_expires_at`. Rozwiązanie: kolumna `calendar_entry.expires_at`.
- **Webhook `paid` i budzik `hold.expired` w tej samej chwili.** Potwierdzenie musi być compare-and-set: `UPDATE reservation SET status = 'confirmed' WHERE id = $1 AND status = 'held' AND hold_expires_at > $now`. Jeśli zmieni się 0 wierszy, robimy zwrot.
- **Kilka płatności na jedną rezerwację.** `/manage/:token/pay` tworzy nową sesję, więc dwie karty przeglądarki dają dwie wpłaty. Potrzebny jest częściowy unikalny indeks `(reservation_id) WHERE status = 'paid'` albo automatyczny zwrot nadwyżki.
- **Spóźniona wpłata.** Mock-bramka powinna odrzucać płatność po `hold_expires_at`, tak jak prawdziwe bramki z ważnością sesji. Wtedy gałąź „wpłata po wygaśnięciu” jest rzadka, a nie typowa.
- **409 czy 422.** Naruszenie `EXCLUDE` (kod 23P01) nie mówi, czy kolizja była ze szkołą, czy z rezerwacją. Trzeba dopytać bazę, z czym nachodzi nowy przedział.

### 6. Prisma i `tstzrange`

Prisma nie obsługuje `tstzrange` (pole byłoby `Unsupported`), więc cały moduł Kalendarza szedłby przez surowy SQL. Lepiej trzymać dwie kolumny `timestamptz` i zrobić constraint na wyrażeniu:

```sql
EXCLUDE USING gist (
  resource_id WITH =,
  tstzrange(starts_at, ends_at, '[)') WITH &&
) WHERE (active)
```

Prisma czyta wtedy zwykłe `DateTime`, a surowy SQL jest tylko w migracji. Tak samo `access_grant.windows`: tabela podrzędna zamiast tablicy zakresów.

### 7. Pojemność: teza „zero `if basen`” nie wytrzymuje pytania

`EXCLUDE (facility_id ...)` oznacza jedną rezerwację na obiekt w danej chwili. Basen ma tory i wejścia indywidualne, czyli pojemność większą niż 1. Docs twierdzą, że basen „da się opisać planem”, ale niezmiennik w bazie na to nie pozwala.

**Poprawka teraz, póki jest tania:** tabela `resource`, gdzie obiekt ma 1..n zasobów (Orlik ma boisko, basen tory 1..6), i `EXCLUDE` na `resource_id`.

### 8. Symulator nie może umieć więcej niż prawdziwy zamek

„Jeden PIN z dowolną listą okien, z której wycinamy terminy kolizyjne” to możliwość `sim-smartlock`. Według naszej wiedzy (do potwierdzenia w dokumentacji TTLock) prawdziwy zamek ma kody czasowe z jednym zakresem, cykliczne według dni tygodnia i jednorazowe, a własne PIN-y są unikalne na zamku. Jeśli symulator umie więcej niż sprzęt, demo wprowadza w błąd. Trzeba albo ograniczyć symulator do możliwości TTLocka, albo powiedzieć wprost, że seria z wyjątkami to wiele kodów czasowych (z limitem około 150 na zamek).

### 9. Drobniejsze

- **Sztuczny zegar** trzymany w pamięci procesu znika przy restarcie i nie działa przy dwóch procesach. Trzymamy go w bazie. Reset demo to reseed plus ustawienie zegara, a nie przewijanie wstecz.
- **Logowanie wyborem użytkownika z seeda** musi być dostępne tylko przy `DEV_MODULES=1`.
- **Zajmowanie slotów bez płacenia:** limit 3 holdów na e-mail obchodzi się zmyślonymi adresami. Uczciwa odpowiedź dla jury: limit na IP, krótki hold, CAPTCHA w następnym kroku.
- **PIN z `HMAC(sekret, grant)`:** rotacja sekretu zmienia PIN-y, które już są na zamkach. Potrzebny jest `key_version` w grancie.
- **`cacheComponents: true`** w `next.config.ts`: dostępność i zegar nie mogą trafić do cache. Przed pierwszą stroną z kalendarzem trzeba sprawdzić w `node_modules/next/dist/docs/`, jak Next 16 oznacza dane dynamiczne.

## Co zostaje bez zmian

- `EXCLUDE` na jednej tabeli dla warstwy szkoły, holdów i rezerwacji. To odpowiedź na pytanie o dwie osoby na jednym slocie.
- Rozwinięte terminy serii, z konfliktem i anulowaniem per termin.
- Budziki w tabeli z `dedupe_key`.
- `credential_assignment` ze statusami `to_install` i `installed` plus reconciler jako odpowiedź na „zamek offline”.
- Token zarządzania trzymany jako hash, PIN nieprzechowywany jawnie, `causation_id` i `correlation_id` w dzienniku.
- Sekcje z odpowiedziami na pytania jury (awarie, wąskie gardła, praca z AI), do przeniesienia do README.

## Proponowana architektura

Jedna aplikacja Next 16 (scaffold już stoi), jeden proces worker i Postgres.

```
app/
  (portal)/            obiekt → kalendarz → rezerwuj → /r/[token]
  panel/               dyrektor: blokady | operator MOSiR: godziny, cennik, rezerwacje
  dyspozytor/          5 obiektów: zamki, baterie, alerty, światło, domofon (S6–S8)
  dev/                 symulator zamków, zegar, mock-bramka, skrzynka maili (DEV_MODULES)
  api/v1/**/route.ts   cienkie adaptery: walidacja zod → use case → JSON
src/
  core/        zegar (w bazie), Ctx { tx, now, emit }, budziki, event_log, błędy
  modules/
    calendar/  domain/ (overlaps, sloty, warstwa szkoły)   app/ (occupy, release, freeSlots)
    pricing/   domain/ quote()   ← czyste funkcje, moduł wzorcowy do README
    booking/   domain/ (maszyna stanów, rozwijanie serii)   app/ (hold, confirm, expire, conflict)
    payments/  PaymentProvider (interfejs) + mock/
    access/    domain/ (PIN, okna)   app/ (grant, reconcile)   DeviceDriver + sim/
    dispatch/  alerty (5 prób, bateria), światło end + 5 min, domofon
    notify/    email_outbox
  plans/       zod składany ze schematów sekcji modułów, YAML → model obiektu, błędy z linią
  db/          schemat, migracje (EXCLUDE w SQL), seed deterministyczny
worker.ts      pętla co 1 s: budziki → outbox maili → reconciler zamków
```

### Kluczowe decyzje

1. **Zdarzenia.** `ctx.emit()` zapisuje zdarzenie do `event_log` i synchronicznie, w tej samej transakcji, woła handlery zarejestrowane w jednym pliku składającym system. Zmiany stanu (na przykład `confirmed` → aktywacja grantu) są przez to atomowe. Efekty uboczne (mail, komenda do zamka) to wiersze w `email_outbox` i `credential_assignment`, które worker przetwarza z ponawianiem. Szyny w pamięci nie ma i restart niczego nie gubi. Moduły się nie importują, bo łączy je plik składający. Przy skalowaniu `event_log` staje się outboxem dla brokera, a interfejs zostaje ten sam.
2. **`Ctx` przekazywany jawnie** do każdego use case'u, bez `AsyncLocalStorage`. Łatwiej pokazać jury, gdzie jest transakcja.
3. **Czas.** Zegar trzymany w bazie jako przesunięcie. `POST /dev/clock/advance` ustawia przesunięcie i od razu wywołuje `runDueTimers()` w tym samym żądaniu, po kolei według `fire_at`, każdy budzik w osobnej transakcji z `FOR UPDATE SKIP LOCKED`. Worker robi to samo w pętli i nic nie odpali się dwa razy.
4. **Plan to YAML sprawdzany zod-em, bez CEL.** Każdy moduł eksportuje schemat swojej sekcji, `extends` to głębokie scalenie, a ścieżkę błędu zod na numer linii mapuje biblioteka `yaml` z `LineCounter`. Zamiast reguł w CEL są typowane sekcje, na przykład `lighting: { device, before: 10m, after: 5m }`. Demo rozszerzalności zostaje: sekcja `lighting:` bez modułu dispatch daje błąd „wymaga modułu Dyspozytor”.
5. **Formularze panelu generowane z `settings`**, ale tylko 4 typy: `weekly_schedule`, `date_blocks`, `price_table`, `duration`. Każde ustawienie ma `owner`, więc każda rola widzi tylko swoje pola.
6. **Kalendarz:** `calendar_entry(resource_id, starts_at, ends_at, kind, source_id, active, expires_at)` z `EXCLUDE`. Hold w transakcji: najpierw wyłączenie wygasłych wpisów na zasobie, potem INSERT. Potwierdzenie płatności przez compare-and-set.

## Cięcia zakresu

| Decyzja | Elementy |
| --- | --- |
| Wylatuje | NestJS, pnpm monorepo, CEL i silnik reguł, dry-run, Monaco (zostaje pole tekstowe, „Sprawdź” i błędy z linią), aktualności i artykuły, słownik dyscyplin, upload zdjęć (zdjęcia z seeda), komunikaty, ICS, `/moje-rezerwacje`, geolokalizacja, zwroty częściowe, 3 z 4 strategii poświadczeń, Testcontainers (Postgres z compose), Mailpit (strona `/dev/inbox` czytająca `email_outbox`) |
| Upraszczamy | Wyszukiwarka to lista obiektów z filtrem typu i najbliższymi wolnymi slotami. Superadmin łączy się z operatorem MOSiR |
| Dochodzi | Minimalny dashboard dyspozytora: S6 (licznik na `credentials.rejected`), S7 (suwak baterii w symulatorze plus alert), S8 (budzik `end + 5m` gaszący światło) |

## Kolejność pracy dla 4 osób

| Godziny | Co | Kto |
| --- | --- | --- |
| H0–1 | Migracja z `EXCLUDE`, `Ctx`, zegar, budziki, nazwy zdarzeń, sygnatury publicznych funkcji modułów, szkielet seeda | wszyscy |
| H1–6 | Calendar i booking z testem wyścigu (dwa równoległe holdy, dokładnie jeden wygrywa) | A |
| H1–6 | Payments mock, webhook z HMAC, access, PIN, symulator zamka | B |
| H1–6 | Portal: kalendarz, rezerwacja, bramka, bilet (na kontraktach API) | C |
| H1–6 | Ładowarka planu, seed 5 obiektów, panel dyrektora z blokadami | D |
| H6 | **Checkpoint:** S1 i S2 przechodzą przez UI. Dopóki nie przechodzą, nikt nie zaczyna niczego nowego | wszyscy |
| H6–12 | S3, S4, dashboard dyspozytora (S6–S8) | podział wg postępów |
| H12–16 | README z decyzjami, diagramy Mermaid, testy E2E S1 i S2 po API, lint do zera, `docker compose up` jedną komendą, zapasowe nagranie demo | podział wg postępów |

## Decyzje do potwierdzenia przez zespół

1. **Tylko Next plus worker zamiast Next z NestJS.** NestJS nic tu nie wnosi poza DI, a kosztuje kilka godzin konfiguracji.
2. **YAML z zod i typowanymi sekcjami zamiast CEL.** Cofa to ustalenie z `Tab_1.md`, ale bez tego nie zmieścimy się w czasie.
3. **Przywrócenie roli dyrektora** (tylko warstwa szkoły) i oddanie cennika oraz godzin operatorowi MOSiR. To jedno pole `owner` w modelu ustawień i bezpośrednia odpowiedź na brief.
