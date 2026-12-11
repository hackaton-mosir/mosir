<div align="center">

# Sport po dzwonku

**Szkolne boiska, sale i baseny dla mieszkańców Lublina — po ostatnim dzwonku.**

Rezerwacja bez konta · płatność · bilet z PIN-em do zamka · panel dyspozytora MOSiR

[![Next.js 16](https://img.shields.io/badge/Next.js-16-000?logo=nextdotjs)](https://nextjs.org)
[![React 19](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![PostgreSQL 16](https://img.shields.io/badge/PostgreSQL-16-4169e1?logo=postgresql&logoColor=white)](https://www.postgresql.org)
[![Docker Compose](https://img.shields.io/badge/uruchomienie-docker%20compose%20up-2496ed?logo=docker&logoColor=white)](#-szybki-start)

[**Wersja online**](https://mosir-alpha.vercel.app) · [Szybki start](#-szybki-start) · [Konta testowe](#-konta-testowe) · [Scenariusze S1–S9](#-scenariusze-krok-po-kroku) · [Decyzje projektowe](#-decyzje-projektowe) · [Testy](#-testy-i-jakość)

<sub>MVP na hackathon MOSiR Lublin × Techni Schools</sub>

</div>

<table>
  <tr>
    <td width="28%" align="center"><img src="docs/img/bilet.png" alt="Bilet z PIN-em na telefonie" /><br /><sub>Bilet z PIN-em na telefonie</sub></td>
    <td width="72%" align="center"><img src="docs/img/dyspozytor.png" alt="Panel dyspozytora" /><br /><sub>Panel dyspozytora: urządzenia, alerty, domofon i światło</sub></td>
  </tr>
</table>

## W skrócie

**Problem.** Szkolne obiekty sportowe mogą służyć mieszkańcom po lekcjach, ale rezerwacja, opłata i przekazanie klucza wymagają obsługi. Szkoła musi przy tym zachować pierwszeństwo do własnego obiektu, również po zmianie grafiku.

**Rozwiązanie.** Aplikacja łączy kalendarz szkoły i operatora MOSiR z rezerwacją bez konta. Mieszkaniec opłaca termin w testowej bramce i otrzymuje bilet z PIN-em do wskazanych zamków. Dyspozytor widzi urządzenia, alerty, wezwania z domofonu i oświetlenie kilku obiektów na jednym ekranie.

| Kto | Co robi w aplikacji | Gdzie |
| --- | --- | --- |
| **Mieszkaniec, klub, grupa** | Szuka wolnego terminu na liście lub mapie, rezerwuje pojedynczo albo seriami, płaci, wchodzi PIN-em, potwierdza stan obiektu i zgłasza szkody | [Portal](http://localhost:3000/), [mapa](http://localhost:3000/mapa), link `/r/<token>` z biletu |
| **Dyrektor szkoły** (`school_admin`) | Ustala godziny, ceny, przerwy, długość PIN-u i blokady szkolne; edytuje plan obiektu; anuluje terminy ze zwrotem | [Panel](http://localhost:3000/panel), [kalendarz roku szkolnego](http://localhost:3000/panel/obiekty/sala-husarska/grafiki) |
| **Operator MOSiR** | Dopuszcza szkoły i obiekty, zarządza kontami, obsługuje alerty, zadania serwisowe, zdalne otwarcia i kody serwisowe, pobiera raport dla gminy | [Dyspozytor](http://localhost:3000/dyspozytor), [konta](http://localhost:3000/panel/konta), [raport](http://localhost:3000/panel/raport) |

> [!NOTE]
> Płatności, zamki, światło, domofon i poczta są **symulatorami za interfejsami**: demo nie pobiera pieniędzy i nie steruje prawdziwym sprzętem. Najważniejsze widoki do oceny: [bilet po rezerwacji](http://localhost:3000/dev/poczta) (otwórz link z wiadomości „Twój bilet”) oraz [panel dyspozytora](http://localhost:3000/dyspozytor).

**Wersja online:** [mosir-alpha.vercel.app](https://mosir-alpha.vercel.app) (Vercel + Supabase). Portal ma tam katalog 60 obiektów Lublina obok pięciu obiektów pilotażu, a tryb demo jest włączony: zegar i reset na `/dev`, symulator zamków, skrzynka `/dev/poczta` i wybór konta demo przy logowaniu. Worker działa tam jako zadanie Supabase Cron uruchamiane co minutę, więc bilet w skrzynce i instalacja kodu na zamku mogą pojawić się z opóźnieniem. Scenariusze S1–S9 z dokładnymi godzinami i liczbami najpewniej przejść lokalnie według instrukcji poniżej.

## Spis treści

- [Szybki start](#-szybki-start) · [Praca lokalna bez Dockera](#praca-lokalna-bez-dockera)
- [Konta testowe](#-konta-testowe) · [Zaproszenia i personel](#zaproszenia-i-zarządzanie-personelem)
- [Scenariusze krok po kroku](#-scenariusze-krok-po-kroku): [S1](#s1--rezerwacja-płatność-bilet-i-wejście) · [S2](#s2--porzucona-płatność) · [S3](#s3--dyrektor-dodaje-dzień-otwarty) · [S4](#s4--seria-klubu-wtorki-i-czwartki) · [S5](#s5--check-in-i-szkoda-ze-zdjęciem) · [S6](#s6--pięć-błędnych-pin-ów) · [S7](#s7--bateria-18-obsługa-przez-dyspozytora) · [S8](#s8--domofon-i-światło-o-2105) · [S9](#s9--listopadowy-raport-dla-gminy)
- [Architektura](#-architektura) · [Model danych](#-model-danych)
- [Decyzje projektowe](#-decyzje-projektowe)
- [Bezpieczeństwo](#-bezpieczeństwo) · [Testy i jakość](#-testy-i-jakość)
- [AI w projekcie](#-ai-w-projekcie) · [Co dalej](#-co-dalej) · [Dokumenty](#-dokumenty)

## 🚀 Szybki start

Wymagania: Docker z Compose i wolny port 3000. Polecenie wykonaj w katalogu repozytorium:

```sh
docker compose up --build
```

Compose uruchamia Postgresa 16, jednorazową migrację i seed, serwer WWW oraz osobny worker. Poczekaj na zakończenie usługi `migrate` i start `web`, a potem otwórz [localhost:3000](http://localhost:3000/). Pierwszy build wymaga dostępu do rejestru obrazów i pakietów; samo demo działa lokalnie. Baza Compose jest wewnątrz sieci projektu, bez wystawionego portu.

> [!TIP]
> Po pierwszym seedzie zegar pokazuje **wtorek 15.12.2026, 17:00 w Europe/Warsaw** i biegnie dalej. „Reset demo” na [/dev](http://localhost:3000/dev) usuwa dane demonstracyjne, odtwarza seed i wraca do tej chwili. Zwykłe ponowne `docker compose up` zachowuje istniejący wolumen i stan. Inny port: `MOSIR_HTTP_PORT=3001 docker compose up --build`.

| Adres | Zastosowanie |
| --- | --- |
| [localhost:3000](http://localhost:3000/) | Portal mieszkańca: wyszukiwanie, obiekty, rezerwacja |
| [/mapa](http://localhost:3000/mapa) | Mapa obiektów z dostępnością (kafelki OpenFreeMap wymagają internetu) |
| [/panel](http://localhost:3000/panel) | Panel obsługi: obiekty, ustawienia, kalendarz roku szkolnego, rezerwacje i zdarzenia |
| [/panel/obiekty/sala-husarska/plan](http://localhost:3000/panel/obiekty/sala-husarska/plan) | Edytor planu obiektu: Przepływ, Wiadomości i dane, YAML |
| [/dyspozytor](http://localhost:3000/dyspozytor) | Panel operatora MOSiR |
| [/panel/raport](http://localhost:3000/panel/raport) | Raport miesięczny pilotażu i CSV |
| [/dev](http://localhost:3000/dev) | Zegar biznesowy, reset i skróty scenariuszy |
| [/dev/symulator](http://localhost:3000/dev/symulator) | Klawiatury, łączność, bateria, światło i domofon |
| [/dev/poczta](http://localhost:3000/dev/poczta) | Lokalna skrzynka z biletami i linkami do rezerwacji |
| [/dev/stan](http://localhost:3000/dev/stan) | Oczekujące zadania, aktywne holdy i stan kolejki |

### Praca lokalna bez Dockera

<details>
<summary>Node 22.13+, własny Postgres, <code>npm run dev</code></summary>

<br />

Potrzebujesz Node **22.13+**, npm i Postgresa z rozszerzeniem `btree_gist`. Przykład osobnej bazy developerskiej:

```sh
docker run --name mosir-dev-db -e POSTGRES_USER=mosir -e POSTGRES_PASSWORD=mosir -e POSTGRES_DB=mosir -p 5433:5432 -d postgres:16-alpine
npm ci
```

Utwórz `.env.local` z lokalnymi wartościami:

```dotenv
DATABASE_URL=postgres://mosir:mosir@localhost:5433/mosir
APP_URL=http://localhost:3000
DEV_MODULES=1
```

Prawdziwe maile: dodaj `RESEND_API_KEY` (i `MAIL_FROM` z domeną zweryfikowaną w Resend; testowy nadawca `onboarding@resend.dev` dostarcza tylko na adres właściciela konta). Bez klucza poczta trafia wyłącznie do [/dev/poczta](http://localhost:3000/dev/poczta); z kluczem i `DEV_MODULES=1` w oba miejsca. Wiadomości z planu obiektu (DSL: `messages`, `customer.notify`, `admin.notify`, `dispatcher.notify`, `ticket.resend`) idą tą samą drogą, patrz [jak-dziala.md](docs/dsl/jak-dziala.md#wiadomości-e-mail).

Flaga demo dopuszcza domyślne sekrety tylko do lokalnego uruchomienia. Pełny zestaw zmiennych opisuje [.env.example](.env.example); bez trybu demo każdy sekret musi mieć co najmniej 32 znaki. Jeśli port 5433 zajmuje już lokalny Postgres zespołu, użyj go zamiast tworzyć drugi kontener.

```sh
npm run db:migrate && npm run db:reset && npm run dev
```

| Polecenie | Działanie |
| --- | --- |
| `npm run dev` | Next.js i worker równolegle |
| `npm run db:seed` | Inicjuje pustą bazę; kompletny seed pomija |
| `npm run db:reset` | Odtwarza cały stan demo, usuwając dotychczasowe dane tej bazy |
| `npm run db:seed:catalog` | Dokłada fikcyjny katalog szkół i obiektów Lublina (gęsta mapa); idempotentny, publikuje obiekty tą samą drogą co onboarding w panelu. Scenariusze S1–S9 i liczby raportu dotyczą seeda podstawowego, bez katalogu |

Wdrożenie produkcyjne (Supabase, pooler, worker przez Supabase Cron, RLS) opisuje [docs/supabase.md](docs/supabase.md).

</details>

## 🔑 Konta testowe

Do panelu prowadzi [/panel/logowanie](http://localhost:3000/panel/logowanie). W portalu wejście jest oddzielone od nawigacji mieszkańca: przycisk **„Obsługa”** w górnym pasku na komputerze, a na telefonie **„Zaloguj się do panelu obsługi”** w zakładce „Moje rezerwacje” i **„Panel obsługi”** w stopce strony głównej.

Wszystkie konta seeda mają hasło **`sport-po-dzwonku-demo`**. Przy `DEV_MODULES=1` nad formularzem jest także **„Wybierz konto demo”**, czyli logowanie jednym kliknięciem.

| Konto | E-mail w seedzie | Uprawnienia |
| --- | --- | --- |
| Operator MOSiR | `operator@example.com` | Wszystkie obiekty, podgląd ustawień i planów, panel dyspozytora |
| Dyrektor SP 31 | `dyrektor.sp31@example.com` | Obiekty SP 31; wszystkie ustawienia i publikacja planów |
| Dyrektor IX LO | `dyrektor.lo9@example.com` | Obiekty IX LO; wszystkie ustawienia i publikacja planów |

Dyrektor = administrator obiektu = `school_admin`. W S3 oraz przy zmianie cen, godzin, przerw i planu zaloguj dyrektora właściwej szkoły. Na przykład Dyrektor SP 31 zmienia cennik sali Husarska w zakładce **Ustawienia**; operator widzi formularz z etykietą „Ustawienia ustala szkoła”.

Mieszkaniec i klub rezerwują **bez konta**, podając e-mail. Link `/r/<token>` z biletu daje dostęp do zarządzania konkretną rezerwacją; nie udostępniaj go innym. **„Moje rezerwacje”** wysyła jeden e-mail z nowymi linkami do przyszłych rezerwacji i tych zakończonych w ostatnich 30 dniach (jeden link na całą serię klubu). Poprzednie linki tracą ważność. Wiadomość wysyła worker przez Resend, a w demo jest dostępna też w `/dev/poczta`.

> [!IMPORTANT]
> Zalogowanie drugiej roli w tej samej przeglądarce zmienia sesję we wszystkich kartach. Do jednoczesnego pokazu dyrektora i operatora użyj osobnych profili przeglądarki.

<details>
<summary>Hasła, sesje i blokada kont</summary>

<br />

Hasło kont demo możesz zmienić przed seedowaniem przez `DEMO_STAFF_PASSWORD` (minimum 12 znaków). Seed oblicza jeden hash scrypt i używa go dla kont demo. Ponowne `npm run db:seed` uzupełnia brakujące hashe kont demo w istniejącej bazie, zachowując wcześniej zmienione hasła.

Logowanie produkcyjne korzysta z hashy w `staff_user.password_hash`. Po pięciu nieudanych próbach konto jest blokowane na 15 minut; wszystkie błędy danych logowania mają tę samą odpowiedź. Sesja trwa 12 godzin, a serwer sprawdza aktualną rolę, szkołę, status konta i `session_version` w bazie przy każdym żądaniu. Przycisk „Wyloguj na wszystkich urządzeniach” unieważnia wszystkie sesje konta. Opcjonalny `SESSION_SECRET_PREVIOUS` służy wyłącznie do weryfikacji podpisów podczas rotacji; nowe sesje podpisuje `SESSION_SECRET`.

</details>

### Zaproszenia i zarządzanie personelem

<details>
<summary>Konta personelu, pierwszy operator, reset hasła i onboarding obiektów</summary>

<br />

Operator zarządza kontami na [/panel/konta](http://localhost:3000/panel/konta): zaprasza pracownika e-mailem, wybiera rolę i szkołę, zmienia przypisanie, wyłącza i ponownie włącza konto. Administrator szkoły musi mieć szkołę; operator jej nie ma. Zaproszenie jest ważne **72 godziny**, ponowne wysłanie unieważnia poprzedni link. Nie można wyłączyć siebie ani pozbawić platformy ostatniego aktywnego operatora; blokada w Postgresie chroni też równoczesne zmiany.

Pierwszego operatora produkcyjnego utwórz po migracjach (zmienne połączenia i `APP_URL` w `.env.local`):

```sh
npm run staff:create -- --email operator@example.pl --role operator --name "Operator MOSiR"
# Administrator istniejącej szkoły:
npm run staff:create -- --email dyrektor@example.pl --role school_admin --school sp-31 --name "Dyrektor SP 31"
```

Skrypt wypisuje wyłącznie link `APP_URL/panel/haslo/<token>` do ustawienia hasła. Przekaż go adresatowi prywatnie; jest ważny 72 godziny. Nie wymaga hasła w zmiennych środowiskowych i nie wysyła maila. Konto z istniejącym adresem nie zostanie nadpisane.

Na stronie logowania wybierz **„Nie pamiętasz hasła?”**. Reset wysyła link ważny **1 godzinę**, najwyżej **3 razy na e-mail na godzinę** (trwały limit w Postgresie, zegar silnika). Odpowiedź jest identyczna dla znanego, nieznanego, wyłączonego i limitowanego adresu. Nowy reset unieważnia wcześniejsze niewykorzystane linki, także zaproszenia. Ustawienie hasła wymaga minimum 12 znaków i odrzuca popularne hasła; zużycie linku i zmiana hasha są jedną transakcją. Formularz loguje pracownika, odwołuje wcześniejsze sesje i czyści lockout. Zmiana roli, szkoły lub statusu konta również odwołuje sesje i linki do hasła. Maile `staff_invite` i `staff_password_reset` trafiają przez istniejący transport do Resend, a w demo także do `/dev/poczta`.

Operator na [/panel/szkoly](http://localhost:3000/panel/szkoly) dodaje szkoły i obiekty na bazie opublikowanego planu istniejącego obiektu. Nowy obiekt zaczyna jako nieaktywny, z domyślnymi ustawieniami wzorca. Administrator szkoły dostosowuje plan, ceny i grafiki; operator aktywuje obiekt po przeglądzie. Dezaktywowany obiekt znika z portalu i nie przyjmuje nowych rezerwacji ani przeniesień. Istniejące rezerwacje pozostają dostępne do obsługi; dezaktywacja nie anuluje ich automatycznie. Aktualny status jest sprawdzany także przy użyciu katalogu z cache.

</details>

## 🎬 Scenariusze krok po kroku

Wszystkie godziny są polskie. Zacznij od „Reset demo” na [/dev](http://localhost:3000/dev).

| | Scenariusz | Co pokazuje | Skrót na `/dev` | Testy |
| --- | --- | --- | --- | --- |
| **S1** | [Rezerwacja i wejście](#s1--rezerwacja-płatność-bilet-i-wejście) | Hold 15 min, płatność, bilet z PIN-em, zamek otwiera się tylko w oknie | 18:55, 20:10 | `H-S1`, `I-A2`, `E-S1` |
| **S2** | [Porzucona płatność](#s2--porzucona-płatność) | Hold wygasa, termin wraca do puli, kod nigdy nie trafia na zamek | +15 min | `H-S2`, `I-R5`, `I-R6` |
| **S3** | [Dzień otwarty](#s3--dyrektor-dodaje-dzień-otwarty) | Szkoła ma pierwszeństwo: konflikt, propozycje, przeniesienie lub zwrot | dyrektor | `H-S3`, `I-K3`–`I-K7` |
| **S4** | [Seria klubu](#s4--seria-klubu-wtorki-i-czwartki) | 14 dat, 10 wolnych, powody pominięć, jeden PIN i wiele okien | — | `H-S4`, `I-R9` |
| **S5** | [Check-in i szkoda](#s5--check-in-i-szkoda-ze-zdjęciem) | Potwierdzenie stanu, zdjęcie szkody, historia z poprzednim terminem | 20:00 | `I-S5`, `H-S5`, `E-S5` |
| **S6** | [Pięć złych PIN-ów](#s6--pięć-błędnych-pin-ów) | Alert `BRUTE_FORCE`, blokada klawiatury na 5 min | 5 złych PIN-ów | `I-D1` |
| **S7** | [Bateria 18%](#s7--bateria-18-obsługa-przez-dyspozytora) | Alert, zadanie serwisowe, zdalne otwarcie, kod serwisowy na 30 min | — | `I-D2`, `I-D5`, `I-D6` |
| **S8** | [Domofon i światło](#s8--domofon-i-światło-o-2105) | Wezwanie w panelu, światło gaśnie dokładnie o 21:05 | 21:04, 21:06 | `I-D4` |
| **S9** | [Raport dla gminy](#s9--listopadowy-raport-dla-gminy) | KPI listopada, porównanie z okresem sprzed pilotażu, CSV | — | `S9`, `E-S9` |

**Stan po resecie.** Seed obejmuje pięć obiektów: dwa Orliki, dwie sale i basen poza sprzedażą. Na Husarskiej we wtorek **19:00–20:00 jest wolne**, a 18:00–19:00 i 20:00–21:00 są opłacone. Sala SP 31 ma opłaconą sobotę 19.12, 10:00–11:30, dla `klub.orzel@example.com`. Na Kraśnickiej jest opłacone 20:00–21:00, bateria bramy ma 18%, a boczne wejście sali SP 31 jest offline. PIN-y mają po 4 cyfry na Husarskiej (Orlik i sala), po 6 na Kraśnickiej i w IX LO (sala i basen poza sprzedażą).

> [!TIP]
> **Pełny pokaz na jednym resecie:** S4 kroki 1–3 → S1 kroki 1–4 → S5 → S1 krok 5 → S2 → S3 → S7 bez testu wygaśnięcia → S6 → S8 → S9.
>
> **Zegar:** 17:00 → 18:55 → 20:00 → 20:10 → około 20:25 → 21:04 → 21:06. Nie można go cofać.
>
> S7 wykonaj przed S6, żeby blokada klawiatury nie zatrzymała próby kodu serwisowego. Osobny pokaz wejść S4 wymaga potem resetu. Po zmianie zegara odśwież otwartą stronę rezerwacji, jeśli jeszcze nie pobrała nowego stanu.

### S1 — rezerwacja, płatność, bilet i wejście

1. Na [Orliku Husarska](http://localhost:3000/o/orlik-husarska) zaznacz wtorek 15.12, **19:00–20:00**, a następnie „Rezerwuj” z ceną.
2. Wpisz np. `mieszkaniec@example.com`, zaakceptuj regulamin i kliknij „Rezerwuj i zapłać”. Powstaje hold na 15 minut; bramka otwiera się pod `/dev/bramka/<sessionId>`.
3. Kliknij **„Zapłać (BLIK)”**. Podpisany webhook potwierdzi płatność i rezerwację. Na `/r/<token>` pojawi się PIN o długości ustawionej przez administratora szkoły (4–8 cyfr, domyślnie 6; na Orliku Husarska w demo 4). Bilet trafi również do [/dev/poczta](http://localhost:3000/dev/poczta); zapis maila i instalację kodów wykonuje worker.
4. Na `/dev` kliknij **„S1 · wtorek 18:55”**. W [symulatorze Husarskiej](http://localhost:3000/dev/symulator?facility=orlik-husarska) wpisz PIN na zamkach „Brama” i „Zaplecze”, zatwierdzając klawiaturę. Oba zamki zwrócą „Otwarto zamek”. Okno wejścia to **[18:50, 20:05)**.
5. Najpierw wykonaj S5 o 20:00. Potem kliknij **„S1 · wtorek 20:10”** i ponownie użyj PIN-u. Zostanie odrzucony. Po końcu okna kod jest usuwany z urządzenia; przy urządzeniu offline samo okno nadal ogranicza ważność lokalnego kodu.

Testy: `H-S1`, `I-A2`, przepływ modułów w `flow-s1.int.test.ts`, przeglądarka `E-S1` w `tests/e2e/s1-browser.mjs`.

### S2 — porzucona płatność

1. Po S1, około wtorku 20:10, otwórz [Orlik Husarska](http://localhost:3000/o/orlik-husarska). Wybierz **środę 16.12, 19:00–20:00**, żeby nie rezerwować terminu już minionego. Środowe 18:00–19:00 jest zajęte w seedzie.
2. Podaj e-mail, zaakceptuj regulamin i przejdź do płatności. Na bramce kliknij **„Nic nie rób”** i zostaw ją otwartą w osobnej karcie.
3. Na `/dev` kliknij **„S2 · +15 min”**. Zegar jest teraz około 20:25. Żądanie przewinięcia wykonuje po drodze zaległe zadania.
4. Wróć do bramki, odśwież ją i kliknij **„Wróć do rezerwacji”**: zobaczysz „Termin wrócił do puli”. Środowe 19:00 znów jest wolne, grant jest unieważniony, a kod tej rezerwacji nigdy nie został zainstalowany na zamkach. Strona wygaśnięcia proponuje alternatywne terminy.

Testy: `H-S2`, `I-R5`, `I-R6`.

### S3 — dyrektor dodaje dzień otwarty

1. Na `/dev` kliknij **„S3 · dyrektor”**, wybierz **„Dyrektor SP 31”**. Na liście obiektów przy **Sali gimnastycznej SP 31** kliknij **„Ustawienia”** (albo otwórz [Ustawienia sali SP 31](http://localhost:3000/panel/obiekty/sala-husarska/ustawienia)).
2. W ustawieniu **„Zajęcia szkolne i wydarzenia”** kliknij **„Dodaj blokadę”**. Zachowaj istniejące wiersze. Ustaw „Od” na **19.12.2026 09:00**, „Do” na **19.12.2026 14:00**, opis publiczny na „Dzień otwarty”. Kliknij **„Zapisz zmiany”**.
3. Zapis zgłasza konflikt jednej rezerwacji. Na [stronie sali](http://localhost:3000/o/sala-husarska) sobotnie terminy w tym czasie są szkolne. W [/dev/poczta](http://localhost:3000/dev/poczta) znajdź wiadomość **„Wybierz nowy termin”** do `klub.orzel@example.com` i otwórz jej link zarządzania.
4. W sekcji „Terminy rezerwacji” wybierz jedną z aktualnych propozycji przyciskiem **„Wybierz”** albo użyj **„Zwrot pieniędzy”**. Propozycje są na stronie rezerwacji; mail zawiera odnośnik, nie ich listę. Przeniesienie zachowuje cenę i PIN oraz zmienia okno tego terminu.
5. Boczne wejście sali jest celowo offline: unieważnienie starego kodu i instalacja nowego czekają tam na łączność. Dla pokazu synchronizacji w [symulatorze sali](http://localhost:3000/dev/symulator?facility=sala-husarska) kliknij **„Połącz urządzenie (online)”**. Samo usunięcie blokady szkolnej nie przywraca automatycznie rezerwacji z konfliktem.

Testy: `H-S3`, `I-K3`–`I-K7`, `I-U1`. Ten scenariusz nie wymaga przesuwania zegara do soboty.

<details>
<summary>Krótsza droga przez kalendarz i anulowanie terminu przez personel</summary>

<br />

**Kalendarz.** Otwórz [tydzień 14–20 grudnia w grafikach sali SP 31](http://localhost:3000/panel/obiekty/sala-husarska/grafiki?tydzien=2026-12-14). W kolumnie **„Sb 19.12”** przeciągnij od 9:00 do 14:00. Okienko od razu pokaże kolizję z jedną rezerwacją. Wpisz opis „Dzień otwarty”, kliknij **„Zajęte przez szkołę”**, a potem **„Zapisz”** na dole ekranu. Kalendarz zapisuje tę samą blokadę co formularz w Ustawieniach, więc dalsze kroki 3–5 są takie same.

**Anulowanie przez personel.** W [kalendarzu sali SP 31](http://localhost:3000/panel/obiekty/sala-husarska/rezerwacje) operator lub dyrektor szkoły może kliknąć **„Anuluj termin”**, podać powód i zatwierdzić **„Anuluj i zwróć płatność”**. Dotyczy to także terminu z kolizją. Dyrektor widzi wyłącznie obiekty swojej szkoły, operator wszystkie. Wybrany termin znika z zajętości kalendarza (blokada szkoły nadal obowiązuje), dostęp jest unieważniany, a worker realizuje pełny zwrot za ten termin i powiadomienie. Pozostałe terminy serii pozostają aktywne. Powód i pracownik są zapisani w audycie, a dziennik i panel dyspozytora pokazują stały opis bez treści powodu. Testy: `staff-cancel.int.test.ts`, `panel.http.test.ts`.

</details>

### S4 — seria klubu, wtorki i czwartki

> [!WARNING]
> Zakup serii (kroki 1–3) wykonaj **po resecie o 17:00**, przed przesunięciem zegara w S1. Po S1/S2 pierwszy wtorkowy trening o 18:00 jest już przeszły, więc wynik 10/14 nie obowiązuje.

1. Otwórz [Salę gimnastyczną SP 31](http://localhost:3000/o/sala-husarska) i kliknij **„Co tydzień”**. Zaznacz **„wt” i „czw”**, godzinę **18:00**, czas gry **90 min**, zakres **15.12.2026–28.01.2027**.
2. Kliknij **„Sprawdź terminy”**. Otrzymasz **14 dat, z czego 10 wolnych**. Cztery pominięte daty mają powody: 17.12 jasełka, 24.12 Wigilia, 31.12 Sylwester, 14.01 zawody szkolne.
3. Podaj e-mail klubu, zaakceptuj regulamin i kliknij **„Rezerwuj i zapłać”**. Opłać serię przyciskiem „Zapłać (BLIK)”. Bilet obejmuje 10 terminów i jeden PIN, z osobnym oknem dla każdego terminu.
4. Opcjonalnie, do osobnego pokazu wejścia, połącz „Wejście boczne” w symulatorze sali. W `/dev` ustaw **15.12.2026 18:00**, sprawdź PIN na trzech zamkach ścieżki sali. Następnie ustaw **16.12.2026 18:00**: ten PIN zostanie odrzucony. Po takim pokazie wykonaj reset przed powrotem do wspólnego skryptu S1–S8.

Testy: `H-S4`, `I-R9` w `booking.int.test.ts`, `seed.int.test.ts`. Zakup ponownie sprawdza listę wolnych dat; zmiana od podglądu daje `series_changed` zamiast zakupu innego zestawu.

### S5 — check-in i szkoda ze zdjęciem

1. Po kroku 4 scenariusza S1 na [/dev](http://localhost:3000/dev) kliknij **„S5 · wtorek 20:00”**, przed przesunięciem do 20:10. S5 można też pokazać osobno po resecie. Jeśli zegar minął już 20:00, skrót nie zadziała; przed 21:05 nadal można wykonać check-in, później potrzebny jest reset.
2. W [/dev/poczta](http://localhost:3000/dev/poczta) otwórz bilet do `pilkarze.husarska@example.com` na **Orlik Husarska, 20:00–21:00**. Link `/r/<token>` pokazuje sekcję **„Stan obiektu”**.
3. Kliknij **„Potwierdzam stan obiektu”**. Check-in jest jednokrotny dla tego terminu. Następnie kliknij **„Zgłaszam szkodę”**, wpisz „Rozdarta siatka w bramce”, dodaj zdjęcie z aparatu lub plik [torn-net.png](tests/fixtures/torn-net.png) i kliknij **„Wyślij zgłoszenie ze zdjęciem”**. Można też zgłosić szkodę bez wcześniejszego potwierdzenia stanu. Na bilecie pojawi się własne zgłoszenie z miniaturą.
4. Zaloguj **Operatora MOSiR** i otwórz [/dyspozytor](http://localhost:3000/dyspozytor). Zobaczysz alert **„Zgłoszona szkoda”**. Na karcie Husarskiej rozwiń **„Historia szkód”**: data, opis, zdjęcie (kliknięcie powiększa), kod rezerwacji zgłaszającej i poprzedniej — po samym resecie **18:00–19:00**, `grupa.sasiedzka@example.com`. Jeśli wcześniej kupiono 19:00–20:00 w S1, historia wskaże tę nowszą rezerwację. E-mail poprzednika widzi tylko operator, dopóki rezerwacja nie została zanonimizowana.

Okno check-inu i zgłoszenia wynosi **[start − 10 min, koniec + 5 min)**, czyli tutaj **[19:50, 21:05)**, według zegara biznesowego. Działa również przez 5 minut po zakończeniu terminu. Poprzednik to ostatni potwierdzony lub zakończony termin na tym samym obiekcie, którego koniec nie przekracza początku zgłaszającego; pomijamy anulowane, wygasłe, konfliktowe i przeniesione terminy. Powiązanie zapisujemy przy zgłoszeniu, a e-mail odczytujemy na bieżąco, więc anonimizacja nie pozostawia kopii danych w historii.

Testy: `I-S5`, `H-S5`, [rules.test.ts](src/modules/incidents/domain/rules.test.ts). Mobilny przepływ z uploadem i historią: `BASE_URL=http://localhost:3000 node tests/e2e/incidents-browser.mjs` (resetuje demo, wymaga `DEV_MODULES=1`).

### S6 — pięć błędnych PIN-ów

1. Zaloguj **Operatora MOSiR** i otwórz [/dyspozytor](http://localhost:3000/dyspozytor).
2. Na `/dev` kliknij **„S6 · 5 złych PIN-ów”**. Skrót wysyła pięć losowych kodów na bramę Kraśnickiej; komunikat podaje liczbę odrzuceń. Możesz też ręcznie wpisać błędny kod pięć razy w [symulatorze Kraśnickiej](http://localhost:3000/dev/symulator?facility=orlik-krasnicka).
3. Po pięciu odrzuceniach w ciągu 10 minut panel pokaże alert **„Wiele nieudanych prób wejścia”** (`BRUTE_FORCE`), a klawiatura zablokuje się na 5 minut. Szósta próba nie tworzy drugiego otwartego alertu tego samego typu. Zdarzenia są widoczne w dzienniku.

Testy: `I-D1`, `sim.int.test.ts`.

### S7 — bateria 18%, obsługa przez dyspozytora

1. Zaloguj **Operatora MOSiR**. W [/dyspozytor](http://localhost:3000/dyspozytor) po resecie jest już alert **„Niska bateria”** (`LOW_BATTERY`) dla kłódki bramy Orlika Kraśnicka. W [symulatorze](http://localhost:3000/dev/symulator?facility=orlik-krasnicka) karta bramy pokazuje **18%**. Ponowne wywołanie progu: zmień baterię na 30%, zapisz, następnie na 18% i zapisz.
2. Przy alercie kliknij **„Przyjmij”**. W sekcji **„Zadania serwisowe”** jest otwarte zadanie z opisem i listą wyposażenia. Kliknij **„Przyjmij zadanie”** — przejdzie do realizacji i zapisze zalogowanego operatora. Listę można filtrować po statusie i obiekcie.
3. Na karcie obiektu wybierz zamek, wpisz **powód zdalnego otwarcia**, kliknij **„Otwórz zdalnie”**, a w oknie potwierdzenia **„Potwierdzam, otwórz”**. Worker wykona polecenie; sprawdź stan zamka i wpis „Operator otworzył zamek zdalnie” w panelu. Aktor i powód są zapisani w `event_log`; feed ich nie wyświetla. Zdalne otwarcie wymaga urządzenia online.
4. Kliknij **„Kod serwisowy”** na karcie obiektu, wybierz **„Brama”**, wpisz powód, np. „Wymiana baterii przez serwis”, kliknij **„Dalej”**, następnie **„Potwierdzam, wydaj kod”**. Zapisz jednorazowo pokazany PIN i godzinę ważności. Kod działa przez **30 minut zegara obiektów od wydania**, bez rezerwacji i tylko na wybranym punkcie.
5. Po wymianie baterii kliknij **„Zakończ”** przy zadaniu, wpisz notatkę, np. „Wymieniono baterię, sprawdzono zamek”, i kliknij **„Potwierdź wykonanie”**. Bateria w panelu i symulatorze wróci do **100%**, powiązany alert zniknie, a dziennik pokaże zakończenie zadania, raport baterii i rozwiązanie alertu. Zadanie pozostaje w historii (filtr „Zakończone”); anulowanie wymaga powodu i nie wymienia baterii.
6. Poczekaj na instalację kodu przez worker. W symulatorze wpisz PIN na bramie: otworzy się. Ten sam PIN na zamku zaplecza zostanie odrzucony. Jeśli wcześniej wykonano S6, poczekaj do końca pięciominutowej blokady klawiatury.

Opcjonalny test wygaśnięcia wykonaj po wspólnym pokazie: przesuń zegar `/dev` o 30 minut. PIN zostanie odrzucony także na bramie, a worker usunie go z zamka. Przed ponownym pokazem od 17:00 wykonaj reset. Przy wydaniu kodu na zamek offline instalacja czeka na łączność, ale koniec ważności się nie przesuwa.

Testy: `I-D2`, `I-D5`, `I-D6`, `service-tasks.int.test.ts`, `service-codes.int.test.ts`, `routes-dispatch.int.test.ts`.

### S8 — domofon i światło o 21:05

1. Otwórz panel dyspozytora w drugiej karcie i zostaw go otwartego podczas przewijania. Feed przy pierwszym odczycie pobiera tylko ostatnie 30 sekund, potem śledzi zdarzenia od zapamiętanego kursora. Na `/dev` kliknij **„S8 · 21:04”**. Na Kraśnickiej rezerwacja z seeda skończyła się o 21:00, ale światło jeszcze działa do 21:05.
2. W [symulatorze Kraśnickiej](http://localhost:3000/dev/symulator?facility=orlik-krasnicka) przy urządzeniu „Domofon” kliknij **„Naciśnij domofon”**. Jeśli urządzenie jest offline, wcześniej połącz je. Wezwanie z nazwą obiektu pojawi się w panelu dyspozytora; operator może zdalnie otworzyć wskazany zamek z powodem.
3. Kliknij **„S8 · 21:06”**. Światło jest wyłączone, a zdarzenie wyłączenia ma czas **21:05**, ponieważ przewijanie wykonuje zadania na ich granicach czasowych. Przy przyległych rezerwacjach system sprawdza cały aktualny grafik i nie gasi światła w trakcie kolejnego terminu.

Na karcie obiektu jest **„Kamera (symulacja)”**: scena z godziną zegara silnika, stanem światła i trwającą rezerwacją (godziny i krótki kod), więc dyspozytor widzi obiekt i rezerwację na jednym ekranie. Nad listą obiektów pasek wskaźników dnia: opłacone godziny, przychód, frekwencja potwierdzona wejściem PIN-em oraz szkody zgłoszone dziś z liczbą nierozwiązanych alertów. Dzień liczony jest w `Europe/Warsaw` według zegara silnika.

Testy: `I-D4`, `dispatch.int.test.ts`, `dispatch-kpis.int.test.ts`. Bezpośrednio po 21:00 panel nie powinien przedstawiać zakończonej rezerwacji jako trwającej.

### Dodatkowo: naruszenie zamka i tryb stałego otwarcia

**Naruszenie zamka.** W [symulatorze](http://localhost:3000/dev/symulator) na karcie zamka kliknij **„Naruszenie mechaniczne”**. W [/dyspozytor](http://localhost:3000/dyspozytor) pojawi się krytyczny alert **„Naruszenie zamka”** (`TAMPER`), zdarzenie w sekcji „Na żywo” i zadanie serwisowe z listą wyposażenia. Kolejne kliknięcia nie powielają otwartego alertu. Po przyjęciu i zakończeniu zadania alert zostaje zamknięty. Raport S9 i CSV mają osobną kolumnę „Naruszenie zamka”.

**Tryb stałego otwarcia (passage mode)** na czas lekcji wychowania fizycznego lub turnieju. W panelu dyspozytora przy zamku online wpisz powód, ustaw czas trwania w minutach (domyślnie 120, najwyżej 720) i kliknij **„Włącz stałe otwarcie”**. Karta pokaże godzinę końca, a w symulatorze przycisk **„Wejdź bez PIN-u”** otwiera zamek. Wcześniejsze zakończenie: powód i **„Zakończ stałe otwarcie”**. Automatyczne zamknięcie wykonuje worker o godzinie końca według zegara silnika; aktor i powód trafiają do `event_log`.

### S9 — listopadowy raport dla gminy

1. Zaloguj **Operatora MOSiR** i otwórz [Raport pilotażu](http://localhost:3000/panel/raport) z nawigacji panelu. Domyślny miesiąc to **listopad 2026**; wybór innego miesiąca zatwierdź przyciskiem „Pokaż raport”.
2. Sprawdź KPI, wykres wykorzystania i tabelę czterech obiektów dostępnych w sprzedaży: **552 h / 1062 h, 52%, 56 487,50 zł i 22 incydenty** (7 prób włamania, 8 niskich baterii, 7 offline). Basen „wkrótce” jest poza pilotażem i nie wchodzi do raportu ani historii sprzedaży.
3. Porównanie „przed pilotażem” to stałe, przykładowe wartości miesięczne dla tych samych czterech obiektów: **247 h, 23,3%, 24 930 zł i 25 incydentów**. Zmiana wykorzystania na ekranie wynosi **+28,7 p.p.**, liczby godzin **+123,5%**. To dane demonstracyjne, nie wyniki rzeczywistego pilotażu miasta.
4. Kliknij **„Pobierz CSV”**. Plik zawiera te same wyniki, sumę i wartości odniesienia; ma UTF-8 i polski separator `;`. CSV zapisuje procenty do dwóch miejsc: **51,98%** i **23,26%**, ekran do jednego. Dyrektor SP 31 widzi tylko swoje dwa obiekty, także w CSV i sumach.
5. Koszty: koszt miesięczny **13 547,32 zł**, koszt godziny udostępnionej **12,76 zł**, wykorzystanej **24,54 zł**, wynik **42 940,18 zł**. Koszty wynikają z jawnych założeń demonstracyjnych pokazanych w raporcie ([costs.ts](src/modules/reports/domain/costs.ts)): udział centrum zdalnego 1000 zł, energia i serwis 1800 zł (Orlik) / 2500 zł (sala), baterie 20/30 zł i prowizja bramki 1,5% przychodu na obiekt miesięcznie.

<details>
<summary>Skąd biorą się liczby raportu</summary>

<br />

Historia listopada powstaje deterministycznie (`mulberry32`, ziarno 42): 452 zakończone rezerwacje i płatności oraz 22 rozwiązane alerty. Jest wstawiana partiami bez odtwarzania dawnych zadań, maili, kodów i zajętości kalendarza; grudniowe S1–S8 pozostają dostępne. Obiekty z pustym `booking.types` w opublikowanym planie nie generują historii i nie wchodzą do sum ani mianownika wykorzystania. Ponowny seed uzupełni brakującą historię na istniejącym, kompletnym wolumenie demo; po aktualizacji starszej historii wykonaj reset demo.

Raport jest odczytem `event_log` (`occurrence.ended`, `alert.opened`) powiązanym z zakończonymi terminami, opłaconymi płatnościami i alertami. Powtórzone zdarzenia nie zwiększają wyników. Przychód przypisujemy do wykonanej usługi, niezależnie od daty wpłaty; termin przecinający granicę miesiąca jest dzielony proporcjonalnie. Nie jest to raport przepływów pieniężnych. Mianownik wykorzystania to suma godzin operatora pomniejszona o szkołę i zamknięcia w kalendarzu opublikowanego planu z aktualnie zapisanymi ustawieniami, pomnożona przez liczbę zasobów. Dodane blokady szkolne i zmiany godzin operatora są uwzględniane. Raport przelicza dostępność według obowiązującej konfiguracji także dla starszych miesięcy; pełne odtwarzanie wersji harmonogramu w czasie pozostaje dalszym krokiem. Tygodnie rozwijamy według lokalnych dni `Europe/Warsaw`, granice czasu są półotwarte `[start, end)`.

HTTP: `GET /api/v1/panel/reports?month=2026-11`, eksport: `&format=csv`. Obie odpowiedzi wymagają sesji personelu i są wyłączone z cache. Zakres szkoły pochodzi wyłącznie z podpisanej sesji.

</details>

Testy: [reports.int.test.ts](tests/integration/reports.int.test.ts), [reports.http.test.ts](tests/http/reports.http.test.ts), [aggregate.test.ts](src/modules/reports/domain/aggregate.test.ts). Mobilny widok, wybór miesiąca i pobranie CSV: `BASE_URL=http://localhost:3000 node tests/e2e/reports-browser.mjs` (wymaga aplikacji z seedem i `DEV_MODULES=1`).

## 🧱 Architektura

**TypeScript, Next.js 16 i React 19, Drizzle oraz PostgreSQL.** Modularny monolit ma dwa procesy korzystające z tego samego kodu i bazy. [Compose](docker-compose.yml) dodaje jednorazową usługę `migrate` przed startem aplikacji.

```mermaid
flowchart LR
  browser[Przeglądarka] --> web[web: Next.js — strony, Server Actions, HTTP API]
  web --> db[(PostgreSQL 16)]
  worker[worker: zadania co 1 s] --> db
  migrate[migrate: migracje i seed] --> db
  db --- state[job, event_log, rezerwacje, pamięć symulatora]
```

| Moduł | Odpowiedzialność |
| --- | --- |
| `booking`, `calendar`, `pricing` | Holdy, rezerwacje i serie, zajętość zasobów, cennik |
| `payments` | Sesje bramki mock, podpisane webhooki, zwroty |
| `access` | Granty, PIN-y z HMAC, przydziały okien, rekoncyliacja zamków |
| `dispatch`, `incidents` | Alerty, zadania serwisowe, domofon, światło; check-in i szkody |
| `plans`, `settings`, `dsl` | Wersjonowane plany obiektów w YAML, ustawienia szkoły, kompilator DSL |
| `notify`, `reports` | Bilety i wiadomości; raport miesięczny i CSV |

[src/composition.ts](src/composition.ts) rejestruje moduły i podpina porty. `ctx.emit()` zapisuje zdarzenie i wykonuje handlery synchronicznie w tej samej transakcji. Potwierdzenie płatności, rezerwacja, aktywacja grantu i zlecenie biletu zapisują się razem. Tabela `job` jest trwałą kolejką budzików i outboxem dla efektów; worker używa `FOR UPDATE SKIP LOCKED`, deduplikacji i ponowień. Błąd zadania wycofuje jego zmiany, a licznik prób zapisuje się w osobnej transakcji. Nie zakładamy dokładnie jednokrotnego wykonania zewnętrznej operacji — adapter musi być idempotentny.

<details>
<summary>Dozwolone importy między modułami</summary>

<br />

Graf odpowiada `moduleGraph` w [.dependency-cruiser.cjs](.dependency-cruiser.cjs); strzałka prowadzi do zależności. Zdarzenia i porty podpinane w composition nie dodają importów w przeciwną stronę.

```mermaid
flowchart TD
  plans --> settings
  booking --> pricing
  booking --> calendar
  booking --> settings
  booking --> plans
  payments --> plans
  access --> plans
  access --> settings
  notify --> booking
  notify --> payments
  notify --> access
  notify --> plans
  incidents --> booking
  dispatch --> booking
  dispatch --> access
  dispatch --> plans
  reports --> plans
```

</details>

<details>
<summary>Sekwencja S1: od terminu do otwarcia zamka</summary>

<br />

```mermaid
sequenceDiagram
  actor U as Mieszkaniec
  participant W as Web
  participant B as Booking
  participant G as Bramka mock
  participant P as Payments
  participant A as Access
  participant J as Worker
  participant L as Zamek sim
  U->>W: Termin, e-mail, regulamin, klucz idempotencji
  W->>B: hold(ctx)
  B->>B: Lock zasobu, EXCLUDE, held, termin, budzik
  B->>A: reservation.held w tej samej transakcji
  A->>A: Grant pending, bez kodu na zamku
  B-->>W: COMMIT, manageUrl
  W->>P: Utwórz sesję po commicie
  P->>G: createSession
  G-->>U: Testowa strona płatności
  U->>G: Zapłać (BLIK)
  G->>W: HTTP webhook, podpis HMAC surowego body
  W->>P: Sprawdź podpis, kwotę i stan płatności
  P->>B: payment.succeeded w transakcji
  B->>B: CAS held → confirmed przed końcem holda
  B->>A: reservation.confirmed
  A->>A: Aktywny grant, HMAC PIN, przydziały i zadania
  Note over P,A: COMMIT obejmuje także zadanie biletu i światła
  W-->>U: Bilet i PIN na /r/token
  J->>L: reconcile: instalacja PIN-u z oknem
  J-->>U: Bilet w lokalnej skrzynce demo
  U->>L: PIN
  L-->>U: Otwarcie tylko w ważnym oknie
```

</details>

Aby dodać moduł: utwórz publiczny `index.ts` i czystą logikę domeny, opisz kontrakty zdarzeń, dodaj rejestrację handlerów i zadań w composition, zadeklaruj dozwolone zależności, następnie sprawdź reguły testami i `npm run deps`. Małym przykładem czystej logiki jest [pricing](src/modules/pricing/index.ts). Plan obiektu to walidowany YAML z dziedziczeniem szablonów, bez wykonywania kodu i bez CEL.

## 🧩 Model danych

Rezerwacja (`reservation`) grupuje jeden lub wiele terminów (`occurrence`). Kalendarz zajmuje zasób (`resource`), a nie cały obiekt z definicji. Kwoty są liczbami całkowitymi w groszach; chwile w bazie to `timestamptz`, a reguły tygodniowe rozwijamy w `Europe/Warsaw`.

<details>
<summary>Diagram ERD</summary>

<br />

```mermaid
erDiagram
  school ||--o{ facility : posiada
  school |o--o{ staff_user : dyrektor
  facility ||--o{ resource : zawiera
  facility ||--o{ plan_version : wersje
  facility ||--o{ setting_value : ustawienia
  resource ||--o{ calendar_entry : zajetosc
  resource ||--o{ reservation : rezerwacje
  plan_version ||--o{ reservation : migawka
  reservation ||--o{ occurrence : terminy
  reservation ||--o{ payment : proby_platnosci
  payment ||--o{ refund : zwroty
  reservation |o--o{ access_grant : dostep
  facility ||--o{ access_grant : granty
  access_grant ||--o{ credential_assignment : przydzialy
  occurrence ||--o| incident_check_in : potwierdzenie_stanu
  occurrence ||--o{ damage_report : zglasza
  occurrence |o--o{ damage_report : poprzedni_termin
  facility ||--o{ damage_report : historia_szkod
  occurrence |o--o{ credential_assignment : okna
  facility ||--o{ access_point : sciezka
  device ||--o{ access_point : obsluguje
  device ||--o{ credential_assignment : instalacja
  access_point ||--o{ credential_assignment : punkt
  device ||--|| sim_device : stan_lokalny
  device ||--o{ sim_code : pamiec_kodow
  facility ||--o{ device : sprzet
  device |o--o{ alert : alarmy
  facility ||--o{ alert : alerty_obiektu
  alert |o--o{ service_task : serwis
  facility |o--o{ event_log : dziennik
  facility ||--o{ service_task : zadania
  access_grant {
    uuid reservation_id FK "null dla service"
    text kind "reservation lub service"
    integer pin_length "4–8, domyslnie 6"
  }
  service_task {
    text status "open, in_progress, done, cancelled"
    uuid assigned_to "identyfikator pracownika, bez FK"
    text completion_note
    text cancellation_reason
  }
  mock_gateway_session {
    uuid id PK
    text return_url
    timestamptz expires_at
    text status
  }
  job {
    uuid id PK
    text type
    timestamptz run_at
    timestamptz retry_after
    text dedupe_key
    text status
  }
  engine_clock {
    integer id PK
    bigint offset_ms
  }
  dev_mailbox {
    uuid id PK
    text body
    timestamptz sent_at
  }
```

Powiązanie `calendar_entry` z terminem używa `source_key`, a nie klucza obcego do `occurrence`. `job` przechowuje identyfikatory w JSON, `event_log` również `correlation_id` i `causation_id`. Schematy: [src/db/schema](src/db/schema).

</details>

**Podwójna rezerwacja jest niemożliwa na poziomie bazy.** Fragment [migracji 0001_invariants.sql](src/db/migrations/0001_invariants.sql), skopiowany z kodu:

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE calendar_entry ADD CONSTRAINT cal_no_double_booking
  EXCLUDE USING gist (resource_id WITH =, (tstzrange(starts_at, ends_at, '[)')) WITH &&)
  WHERE (active AND layer = 1);

ALTER TABLE calendar_entry ADD CONSTRAINT cal_no_booking_in_blocked_time
  EXCLUDE USING gist (resource_id WITH =, (tstzrange(starts_at, ends_at, '[)')) WITH &&, layer WITH <>)
  WHERE (active);
```

Pierwsze ograniczenie zabrania dwóch rezerwacji tego samego zasobu w tym samym czasie. Drugie zabrania nakładania się rezerwacji (`layer=1`) i blokady (`layer=0`), pozwalając nakładać blokady szkoły i serwisu. Przedziały **[start, end)** pozwalają rezerwować 19:00–20:00 i 20:00–21:00. Dodatkowe `CHECK` wymuszają niepusty przedział i zgodność warstwy z rodzajem wpisu. Szczegóły: [ADR 0001](docs/adr/0001-dwa-ograniczenia-exclude.md).

## 🧭 Decyzje projektowe

### Jak rozdzieliliśmy czas szkoły i operatora

Dyrektor, czyli administrator obiektu (`school_admin`), edytuje ustawienia i publikuje plany tylko własnej szkoły: godziny dostępności, ceny, przerwy serwisowe, czas na płatność, długość PIN-u, wydarzenia i dni bez lekcji. Operator MOSiR dopuszcza szkoły i obiekty do platformy oraz tworzy konta administratorów; ustawienia i plany widzi tylko do odczytu. Blokady szkoły i serwisu są materializowane w kalendarzu; wolny slot musi mieścić się w godzinach operatora i nie nachodzić na blokadę. Sam zakres godzin operatora nie jest osobnym rodzajem wpisu chronionym przez `EXCLUDE`.

Dodanie blokady najpierw zwalnia kolidujące wpisy komercyjne i uruchamia obsługę konfliktu w tej samej transakcji. Nieopłacony hold wygasa w całości; opłacony termin wymaga zmiany lub pełnego zwrotu za ten termin. Przekroczenie terminu decyzji uruchamia zwrot. Baza odrzuci próbę zajęcia czasu szkoły także z pominięciem formularza. Usunięcie blokady nie reaktywuje automatycznie starego terminu.

### Kalendarz obiektu dla szkoły i MOSiR

[Kalendarz](http://localhost:3000/panel/obiekty/sala-husarska/grafiki) pokazuje cały rok szkolny i tydzień z godzinami: stały plan lekcji, blokady szkoły, przerwy techniczne, godziny otwarcia i rezerwacje. Nie ma osobnego modelu danych. Edytuje te same ustawienia co zakładka Ustawienia (dni bez lekcji, blokady szkoły, przerwy serwisowe). Dyrektor zarządza wszystkimi tymi warstwami swojej szkoły, operator ma podgląd tylko do odczytu. Zmiany są szkicem do kliknięcia „Zapisz”; zapis wysyła tylko zmienione ustawienia z oczekiwaną wersją, więc równoległa edycja kończy się konfliktem wersji, a nie nadpisaniem. Podgląd stanu dnia i kolizji liczy [editor.ts](components/panel/facility-calendar/editor.ts) według tych samych reguł co serwer, ale źródłem prawdy pozostaje przebudowa kalendarza po zapisie i obsługa konfliktów z S3. Odpowiedź `GET /api/v1/panel/facilities/:id/settings` zawiera pole `calendar` z planem lekcji i mapą kluczy ustawień, żeby interfejs nie zależał od nazw kluczy w YAML.

### Jak generujemy i unieważniamy kody

Hold tworzy grant `pending`, ale nie instaluje PIN-u. Płatność aktywuje grant: PIN o długości 4–8 cyfr (ustawia administrator szkoły, domyślnie 6) wyliczamy z `HMAC-SHA256(PIN_SECRET_V1, grantId + ':' + pinVersion)`. Odrzucamy słabe PIN-y i sprawdzamy kolizje na urządzeniach ścieżki za pomocą osobnego HMAC `pin_lookup`. Kolizja zwiększa `pin_version` przed pokazaniem biletu. Długość zapisujemy jako `access_grant.pin_length` już przy holdzie; zmiana ustawienia dotyczy tylko nowych rezerwacji i nie zmienia istniejących ani wgranych kodów. Cztery cyfry to 10 000 kombinacji: przy 5 próbach / 10 min napastnik może wykonać około 720 prób dziennie, zanim zareaguje operator. Alert i czasowa blokada klawiatury ograniczają tempo, ale nie zastępują reakcji operatora.

Każda para termin–punkt dostępu ma osobny `credential_assignment` z półotwartym oknem. W seedzie jest to **start − 10 min, koniec + 5 min**. Seria ma jeden PIN i wiele okien; symulator przyjmuje ten sam PIN w rozłącznych oknach. Zgodność takiej strategii z konkretnym zamkiem TTLock wymaga sprawdzenia przed integracją sprzętu.

Operator może też wydać grant `service` bez rezerwacji na **jeden punkt dostępu**, z oknem **[teraz, teraz + 30 min)** według zegara biznesowego. Obowiązkowy powód i aktor trafiają do audytu; PIN wraca tylko w odpowiedzi `POST /api/v1/dispatch/facilities/:slug/service-codes` i znika z formularza po jego zamknięciu. Grant korzysta z tego samego HMAC, odrzucania słabych kodów, wykrywania kolizji i rekoncyliacji co dostęp rezerwacji. Feed dyspozytora zawiera wyłącznie opis zdarzenia, bez PIN-u i powodu.

Anulowanie, konflikt i koniec okna zlecają usunięcie przydziałów. Reconciler porównuje stan pożądany ze stanem zamka i ponawia operacje; powrót online uruchamia go ponownie. Przy offline stary kod może pozostać lokalnie do odzyskania łączności, ale działa najwyżej w swoim pierwotnym oknie. `key_version` jest zapisane w grancie; implementacja obsługuje obecnie sekret V1, bez kompletnego procesu rotacji. [ADR 0004](docs/adr/0004-pin-z-hmac.md).

### Co się dzieje, gdy technologia zawodzi

Tabela aktualizuje założenia z [pierwotnej wizji](docs/Tab_1.md) do stanu implementacji.

| Awaria | Działanie w MVP | Ograniczenie lub procedura poza kodem |
| --- | --- | --- |
| Zamek bez łączności | Zainstalowane kody działają lokalnie w swoich oknach. Nowe instalacje i usunięcia czekają na rekoncyliację. Alert `OFFLINE` wskazuje problem. | Natychmiastowe odwołanie kodu offline jest niemożliwe. Zdalne otwarcie również wymaga łączności. |
| Restart serwera lub workera | Stan i zadania są w Postgresie; worker nadrabia zadania po uruchomieniu. Nowy hold sam wygasza przeterminowane holdy swojego zasobu. | Trwałość wymaga zachowanego wolumenu i działającej bazy. |
| Bramka nie utworzy sesji | Hold pozostaje zapisany. Strona rezerwacji pozwala ponowić płatność przed końcem holda. | Prawdziwy dostawca płatności nie jest podłączony. |
| Webhook się spóźni lub przyjdzie drugi raz | Podpis, kwota i stan są sprawdzane. Powtórka nie potwierdza drugi raz; spóźniona lub nadmiarowa wpłata trafia do zwrotu. | W MVP zwrot realizuje mock. |
| Wiadomość nie zostanie wysłana | Bilet jest dostępny na stronie. Zadanie wysyłki ma ponowienia i stan `failed` po wyczerpaniu prób. | Transport wysyła przez Resend; w demo kopia jest widoczna na `/dev/poczta`. Reset hasła personelu można ponowić z formularza, zaproszenie z panelu kont. |
| Bateria poniżej 20% | Alert `LOW_BATTERY` i zadanie w panelu dyspozytora: przyjęcie przez operatora, zakończenie z notatką lub anulowanie z powodem. | Zakończenie wymiany w symulatorze przywraca 100% baterii i rozwiązuje powiązany alert. Fizyczną wymianę wykonuje serwis. |
| Kod nie działa na miejscu | Domofon zgłasza wezwanie; operator może zlecić zdalne otwarcie albo wydać kod serwisowy na jeden punkt na 30 min, zawsze z powodem. | Nowy kod wymaga łączności do instalacji; przy offline poczeka na powrót zamka bez przedłużania ważności. |
| Mechaniczne naruszenie kłódki | Alert `TAMPER` i zadanie serwisowe z listą wyposażenia w panelu dyspozytora. | Symulator zgłasza naruszenie przyciskiem; prawdziwy czujnik dostarcza sterownik producenta. |
| Brak prądu lub uszkodzony zamek | Symulator nie realizuje fizycznego obejścia. | Proponowana procedura pilotażu: klucz awaryjny w kontrolowanym depozycie, weryfikacja rezerwacji przez dyspozytora i zapis interwencji. Nie jest to wdrożona funkcja. |

### Plan obiektu: tekst jest źródłem prawdy, przepływ jest widokiem

Zachowanie obiektu (przestrzenie, urządzenia, płatności, reguły `when/if/do`, akcje i wiadomości) opisuje plan w YAML-u ([język](docs/dsl/jezyk.md), [jak pisać](docs/dsl/jak-pisac.md), [jak działa](docs/dsl/jak-dziala.md)). Dyrektor nie musi go jednak pisać ręcznie. [Edytor planu](http://localhost:3000/panel/obiekty/sala-husarska/plan) ma trzy widoki tego samego tekstu:

- **Przepływ** to graf kroków reguły lub akcji z warunkami i gałęziami, paletą kroków z katalogu DSL, inspektorem parametrów i błędami przy węzłach (`POST …/plan/flow`).
- **Wiadomości i dane** to formularz szablonów wiadomości i krótkie fragmenty pozostałych sekcji.
- **YAML** to tekst z podświetleniem i błędami kompilatora (linia, kolumna).

![Edytor planu: widok Przepływ](docs/img/plan-przeplyw.png)

Każda edycja w widoku wizualnym podmienia tylko zmieniony fragment YAML-a, a publikacja przechodzi tą samą walidacją i wersjonowaniem co tekst. Dzięki temu nie ma drugiego modelu do synchronizacji, a historia wersji planu pozostaje jedna. Testy sprawdzają, że edycja z przepływu zmienia tylko swój fragment tekstu i że każdy plan demo daje się otworzyć jako przepływ ([flow.test.ts](src/modules/dsl/flow.test.ts)).

### Portal mieszkańca na telefonie i komputerze

Portal jest projektowany najpierw na telefon (dolny pasek, bilet z PIN-em). Od 1024 px dostaje górną nawigację, wyszukiwanie z mapą na stronie głównej, dwukolumnową stronę obiektu z przyklejoną kartą rezerwacji i trzy kolumny wyników. Gdy wybrana godzina jest zajęta, strona rezerwacji podpowiada podobne obiekty w pobliżu wolne w tym terminie. Wejście dla obsługi jest oddzielone od nawigacji mieszkańca: na komputerze to przycisk w górnym pasku, a na telefonie, gdzie pasek jest ciasny, link w zakładce „Moje rezerwacje” i w stopce strony głównej.

![Portal na komputerze: wyszukiwanie z mapą](docs/img/portal-desktop.png)

### Z czego świadomie zrezygnowaliśmy

- OAuth i konta mieszkańców; personel loguje się hasłem, a demo dodatkowo pozwala wybrać konto z seeda.
- Prawdziwe PayU/P24, TTLock, ESOK, SMTP i fizyczne procedury awaryjne.
- Sprzedaż wejść na basen („wkrótce”), karnety, faktury i podział płatności między graczy.
- Procentowe zwroty zależne od czasu. Dostępny jest pełny zwrot za anulowany lub kolidujący termin; w serii może to stanowić część sumy całej płatności.
- Anulowanie nieopłaconych lub zakończonych rezerwacji przez personel. Panel anuluje opłacone aktywne lub kolidujące terminy z wymaganym powodem i pełnym zwrotem, także po terminie anulowania dostępnym klientowi. API `POST /api/v1/panel/reservations/:id/cancel` przyjmuje `{ reason, occurrenceIds? }`; brak listy oznacza wszystkie pozostałe aktywne lub kolidujące terminy.
- Kołowroty i szafki basenowe oraz integracja z ESOK: basen ma w planie trzy zamki ścieżki, ale nie jest w sprzedaży.
- Kody jednorazowe dla pojedynczego wejścia; są kody czasowe rezerwacji, cykliczne dla serii i serwisowe.
- Osobna encja klienta z typem (mieszkaniec, klub, grupa, firma) i cennikiem grupy; klient to e-mail rezerwacji.
- Prawdziwe kamery; podgląd w panelu dyspozytora jest symulacją.
- CEL, Monaco, broker i mikroserwisy. Edytor planu w panelu pracuje na tekście YAML (widoki opisane wyżej), bez osobnego modelu danych dla przepływów.
- TOTP 2FA operatorów i współdzielony limit wszystkich tras HTTP (reset hasła oraz odzyskiwanie linków mają limity w Postgresie).

## 🔒 Bezpieczeństwo

| Obszar | W skrócie |
| --- | --- |
| Płatności | Webhook podpisany HMAC-SHA256 z czasu i surowego body, `timingSafeEqual`, okno ±300 s, kontrola kwoty; tylko jedna płatność rezerwacji może mieć status `paid` |
| PIN-y | Wyliczane z HMAC, nigdy nie zapisane jawnie w grantach, przydziałach, pamięci zamków ani dzienniku |
| Linki rezerwacji | Token 32 B, w bazie tylko hash z pepperem i termin ważności |
| Personel | Hasła scrypt, lockout 5 prób / 15 min, sesja podpisana HMAC, rola i szkoła zawsze z bazy |
| Dane osobowe | E-mail i kopie wiadomości usuwane 30 dni po ostatnim terminie |
| Baza produkcyjna | RLS na wszystkich tabelach bez polityk; test CI pilnuje nowych tabel ([docs/supabase.md](docs/supabase.md)) |

<details>
<summary>Szczegóły: zdjęcia szkód, tokeny, PIN-y, sesje, limity i retencja</summary>

<br />

Zdjęcia szkód zapisujemy w PostgreSQL jako `damage_report.photo` (`bytea`), w oryginalnej postaci. Akceptujemy JPEG/PNG/WebP po sygnaturze bajtów, do **3 MiB (3 145 728 bajtów)**; zadeklarowany MIME i nazwa pliku nie decydują o formacie. Upload ma także limit rzeczywistego strumienia przed parsowaniem multipart oraz limit prób na IP. Zdjęcia nie trafiają do zdarzeń. Trasy zdjęć wymagają sesji personelu z kontrolą szkoły albo poprawnego tokenu własnej rezerwacji; odpowiedzi mają `no-store` i `nosniff`. Historia personelu nie zwraca tokenów ani e-maila zgłaszającego, a kontakt poprzednika jest dostępny wyłącznie operatorowi, gdy `reservation.email` nie jest `null`.

Migracja [0005_freezing_arclight.sql](src/db/migrations/0005_freezing_arclight.sql) dodaje `incident_check_in(occurrence_id PK/FK, checked_in_at)` oraz `damage_report(id PK, facility_id FK, occurrence_id FK, previous_occurrence_id FK nullable, reported_at, description, photo bytea, photo_type)`. Historia ma indeksy po obiekcie/dacie i po terminie; baza ogranicza długość opisu, wielkość i typ zdjęcia. `alert.device_id` dopuszcza `null`, ponieważ szkoda dotyczy obiektu, a nie urządzenia. Jedno zgłoszenie otwiera jeden alert `DAMAGE` w tej samej transakcji.

Webhook mocka podpisujemy HMAC-SHA256 z czasu i **surowego body**, przed parsowaniem JSON. Weryfikacja używa `timingSafeEqual` i okna ±300 s na zegarze ściennym, a następnie kontroli kwoty. Klucz idempotencji rezerwacji, blokady, CAS i ograniczenia bazy chronią ponowienia oraz wyścigi; tylko jedna płatność danej rezerwacji może mieć status `paid`.

Token zarządzania jest 32-bajtowym wynikiem HMAC zakodowanym base64url. Tabela `reservation` zawiera jego hash z pepperem i termin ważności. Token odtwarzamy z identyfikatora rezerwacji, klucza idempotencji, wersji tokenu i sekretu dla maila albo ponawianej odpowiedzi. Nie trafia do payloadów zadań ani dziennika zdarzeń. W demo jawny link jest zapisany w treści `dev_mailbox` i w `mock_gateway_session.return_url`; retencja usuwa te kopie.

PIN nie jest zapisany jawnie w tabelach grantów, przydziałów, pamięci symulowanych zamków ani w dzienniku zdarzeń. `sim_code` przechowuje HMAC lookup (historyczna nazwa kolumny SQL: `pin`). Wyjątkiem dla biletów rezerwacji pozostaje `dev_mailbox`, który zawiera gotowy bilet z PIN-em i linkiem; kody serwisowe nie trafiają do poczty. API listy urządzeń zwraca referencje i okna kodów, bez PIN-ów. Skrzynka, reset, symulator i logowanie demo wymagają `DEV_MODULES=1` i służą wyłącznie demonstracji.

Sesja personelu ma podpis HMAC i zawiera tylko `userId`, `sv` oraz termin ważności. Serwer odczytuje rolę i szkołę z bazy oraz odrzuca wyłączone konto lub nieaktualną wersję sesji; przy zapisie sprawdza także właściciela ustawienia i jego wersję. Żądania mają walidację Zod; operacje z sesją sprawdzają origin. Limity HTTP są lokalne dla procesu; odzyskiwanie linków ma dodatkowo trwały limit w Postgresie: 5 prób na e-mail i 20 na IP na godzinę zegara ściennego. `recovery_limit` zawiera wyłącznie hashe, a wygasłe liczniki są usuwane przy kolejnych próbach. `POST /api/v1/my-reservations` zwraca identyczne `202` dla znanego, nieznanego i limitowanego adresu; nadmiarowe próby nie wysyłają maila. Kolejka zawiera wyłącznie hash e-maila i identyfikator żądania. Limit aktywnych holdów na e-mail jest w regułach rezerwacji. Nie przechowujemy danych kart; poczta rezerwującego jest potrzebna do obsługi biletu.

Zadanie retencji usuwa e-mail, kopie wiadomości i linki w bramce mocka 30 dni po ostatnim zakończonym terminie (lub po wygaśnięciu/anulowaniu, jeśli żaden termin się nie odbył). Zachowuje hash e-maila oraz kwoty, terminy i statusy do raportów; działa także z zegarem demo. Zdjęcia i opisy szkód pozostają w historii — MVP nie usuwa ich ani nie oczyszcza metadanych zdjęcia.

Dziennik zdarzeń (`event_log`) ma retencję **400 dni** według zegara silnika (`EVENT_LOG_RETENTION_DAYS`). Codzienne zadanie usuwa starsze wpisy, ale zachowuje te powiązane z otwartymi alertami i zgłoszeniami szkód, żeby dało się ustalić odpowiedzialność za mienie.

Komendy instalacji i usuwania kodów, zdalnego otwarcia oraz sterowania światłem są szyfrowane AES-128-CTR i uwierzytelniane HMAC-SHA256 (encrypt-then-MAC) przed przekazaniem do symulatora urządzenia. HKDF-SHA256 wyprowadza z sekretu `LOCK_CHANNEL_SECRET` osobne klucze szyfrowania i uwierzytelniania dla każdego urządzenia. Odbiornik sprawdza integralność, adres urządzenia, ważność czasową i nonce, więc odrzuca zmienione i powtórzone komendy. Ochrona przed powtórzeniem działa w pamięci procesu symulatora; integracja z TTLock wymaga protokołu producenta, bezpiecznego provisioningu i rotacji kluczy oraz trwałego stanu anty-replay. [ADR 0006](docs/adr/0006-szyfrowanie-komend-zamkow.md). Publiczne wartości demo w Compose i CI nie są sekretami produkcyjnymi. [ADR 0003 — dwa zegary](docs/adr/0003-dwa-zegary.md) wyjaśnia, dlaczego przesunięcie czasu demo nie unieważnia podpisów i sesji.

</details>

## ✅ Testy i jakość

```sh
npm run typecheck
npm run lint
npm run deps
npm test
```

Integracyjne testy wymagają **oddzielnej bazy z nazwą zaczynającą się od `mosir_test`**. Czyszczą jej tabele. Przykład dla lokalnego kontenera z sekcji uruchomienia:

```sh
docker exec mosir-dev-db createdb -U mosir mosir_test_docs
TEST_DATABASE_URL=postgres://mosir:mosir@localhost:5433/mosir_test_docs npm run test:int
```

Konfiguracja sama uruchamia migracje testowej bazy, ustawia `DEV_MODULES=1` i `TZ=Pacific/Kiritimati`, aby ujawnić zależności od strefy procesu. Pliki integracyjne wykonują się kolejno, a test wyścigu używa równoległych połączeń z prawdziwym Postgresem. Testy HTTP wywołują rzeczywiste Route Handlers z `Request`/`Response` i bazą. Pełną ścieżkę S1 w przeglądarce (390 px, płatność w bramce, bilet z PIN-em) sprawdza `npm run test:e2e` na działającej aplikacji: `BASE_URL=http://localhost:3000 npm run test:e2e`. Test resetuje demo; Chromium instalujesz poleceniem `npx playwright install chromium`.

[CI](.github/workflows/ci.yml) wykonuje instalację z lockfile, typecheck, lint, dependency-cruiser, testy jednostkowe, migracje, testy integracyjne/HTTP i build Next.js. Przed oddaniem można powtórzyć build: `npm run build`. Granice modułów sprawdza `npm run deps`, a typy kontraktów i kodu są sprawdzane przez TypeScript. Nie podajemy wskaźnika pokrycia, którego nie zmierzyliśmy.

<details>
<summary>Reguła biznesowa → plik testu</summary>

<br />

| Identyfikator / reguła | Plik |
| --- | --- |
| `I-R1`: dwa równoległe holdy, dokładnie jeden wygrywa; `I-R2`: idempotencja; `I-R5`: leniwe wygaśnięcie | [booking.int.test.ts](tests/integration/booking.int.test.ts) |
| `I-K1`: surowy INSERT w czasie szkoły odrzucony przez bazę; dwa EXCLUDE; sąsiednie sloty i nakładające się blokady | [schema.int.test.ts](tests/integration/schema.int.test.ts) |
| `I-R6`, `I-R7`: wygaśnięcie i potwierdzenie przed końcem holda | [booking-lifecycle.int.test.ts](tests/integration/booking-lifecycle.int.test.ts) |
| `I-W1`–`I-W5`: podpis, powtórka, kwota, spóźniona i podwójna wpłata | [payments.int.test.ts](tests/integration/payments.int.test.ts) |
| Weryfikacja surowego HTTP body webhooka | [webhook-route.int.test.ts](tests/integration/webhook-route.int.test.ts) |
| `I-A2`: PIN wyłącznie w półotwartym oknie; `I-A4`: unieważnienie przy offline | [access.int.test.ts](tests/integration/access.int.test.ts) |
| `I-K3`–`I-K7`: konflikt, propozycje, zmiana i zwrot | [booking-conflicts.int.test.ts](tests/integration/booking-conflicts.int.test.ts) |
| `I-D1`–`I-D5`: próby, bateria, offline, światło, zdalne otwarcie | [dispatch.int.test.ts](tests/integration/dispatch.int.test.ts) |
| `I-D6`: kod serwisowy na jeden punkt, 30 min, usunięcie, offline i audyt; HTTP wyłącznie operatora | [service-codes.int.test.ts](tests/integration/service-codes.int.test.ts), [routes-dispatch.int.test.ts](tests/integration/routes-dispatch.int.test.ts) |
| Serwis: CAS, wykonawca, notatka/powód, wymiana baterii i rozwiązanie alertu; autoryzacja operatora | [service-tasks.int.test.ts](tests/integration/service-tasks.int.test.ts), [routes-service-tasks.int.test.ts](tests/integration/routes-service-tasks.int.test.ts) |
| `I-J1`–`I-J3`: rollback zadania, kolejność i równolegli wykonawcy | [core-jobs.int.test.ts](tests/integration/core-jobs.int.test.ts) |
| `H-S1`: przepływ wszystkich podpiętych modułów, mail i PIN | [flow-s1.int.test.ts](tests/integration/flow-s1.int.test.ts) |
| `H-S1`, `H-S2`: rezerwacja przez HTTP, podpisana płatność i wygaśnięcie | [booking-flow.http.test.ts](tests/http/booking-flow.http.test.ts) |
| `I-S5`, `H-S5`: granice okna, poprzedni termin, równoległy check-in, szkoda → alert + historia; upload i kontrola dostępu do zdjęć | [rules.test.ts](src/modules/incidents/domain/rules.test.ts), [incidents.int.test.ts](tests/integration/incidents.int.test.ts), [incidents.http.test.ts](tests/http/incidents.http.test.ts) |
| `H-S3`, `H-S4`: dzień otwarty, przeniesienie i zakup serii | [school-series.http.test.ts](tests/http/school-series.http.test.ts) |
| Anulowanie przez personel: powód, role, konflikt, część serii i pełny zwrot | [staff-cancel.int.test.ts](tests/integration/staff-cancel.int.test.ts), [panel.http.test.ts](tests/http/panel.http.test.ts) |
| Retencja po 30 dniach: e-mail, poczta, link bramki, seria i reset | [booking-retention.int.test.ts](tests/integration/booking-retention.int.test.ts), [retention.test.ts](src/modules/booking/domain/retention.test.ts) |
| Długość PIN-u 4–8, zachowanie długości wydanego kodu i ograniczenie bazy | [access.int.test.ts](tests/integration/access.int.test.ts), [schema.int.test.ts](tests/integration/schema.int.test.ts) |
| Kalendarz obiektu: stan dnia, edycja zakresów i godzin, role, kolizje, święta i przerwy; konfiguracja kalendarza w API | [editor.test.ts](components/panel/facility-calendar/editor.test.ts), [panel.http.test.ts](tests/http/panel.http.test.ts) |
| Role, cudza szkoła i zapis ustawień; ochrona linków i anulowanie klienta | [panel.http.test.ts](tests/http/panel.http.test.ts), [manage.http.test.ts](tests/http/manage.http.test.ts) |
| `S9`: stabilne liczby listopada, zdarzenia, CSV i ograniczenie do szkoły | [reports.int.test.ts](tests/integration/reports.int.test.ts), [reports.http.test.ts](tests/http/reports.http.test.ts) |
| Pięć obiektów, sześć grudniowych opłaconych rezerwacji i podgląd 10/14 | [seed.int.test.ts](tests/integration/seed.int.test.ts) |
| Personel: tokeny, zaproszenie → hasło → sesja, reset 3/h, odwołanie sesji, ostatni operator, onboarding i dezaktywacja | [staff-lifecycle.int.test.ts](tests/integration/staff-lifecycle.int.test.ts) |
| Wejście dla obsługi w portalu: adres logowania i warianty przycisku | [StaffEntry.test.ts](components/portal/staff-entry/StaffEntry.test.ts) |
| Zaproszenie w UI → poczta demo → hasło → własna szkoła, wylogowanie i reset na 390 px (`BASE_URL=… node tests/e2e/staff-accounts-browser.mjs`) | [staff-accounts-browser.mjs](tests/e2e/staff-accounts-browser.mjs) |
| `E-S1`: rezerwacja, płatność i bilet w przeglądarce na 390 px | [s1-browser.mjs](tests/e2e/s1-browser.mjs) |
| `E-S5`: check-in, upload, miniatura i historia szkód na 390 px | [incidents-browser.mjs](tests/e2e/incidents-browser.mjs) |
| `E-S9`: raport na 390 px, wybór miesiąca, pobranie CSV i rola dyrektora | [reports-browser.mjs](tests/e2e/reports-browser.mjs) |
| Kalendarz: dyrektor zaznacza zakres i zapisuje, widok tygodnia, szkoła także przerwy, operator tylko odczyt (resetuje demo) | [calendar-browser.mjs](tests/e2e/calendar-browser.mjs) |

</details>

## 🤖 AI w projekcie

Agenci pomagali w projektowaniu i pisali kod modułów, kontrakty, testy, UI oraz dokumentację. Praca szła równolegle w osobnych git worktrees po zamrożeniu nazw zdarzeń, modeli API i publicznych interfejsów. Orkiestrator scalał zmiany, podpinał porty w composition, rozwiązywał konflikty i uruchamiał bramki jakości.

Ochronę przed błędnymi zmianami stanowiły trzy konkretne mechanizmy: granice importów sprawdzane przez dependency-cruiser, niezmienniki wymuszane w Postgresie oraz testy publicznych interfejsów modułów i HTTP. Przegląd integracji wykrywał problemy, których osobno działający moduł nie ujawniał: brak maila, inny zegar w feedzie i dodatkowy grant utworzony przez handler. Zespół odpowiada za reguły, wynik demo i interpretację testów; sam wygenerowany kod nie jest dowodem poprawności.

W [rejestrze błędów AI](docs/ai-bledy.md) zapisaliśmy rzeczywiste pomyłki, sposób wykrycia i poprawkę: import wnętrza innego modułu, ścieżkę łamiącą build Turbopacka, pomieszane zegary, brak biletu z seeda, błędne założenie testu publikacji, niewczytywaną konfigurację światła i urządzenie, które nie wracało online. Nie przypisujemy AI hipotetycznych błędów, których nie potwierdza historia lub kod.

## 🔭 Co dalej

1. **Prawdziwe integracje.** Sandbox PayU/P24, sterownik sprzętowy i transport SMTP. Sprawdzenie ograniczeń TTLock dotyczących tego samego PIN-u w wielu oknach, limitu kodów i odwołania przy offline.
2. **Faza 4 [planu logowania](docs/plan-logowania.md).** Pełna migracja tras na uprawnienia, ciasteczko `__Host-`, TOTP 2FA operatorów, rola `service` i współdzielony limiter HTTP. Fazy 1–3 (hasła i sesje personelu, odzyskiwanie linków, własność ustawień, cykl kont i onboarding) są wdrożone. Osobno pozostają retencja zdjęć i opisów szkód oraz rotacja pozostałych sekretów.
3. **Procedury obsługi szkód.** Przypisanie serwisanta i rozliczenie naprawy. Check-in, historia szkód, panel zadań serwisowych i wymiana baterii w symulatorze są dostępne.
4. **Pilotaż i skala.** Jeden obiekt, procedury dostępu awaryjnego i pomiary. Przy rozszerzeniu z 5 do 40 obiektów najpierw zmierzyć koszt liczenia dostępności; w razie potrzeby dodać cache unieważniany zdarzeniami. Nie wykonaliśmy testu obciążeniowego dla 40 obiektów. Limity w pamięci procesu wymagają wspólnego magazynu przy wielu instancjach WWW; broker może przejąć publikację zdarzeń z outboxa.

## 📚 Dokumenty

| Temat | Pliki |
| --- | --- |
| Planowanie | [Plan pracy: kontrakty, testy, demo i pytania jury](docs/plan-pracy.md), [plan implementacji](docs/plan-implementacji.md), [krytyka architektury i cięcia MVP](docs/krytyka-architektury.md) |
| Wizja | [Pierwotna wizja](docs/Tab_1.md) — zawiera także funkcje odłożone; aktualny zakres opisuje ten README |
| ADR | [Dwa EXCLUDE](docs/adr/0001-dwa-ograniczenia-exclude.md), [transakcje i outbox](docs/adr/0002-zdarzenia-i-outbox.md), [dwa zegary](docs/adr/0003-dwa-zegary.md), [PIN z HMAC](docs/adr/0004-pin-z-hmac.md), [Next.js i worker](docs/adr/0005-nextjs-i-worker.md), [szyfrowanie komend zamków](docs/adr/0006-szyfrowanie-komend-zamkow.md) |
| Plany obiektów (DSL) | [Opis języka](docs/dsl/jezyk.md), [jak pisać plan](docs/dsl/jak-pisac.md), [jak działa wykonanie](docs/dsl/jak-dziala.md), [wtyczki](docs/dsl/wtyczki.md), [plany obiektów demo](plans/demo); sprawdzenie planu: `npx tsx scripts/check-plan.ts <plan.yaml>` |
| Wdrożenie | [Supabase i worker produkcyjny](docs/supabase.md) |
| Jakość | [Błędy AI i ich weryfikacja](docs/ai-bledy.md), [makiety](http://localhost:3000/makiety) |

<div align="center">
<sub>Sport po dzwonku · hackathon MOSiR Lublin × Techni Schools · grudzień 2026</sub>
</div>
