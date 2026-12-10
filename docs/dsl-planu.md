# DSL planu obiektu — pełna dokumentacja

Plan obiektu to plik YAML, który mówi, **jak obiekt działa**: jakie ma sloty, kiedy blokuje go szkoła, jakie ma urządzenia i którędy wchodzi klient. Dane, które zmieniają się co tydzień (blokady szkoły, cennik, godziny dla mieszkańców, przerwy serwisowe), nie są wpisane w plan na sztywno. Plan tylko **deklaruje** je jako ustawienia, a szkoła i MOSiR zmieniają ich wartości w panelu, bez publikowania nowej wersji planu.

| Co | Gdzie żyje | Kto zmienia | Jak często |
| --- | --- | --- | --- |
| Model rezerwacji, warstwy kalendarza, urządzenia, ścieżka wejścia | plan (DSL) | operator MOSiR | rzadko, nowa wersja planu |
| Blokady szkoły, dni bez lekcji | ustawienia zadeklarowane w planie | szkoła | co tydzień |
| Godziny dla mieszkańców, cennik, przerwy, czas na płatność, długość PIN-u | ustawienia zadeklarowane w planie | operator MOSiR | co tydzień |

Kod: ładowarka `src/modules/plans/loader.ts`, schemat sekcji `src/modules/plans/schema.ts`, walidacja semantyczna `src/modules/plans/semantic.ts`, edytor w panelu `/panel/obiekty/[id]/plan`.

## Spis treści

1. [Szybki start](#1-szybki-start)
2. [Jak ładowany jest plan](#2-jak-ładowany-jest-plan)
3. [Typy wartości](#3-typy-wartości)
4. [Szablony i `extends`](#4-szablony-i-extends)
5. [Sekcje planu](#5-sekcje-planu)
6. [Ustawienia (`settings`)](#6-ustawienia-settings)
7. [Odwołania `settings.<klucz>`](#7-odwołania-settingsklucz)
8. [Reguły semantyczne](#8-reguły-semantyczne)
9. [Kody błędów](#9-kody-błędów)
10. [Publikacja i wersje](#10-publikacja-i-wersje)
11. [Edytor w panelu](#11-edytor-w-panelu)
12. [Przepisy](#12-przepisy)
13. [Rozszerzanie języka](#13-rozszerzanie-języka)
14. [Granice MVP](#14-granice-mvp)

## 1. Szybki start

Najkrótszy sensowny plan to obiekt, który dziedziczy po szablonie i podaje tylko swoją tożsamość oraz to, czym różni się od szablonu:

```yaml
extends: orlik-samoobslugowy
facility:
  slug: orlik-husarska
  urlSlug: orlik-husarska
  name: Orlik przy ul. Husarskiej
  type: orlik
  school: sp-31
  address: ul. Husarska 7, Lublin
  description: Oświetlone boisko ze sztuczną trawą przy SP 31.
  amenities: [Szatnia, Oświetlenie, Sztuczna trawa, Parking]
  disciplines: [piłka nożna]
  photoHue: 142
settings:
  dlugosc_pinu:
    default: 4
```

Szablon `orlik-samoobslugowy` dokłada kalendarz (szkoła pon.–pt. 08:00–15:00), model rezerwacji (slot 60 min), cennik, dwa zamki (brama i zaplecze) i ścieżkę wejścia. Obiekt nadpisuje tylko domyślną długość PIN-u.

## 2. Jak ładowany jest plan

```
YAML ──► parsowanie (błędy składni z linią)
     ──► extends: scalenie z szablonem
     ──► kontrola nazw sekcji i typów ustawień
     ──► schemat zod złożony z sekcji modułów (.strict(): nieznane pole = błąd)
     ──► walidacja wartości domyślnych ustawień
     ──► walidacja semantyczna (odwołania, wyrównanie do siatki, zmiana czasu, urządzenia)
     ──► FacilityModel (typowany, JSON)
```

Etapy są **kolejne**. Jeśli etap zwróci błędy, następne się nie wykonują. Dlatego po poprawieniu błędu składni mogą pojawić się nowe błędy z dalszego etapu. To normalne.

Każdy błąd ma `code`, `line`, `column`, `message` i opcjonalnie `file`. `file` oznacza, że błąd jest w szablonie, a nie w planie obiektu. Linia wskazuje klucz, którego dotyczy błąd (np. `max_slot:`), a nie jego wartość.

Skompilowany model trafia do `plan_version.compiled`. Wersje są niezmienne, więc model jest cache'owany po id wersji i nie wymaga unieważniania.

## 3. Typy wartości

| Typ | Zapis | Przykłady | Uwagi |
| --- | --- | --- | --- |
| czas trwania | liczba minut albo tekst `<n>m`, `<n>h`, `<n>d` | `90`, `90m`, `2h`, `30d` | `d` = 1440 min. Bez ułamków: `1.5h` jest błędem, pisz `90m` |
| godzina | `"GG:MM"` w cudzysłowie | `"08:00"`, `"22:30"`, `"24:00"` | `"24:00"` = koniec doby. Zawsze w cudzysłowie, bo YAML czyta `08:00` dziwnie |
| dzień tygodnia | 1–7 | `[1, 2, 3, 4, 5]` | 1 = poniedziałek, 7 = niedziela (ISO) |
| data | `"RRRR-MM-DD"` | `"2026-12-24"` | data lokalna, Europe/Warsaw |
| data i godzina | `"RRRR-MM-DDTGG:MM"` | `"2026-12-19T00:00"` | lokalnie, bez strefy i sekund |
| kwota | liczba całkowita w **groszach** | `12000` = 120 zł | waluta zawsze PLN |
| odwołanie | `settings.<klucz>` | `settings.cennik` | patrz [sekcja 7](#7-odwołania-settingsklucz) |

Przedziały czasu są zawsze półotwarte `[od, do)`. Rezerwacja 18:00–19:00 i blokada 19:00–20:00 nie kolidują.

## 4. Szablony i `extends`

```yaml
extends: sala-z-obsluga
```

Szablony leżą w `plans/templates/*.yaml`, a nazwa szablonu to nazwa pliku bez `.yaml`. Dostępne w MVP:

| Szablon | Dla | Co daje |
| --- | --- | --- |
| `orlik-samoobslugowy` | boiska | slot 60 min, tylko rezerwacje jednorazowe, brama → zaplecze, ceny 80/120 zł |
| `sala-z-obsluga` | sale i basen | slot 90 min, jednorazowe i cykliczne, wejście boczne → szatnia → sala |

**Zasada scalania:** mapy scalają się rekurencyjnie, a listy i wartości proste z planu obiektu **zastępują** te z szablonu w całości.

```text
# szablon                              # plan obiektu                 # wynik
booking:                               booking:                      booking:
  types: [single, recurring]             max_slots: 3                  types: [single, recurring]
  slot: 90m                                                            slot: 90m
  max_slots: 2                                                         max_slots: 3
```

Uwaga na listy: jeśli plan poda `paths.default.label`, zastępuje całą listę instrukcji z szablonu, nie dopisuje do niej. To samo dotyczy `resources`, `calendar.school`, `amenities` i `default` każdego ustawienia.

Szablon może sam mieć `extends`. Cykl (`a` → `b` → `a`) i nieistniejący szablon dają błąd `unknown_template`.

## 5. Sekcje planu

Plan ma dokładnie te sekcje. Każda inna daje `unknown_section`. Nieznane pole w sekcji daje `unknown_field`.

| Sekcja | Wymagana | Opis |
| --- | --- | --- |
| `dsl` | nie (domyślnie `1`) | wersja języka, w MVP zawsze `1` |
| `extends` | nie | szablon bazowy |
| `facility` | tak | tożsamość obiektu |
| `resources` | tak | co się wynajmuje |
| `booking` | tak | model rezerwacji |
| `calendar` | tak | warstwy kalendarza |
| `pricing` | tak | wskazanie cennika |
| `access` | tak | aktywna ścieżka i ważność kodu |
| `settings` | tak | dane zmieniane w panelu |
| `devices` | tak | urządzenia na obiekcie |
| `access_points` | tak | punkty wejścia |
| `paths` | tak | ścieżki wejścia z instrukcjami |

„Wymagana” oznacza, że musi wystąpić po scaleniu z szablonem. Plan z `extends` zwykle sam podaje tylko `facility` i różnice.

### 5.1 `facility`

| Pole | Typ | Wymagane | Domyślnie | Opis |
| --- | --- | --- | --- | --- |
| `slug` | `[a-z0-9-]+` | tak | — | stały identyfikator obiektu. **Nie zmienia się po pierwszej publikacji** (linki, bilety) |
| `urlSlug` | tekst | nie | `slug` | ładny adres w portalu `/o/<urlSlug>` |
| `name` | tekst | tak | — | nazwa w portalu i na bilecie |
| `type` | `orlik` \| `sala` \| `basen` | tak | — | rodzaj obiektu (filtr w wyszukiwarce) |
| `school` | tekst | tak | — | kod szkoły-właściciela, np. `sp-31`, `lo-9`. **Nie zmienia się w planie** |
| `address` | tekst | tak | — | adres |
| `description` | tekst | nie | `""` | opis w portalu |
| `amenities` | lista tekstów | nie | `[]` | udogodnienia |
| `disciplines` | lista tekstów | nie | `[]` | dyscypliny |
| `photoHue` | 0–360 | nie | `142` | odcień placeholdera zdjęcia |

### 5.2 `resources`

Lista co najmniej jednego zasobu. W MVP rezerwuje się zawsze pierwszy zasób, czyli cały obiekt.

```yaml
resources:
  - { name: boisko, capacity_label: Całe boisko }
```

| Pole | Typ | Wymagane | Domyślnie |
| --- | --- | --- | --- |
| `name` | tekst, unikalny w obiekcie | tak | — |
| `capacity_label` | tekst | nie | `Cały obiekt` |

### 5.3 `booking`

```yaml
booking:
  types: [single, recurring]
  slot: 90m
  max_slots: 2
  lead_time: 30m
  horizon: 30d
  hold: settings.czas_na_platnosc
  cancel_until: 24h
  max_active_holds_per_email: 3
  recurring: { horizon: 180d, min_occurrences: 2 }
```

| Pole | Typ | Wymagane | Domyślnie | Opis |
| --- | --- | --- | --- | --- |
| `types` | lista `single`, `recurring` | tak | — | rodzaje rezerwacji. `[]` = sprzedaż wyłączona (obiekt widoczny, ale bez rezerwacji, jak basen w MVP) |
| `slot` | czas, 30–240 min | tak | — | długość jednego slotu. Musi być wielokrotnością `calendar.granularity` |
| `max_slots` | 1–8 | nie | `1` | ile slotów pod rząd można zarezerwować naraz |
| `lead_time` | czas | nie | `30m` | minimalne wyprzedzenie przed startem |
| `horizon` | czas | nie | `30d` | jak daleko w przód widać sloty |
| `hold` | czas albo `settings.<klucz>` typu `duration` | nie | `15` | ile minut nieopłacona rezerwacja trzyma termin |
| `cancel_until` | czas | nie | `24h` | do kiedy klient może odwołać rezerwację sam |
| `max_active_holds_per_email` | liczba ≥ 1 | nie | `3` | limit równoczesnych nieopłaconych rezerwacji na e-mail |
| `recurring.horizon` | czas | nie | `180d` | jak daleko sięga seria |
| `recurring.min_occurrences` | liczba ≥ 2 | nie | `2` | minimum terminów w serii |

### 5.4 `calendar`

```yaml
calendar:
  timezone: Europe/Warsaw
  granularity: 15m
  school:
    - { days: [1, 2, 3, 4, 5], from: "08:00", to: "15:00" }
    - settings.blokady_szkoly
  operator: settings.godziny_operatora
  maintenance: settings.przerwy_serwisowe
  school_days_off: settings.dni_wolne_od_szkoly
```

Kalendarz składa się z warstw. Slot jest wolny, gdy leży w godzinach operatora i nie przecina go żadna blokada.

| Pole | Typ | Wymagane | Opis |
| --- | --- | --- | --- |
| `timezone` | `Europe/Warsaw` | nie | jedyna dozwolona strefa. W bazie wszystko jest w UTC |
| `granularity` | czas | nie (`15m`) | siatka czasu. Do niej wyrównuje się slot i wszystkie godziny |
| `school` | lista reguł tygodniowych i odwołań `date_blocks` | tak | **czas szkoły**: stały grafik plus blokady wpisywane przez szkołę. Blokuje sprzedaż bez wyjątków |
| `operator` | odwołanie `weekly_schedule` | tak | godziny, w których MOSiR sprzedaje obiekt mieszkańcom |
| `maintenance` | odwołanie `date_blocks` | nie | przerwy operatora (serwis, święta) |
| `school_days_off` | odwołanie `date_list` | nie | dni bez lekcji: wtedy stały grafik szkoły z `school` nie obowiązuje, ale blokady szkoły nadal tak |

Reguła tygodniowa: `{ days: [1..7], from: "GG:MM", to: "GG:MM" }`, `from < to`.

Gdy szkoła dopisze blokadę, która nachodzi na opłaconą rezerwację, rezerwacja dostaje status „wymaga zmiany terminu”, a klient dostaje maila. Szkoła ma pierwszeństwo.

### 5.5 `pricing`

```yaml
pricing: { table: settings.cennik, currency: PLN }
```

| Pole | Typ | Wymagane | Opis |
| --- | --- | --- | --- |
| `table` | odwołanie `price_table` | nie | cennik. Bez tego pola ładowarka sama wybierze jedyne ustawienie typu `price_table`. Gdy jest ich kilka: `ambiguous_binding` |
| `currency` | `PLN` | nie | jedyna waluta |

Slot, którego żaden wiersz cennika nie pokrywa, nie jest sprzedawany (stan „zamknięte”). Cena rezerwacji jest liczona z cennika w chwili zakupu i zapisywana przy rezerwacji.

### 5.6 `access`

```yaml
access:
  path: default
  credential: [pin]
  valid: { before_minutes: 10, after_minutes: 5 }
```

| Pole | Typ | Wymagane | Domyślnie | Opis |
| --- | --- | --- | --- | --- |
| `path` | nazwa ścieżki z `paths` | tak | — | aktywna ścieżka wejścia: na te zamki trafia kod klienta |
| `credential` | lista, w MVP tylko `pin` | nie | `[pin]` | rodzaj poświadczenia |
| `valid.before_minutes` | liczba ≥ 0 | nie | `10` | kod działa tyle minut przed startem |
| `valid.after_minutes` | liczba ≥ 0 | nie | `5` | i tyle po końcu |

Długość PIN-u nie jest w planie na sztywno, tylko w ustawieniu `dlugosc_pinu` (operator, 4–8).

### 5.7 `devices`

Mapa `nazwa → urządzenie`. Nazwa jest stabilnym identyfikatorem urządzenia między wersjami planu.

```yaml
devices:
  gate_lock: { driver: sim, kind: lock, battery: 85, bring: "4 baterie AA i klucz serwisowy do kłódki" }
```

| Pole | Typ | Wymagane | Opis |
| --- | --- | --- | --- |
| `driver` | tekst | tak | sterownik. W MVP zainstalowany jest tylko `sim` (symulator). Inny daje `unknown_driver` |
| `kind` | `lock` \| `switch` \| `intercom` | tak | rodzaj urządzenia. PIN obsługuje tylko `lock` |
| `battery` | 0–100 | nie | startowy stan baterii w symulatorze |
| `bring` | tekst | nie | „co zabrać”: trafia do zadania serwisowego przy niskiej baterii |

Reguły nigdy nie widzą nazwy producenta. Zamek TTLock to w planie `kind: lock` z innym `driver`.

### 5.8 `access_points`

Mapa `nazwa → punkt`. Punkt to fizyczne miejsce wejścia przypięte do urządzenia.

```yaml
access_points:
  brama: { device: gate_lock, position: 0 }
  zaplecze: { device: sanitary_lock, position: 1 }
```

| Pole | Typ | Wymagane | Opis |
| --- | --- | --- | --- |
| `device` | nazwa z `devices` | tak | urządzenie musi istnieć i mieć `kind: lock` |
| `position` | liczba ≥ 0 | nie | kolejność (domyślnie kolejność w pliku) |

### 5.9 `paths`

Mapa `nazwa → ścieżka`. Ścieżka to kolejne punkty, przez które przechodzi klient, i instrukcje drukowane na bilecie.

```yaml
paths:
  default:
    points: [brama, zaplecze]
    label:
      - Wpisz PIN z biletu na kłódce bramy.
      - Tym samym kodem otworzysz zaplecze sanitarne.
```

Forma skrócona bez instrukcji: `default: [brama, zaplecze]`.

| Pole | Typ | Wymagane | Opis |
| --- | --- | --- | --- |
| `points` | lista nazw z `access_points`, min. 1 | tak | jeden PIN otwiera wszystkie punkty ścieżki, każdy w swoim oknie ważności |
| `label` | lista tekstów | nie | instrukcja krok po kroku na bilecie i w mailu |

## 6. Ustawienia (`settings`)

Ustawienie to deklaracja „ta wartość istnieje, ma taki typ i taki właściciel”. Panel sam buduje z niej formularz.

```yaml
settings:
  czas_na_platnosc:
    type: duration
    owner: operator
    label: Czas na płatność
    help: Nieopłacona rezerwacja zwalnia termin po upływie tego czasu.
    limits: { min: 5, max: 30 }
    default: 15
```

| Pole | Typ | Wymagane | Opis |
| --- | --- | --- | --- |
| `type` | jeden z typów niżej | tak | inny daje `unknown_setting_type` |
| `owner` | `school` \| `operator` | tak | kto może zmieniać wartość w panelu. Dyrektor zmienia tylko `school`, operator tylko `operator` |
| `label` | tekst | tak | etykieta w panelu |
| `help` | tekst | nie | podpowiedź pod etykietą |
| `default` | zależnie od typu | tak | **wartość startowa**, nadawana tylko przy pierwszej publikacji ustawienia |
| `limits.min`, `limits.max` | liczba ≥ 0 | nie | granice dla `number` i `duration` |
| `min`, `max` | liczba ≥ 0 | nie | skrót dla `limits.min` / `limits.max` |

**Ważne:** `default` działa tylko raz. Jeśli ustawienie już ma wartość w bazie (bo ktoś je zapisał w panelu albo przyszło z wcześniejszej wersji planu), zmiana `default` w planie niczego nie nadpisze. Wartości zmienia się w zakładce „Ustawienia”. Usunięcie ustawienia z planu nie kasuje jego wartości w bazie.

### Typy ustawień

| Typ | Wartość | Przykład | Walidacja |
| --- | --- | --- | --- |
| `weekly_schedule` | lista `{ days, from, to }` | `[{ days: [1,2,3,4,5], from: "16:00", to: "22:00" }]` | `from < to`; przedziały tego samego dnia nie mogą się nakładać; godziny wyrównane do `granularity`; dni unikalne |
| `date_blocks` | lista `{ id?, from, to, note_internal?, note_public? }` | `[{ from: "2026-12-24T00:00", to: "2026-12-25T00:00", note_public: Wigilia }]` | `from < to`, data i godzina lokalnie; `id` unikalne (nadaje je serwer, w planie można pominąć); `note_internal` ≤ 2000 znaków, `note_public` ≤ 500 |
| `date_list` | lista dat | `["2026-12-24", "2026-12-31"]` | daty unikalne i prawdziwe kalendarzowo |
| `price_table` | lista `{ days, from, to, price_per_hour }` | `[{ days: [1,2,3,4,5,6,7], from: "18:00", to: "22:00", price_per_hour: 12000 }]` | jak `weekly_schedule`; cena w groszach, ≥ 0 |
| `duration` | minuty | `15` | liczba całkowita ≥ 0, w granicach `limits` |
| `number` | liczba całkowita | `6` | w granicach `limits` |

`note_public` widzi mieszkaniec w portalu (np. „Zawody szkolne”), `note_internal` tylko panel.

### Ustawienia w szablonach MVP

| Klucz | Typ | Właściciel | Do czego |
| --- | --- | --- | --- |
| `dlugosc_pinu` | `number` 4–8 | operator | długość PIN-u dla nowych rezerwacji |
| `godziny_operatora` | `weekly_schedule` | operator | `calendar.operator` |
| `blokady_szkoly` | `date_blocks` | szkoła | `calendar.school` |
| `przerwy_serwisowe` | `date_blocks` | operator | `calendar.maintenance` |
| `dni_wolne_od_szkoly` | `date_list` | szkoła | `calendar.school_days_off` |
| `cennik` | `price_table` | operator | `pricing.table` |
| `czas_na_platnosc` | `duration` 5–30 | operator | `booking.hold` |

## 7. Odwołania `settings.<klucz>`

W miejscach, gdzie plan wskazuje dane z panelu, wpisuje się odwołanie `settings.<klucz>`. Ładowarka sprawdza, że:

- ustawienie istnieje w planie (po scaleniu) albo ma już wartość w bazie (`unknown_reference`),
- ma typ, którego wymaga dane pole (`invalid_value` z komunikatem „musi mieć typ …”).

| Pole | Wymagany typ |
| --- | --- |
| `calendar.school[i]` (gdy tekst) | `date_blocks` |
| `calendar.operator` | `weekly_schedule` |
| `calendar.maintenance` | `date_blocks` |
| `calendar.school_days_off` | `date_list` |
| `pricing.table` | `price_table` |
| `booking.hold` (gdy tekst) | `duration` |

## 8. Reguły semantyczne

Po przejściu schematu ładowarka sprawdza rzeczy, których nie da się opisać samym typem pola:

| Reguła | Kod błędu |
| --- | --- |
| `booking.slot` jest wielokrotnością `calendar.granularity` | `not_aligned` |
| godziny w `calendar.school`, każdym `weekly_schedule` i `price_table` są wyrównane do `granularity` | `not_aligned` |
| żadna godzina nie leży ściśle między 02:00 a 03:00, a żaden przedział nie obejmuje całego okna 02:00–03:00 (zmiana czasu) | `not_allowed_dst_window` |
| każde urządzenie ma zainstalowany sterownik (`sim`) | `unknown_driver` |
| każdy punkt wskazuje istniejące urządzenie | `unknown_reference` |
| urządzenie punktu to zamek (`kind: lock`), bo tylko zamek obsługuje PIN | `no_credential_strategy` |
| każda ścieżka zawiera tylko istniejące punkty | `unknown_reference` |
| `access.path` wskazuje istniejącą ścieżkę | `unknown_reference` |
| nazwy w `resources` są unikalne | `invalid_value` |
| czas na płatność (liczba albo `default` wskazanego ustawienia) jest dodatnią liczbą minut | `invalid_value` |
| wartości `default` ustawień przechodzą walidację swojego typu | `invalid_value` |

Edytor w panelu dokłada dwie reguły tożsamości: `facility.slug` i `facility.school` muszą być takie same jak w opublikowanej wersji (`invalid_value`).

## 9. Kody błędów

| Kod | Znaczenie | Typowa naprawa |
| --- | --- | --- |
| `yaml_syntax` | YAML się nie parsuje (wcięcia, dwukropek, duplikat klucza, aliasy) | popraw wcięcia (spacje, nie taby), usuń powtórzony klucz |
| `unknown_template` | `extends` wskazuje nieistniejący szablon albo tworzy cykl | użyj `orlik-samoobslugowy` lub `sala-z-obsluga` |
| `unknown_section` | sekcja spoza listy z [sekcji 5](#5-sekcje-planu); `lighting` wymaga modułu Dyspozytor | usuń sekcję |
| `unknown_field` | pole, którego sekcja nie zna (literówka, np. `max_slot`) | sprawdź nazwę w słowniku |
| `unknown_setting_type` | `settings.<x>.type` spoza listy typów | użyj jednego z 6 typów |
| `invalid_value` | zły typ lub zakres wartości, zła wartość domyślna ustawienia, zmiana sluga lub szkoły | czytaj komunikat: podaje pole i powód |
| `not_aligned` | wartość nie jest wielokrotnością siatki | zaokrąglij do `granularity` (domyślnie 15 min) |
| `not_allowed_dst_window` | godzina w oknie zmiany czasu 02:00–03:00 | przesuń granicę poza to okno |
| `missing_setting` | pole wymaga ustawienia danego typu, a nie ma żadnego | zadeklaruj ustawienie |
| `ambiguous_binding` | jest kilka ustawień pasującego typu, a pole nie wskazuje którego | wpisz `settings.<klucz>` jawnie |
| `unknown_reference` | odwołanie do nieistniejącego ustawienia, urządzenia, punktu lub ścieżki | popraw nazwę |
| `unknown_driver` | sterownik niezainstalowany | w MVP tylko `sim` |
| `no_credential_strategy` | punkt wejścia na urządzeniu, które nie przyjmuje PIN-u | przypnij punkt do zamka |

Błędy publikacji (HTTP):

| Kod | Status | Kiedy |
| --- | --- | --- |
| `plan_invalid` | 422 | plan ma błędy; lista w `details.errors` |
| `paths_in_use` | 422 | zmiana w `access`, `devices`, `access_points` lub `paths`, gdy obiekt ma aktywne kody na przyszłe terminy |
| `plan_version_conflict` | 409 | ktoś opublikował nowszą wersję w międzyczasie |
| `forbidden` | 403 | publikować może tylko operator MOSiR |

## 10. Publikacja i wersje

- Każda publikacja tworzy nową, **niezmienną** wersję planu (`plan_version`), a poprzednia dostaje status `archived`. Historia jest w edytorze i można wczytać starą wersję do edytora.
- Publikuje tylko **operator MOSiR**. Dyrektor szkoły widzi plan, może go sprawdzić i przekazać zmiany operatorowi.
- Żądanie publikacji niesie `expectedVersion`. Gdy w bazie jest już nowsza wersja, publikacja jest odrzucana (`plan_version_conflict`), żeby nie nadpisać cudzej zmiany.
- W tej samej transakcji: aktualizacja obiektu, zasobów, urządzeń i punktów (po nazwie, więc id są stabilne), nowa wersja planu, nowe ustawienia z wartościami `default`, przeliczenie blokad kalendarza i zdarzenie `plan.published` w dzienniku obiektu.
- **Zmiana wejścia przy aktywnych kodach jest odrzucana** (`paths_in_use`). Kod klienta jest już wgrany na konkretne zamki. Przeniesienie kodów na nowe zamki jest poza MVP. Zmiany modelu rezerwacji, kalendarza, cennika czy opisu publikują się normalnie.
- Portal czyta zawsze bieżącą wersję, więc zmiana działa od razu. Opłacone rezerwacje zachowują zapłaconą cenę.

API (sesja panelu, ciasteczko):

| Metoda | Ścieżka | Kto | Co |
| --- | --- | --- | --- |
| `GET` | `/api/v1/panel/facilities/{id}/plan` | szkoła, operator | bieżąca wersja, historia, szablon, podgląd, słownik |
| `POST` | `/api/v1/panel/facilities/{id}/plan/validate` | szkoła, operator | `{ yaml }` → `{ ok, errors, summary, changedSections }`, nic nie zapisuje |
| `POST` | `/api/v1/panel/facilities/{id}/plan/publish` | operator | `{ yaml, expectedVersion }` → `{ number, changedSections }` |
| `GET` | `/api/v1/panel/plan-docs/docs` | szkoła, operator | ta dokumentacja z wygenerowanym słownikiem |
| `GET` | `/api/v1/panel/plan-docs/skill` | szkoła, operator | skill dla agenta AI |

## 11. Edytor w panelu

`/panel/obiekty/[id]/plan`, zakładka „Plan obiektu (DSL)”.

- **Edytor YAML** z kolorowaniem składni. Plan sprawdza się sam ok. 0,6 s po ostatnim naciśnięciu klawisza, a przycisk „Sprawdź” wymusza sprawdzenie od razu. Tab wstawia dwie spacje.
- Linie z błędami są zaznaczone na czerwono. Kliknięcie błędu na liście przenosi kursor do tej linii. Błąd w szablonie przełącza na zakładkę „Szablon”.
- **„Co mówi plan”**: plan opisany po ludzku. Sekcje, które zmieni edycja, są podświetlone i oznaczone „zmiana”. Zmiany samych komentarzy nie liczą się jako zmiana.
- **Szablon**: plan bazowy tylko do odczytu.
- **Historia**: wszystkie wersje z datą i autorem, „Wczytaj do edytora” przy starszych.
- **Słownik**: sekcje i pola generowane ze schematów, które zarejestrowały moduły.
- **Opublikuj** jest aktywne tylko dla operatora, gdy plan jest poprawny i różni się od opublikowanego. Dialog pokazuje, które sekcje się zmienią.

## 12. Przepisy

**Dłuższe sloty i rezerwacje cykliczne na Orliku**

```yaml
booking:
  slot: 90m
  types: [single, recurring]
```

**Wyłączenie sprzedaży (obiekt widoczny, bez rezerwacji)**

```yaml
booking:
  types: []
```

**Inna długość PIN-u na start**

```yaml
settings:
  dlugosc_pinu:
    default: 4
```

**Własny cennik startowy obiektu** (lista zastępuje cennik z szablonu w całości)

```yaml
settings:
  cennik:
    default:
      - { days: [1, 2, 3, 4, 5], from: "16:00", to: "18:00", price_per_hour: 8000 }
      - { days: [1, 2, 3, 4, 5], from: "18:00", to: "22:00", price_per_hour: 12000 }
      - { days: [6, 7], from: "08:00", to: "22:00", price_per_hour: 10000 }
```

Gdy obiekt już działa, cenę zmienia się w zakładce „Ustawienia”, nie w planie.

**Szkoła kończy lekcje o 14:30 w piątki**

```yaml
calendar:
  school:
    - { days: [1, 2, 3, 4], from: "08:00", to: "15:00" }
    - { days: [5], from: "08:00", to: "14:30" }
    - settings.blokady_szkoly
```

Lista `school` zastępuje tę z szablonu, więc odwołanie do blokad szkoły trzeba powtórzyć.

**Prostsza ścieżka wejścia** (tylko bez aktywnych kodów; inaczej `paths_in_use`)

```yaml
paths:
  default:
    points: [brama]
    label: [Wpisz PIN z biletu na kłódce bramy.]
```

**Nowy zamek na furtce**

```yaml
devices:
  wicket_lock: { driver: sim, kind: lock, battery: 100, bring: "2 baterie CR123A" }
access_points:
  furtka: { device: wicket_lock, position: 0 }
paths:
  default:
    points: [furtka, zaplecze]
    label:
      - Wejdź furtką od ul. Husarskiej, wpisz PIN.
      - Tym samym kodem otworzysz zaplecze.
```

## 13. Rozszerzanie języka

Język to suma sekcji zarejestrowanych przez moduły. Każda sekcja to `{ name, schema }` ze schematem zod (`.strict()`), złożona w `planSections` w `src/modules/plans/schema.ts`. Słownik w edytorze i w tej dokumentacji jest generowany z tych schematów, więc nowy moduł (np. oświetlenie Dyspozytora: sekcja `lighting`) dopisuje swoją sekcję i od razu pojawia się w słowniku. Nowy sterownik urządzeń rozszerza listę dozwolonych `driver` bez zmian w planach.

Nowy szablon to nowy plik w `plans/templates/`. Nowy obiekt demo to plik w `plans/demo/` wczytywany przez seed.

## 14. Granice MVP

- Jeden zasób rezerwowany na obiekt (cały obiekt).
- Tylko sterownik `sim` i poświadczenie `pin`.
- Brak sekcji reguł i automatyzacji (`rules`) oraz wyrażeń CEL z pierwotnej specyfikacji. Zachowania typu „zgaś światło po rezerwacji” są w kodzie modułów, nie w planie.
- Zmiana ścieżek przy aktywnych kodach jest odrzucana zamiast przenosić kody na nowe zamki.
- Edytor to pole tekstowe z kolorowaniem, bez podpowiadania pól w trakcie pisania.
