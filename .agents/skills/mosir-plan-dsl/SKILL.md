---
name: mosir-plan-dsl
description: Write, edit, review and fix facility plans in the "Sport po dzwonku" plan DSL (YAML) for MOSiR Lublin school sports facilities - slots, school/operator calendar layers, pricing, settings, devices, access points and entry paths. Use when asked to create a plan for a new facility, change how a facility works (slot length, recurring bookings, school hours, locks, entry path), explain a plan, or fix plan validation errors such as not_aligned, unknown_field or paths_in_use.
---

# DSL planu obiektu — skill dla agenta

Plan obiektu to YAML, który mówi, jak obiekt działa. Twoje zadanie to napisać albo zmienić plan tak, żeby **przeszedł walidację za pierwszym razem** i zmieniał tylko to, o co prosi użytkownik.

Pełna dokumentacja: `docs/dsl-planu.md` w repo (albo przycisk „Pobierz pełną dokumentację” w edytorze planu). Na końcu tego pliku jest słownik pól i treść szablonów wygenerowane z kodu, więc są zawsze aktualne.

## Zasady, których nie łamiesz

1. **Plan opisuje działanie, panel trzyma dane.** Bieżące ceny, godziny dla mieszkańców, blokady szkoły, przerwy i dni wolne zmienia się w zakładce „Ustawienia”, nie w planie. `default` ustawienia działa tylko przy pierwszej publikacji ustawienia. Jeśli ktoś prosi „zmień cenę na 150 zł” dla działającego obiektu, powiedz mu, że to ustawienie `cennik` w panelu, a nie zmiana planu.
2. **Minimalna zmiana.** Plan obiektu zwykle ma `extends` i nadpisuje tylko różnice. Nie przepisuj całego szablonu do planu.
3. **Listy zastępują, mapy się scalają.** Gdy nadpisujesz listę z szablonu (`calendar.school`, `paths.<x>.label`, `resources`, `default` ustawienia, `amenities`), podajesz ją w całości. Przykład: zmieniając grafik szkoły, powtórz `- settings.blokady_szkoly`.
4. **`facility.slug` i `facility.school` się nie zmieniają** po pierwszej publikacji.
5. **Czas szkoły blokuje sprzedaż bez wyjątków.** Nie próbuj „otwierać” obiektu w godzinach lekcji przez godziny operatora.
6. **Zmiana wejścia przy aktywnych kodach jest odrzucana** (`paths_in_use`): sekcje `access`, `devices`, `access_points`, `paths`. Uprzedź o tym użytkownika, zanim zaproponujesz taką zmianę.
7. Nie wymyślaj sekcji ani pól. Wszystko poza słownikiem to `unknown_section` / `unknown_field`. Nie ma sekcji `rules`, `lighting` ani wyrażeń.

## Ściąga składni

| Rzecz | Zapis |
| --- | --- |
| czas trwania | `90m`, `2h`, `30d` albo liczba minut. Bez ułamków (`1.5h` = błąd) |
| godzina | `"18:00"` zawsze w cudzysłowie; `"24:00"` = koniec doby |
| dni | `[1, 2, 3, 4, 5]`, 1 = poniedziałek, 7 = niedziela |
| data / data+godzina | `"2026-12-24"` / `"2026-12-24T17:00"` (lokalnie, Europe/Warsaw) |
| kwota | grosze: `12000` = 120 zł |
| odwołanie do ustawienia | `settings.<klucz>` |
| przedziały | `[od, do)`: 18:00–19:00 i 19:00–20:00 nie kolidują |

## Pułapki, które psują walidację

- **Siatka:** `booking.slot` i wszystkie godziny w grafiku szkoły, godzinach operatora i cenniku muszą być wielokrotnością `calendar.granularity` (domyślnie 15 min). `slot: 50m` → `not_aligned`.
- **Slot 30–240 min**, `max_slots` 1–8.
- **Zmiana czasu:** żadna godzina ściśle między 02:00 a 03:00 i żaden przedział obejmujący całe 02:00–03:00 (`not_allowed_dst_window`).
- **Nakładanie:** w `weekly_schedule` i `price_table` przedziały tego samego dnia nie mogą się nakładać, a `from < to`.
- **Typ odwołania:** `calendar.operator` → `weekly_schedule`; `calendar.school[i]` i `calendar.maintenance` → `date_blocks`; `calendar.school_days_off` → `date_list`; `pricing.table` → `price_table`; `booking.hold` → `duration`.
- **Wejście:** punkt (`access_points`) wskazuje istniejące urządzenie z `kind: lock`; ścieżka (`paths`) wskazuje istniejące punkty; `access.path` wskazuje istniejącą ścieżkę. Sterownik tylko `sim`.
- **Literówki w nazwach pól** (`max_slot`, `leadtime`, `capacityLabel` w `resources`; tam jest `capacity_label`). W `facility` pola są w camelCase (`urlSlug`, `photoHue`), w pozostałych sekcjach w snake_case.
- **Wcięcia:** spacje, nie taby. Powtórzony klucz w tej samej mapie to błąd składni.

## Jak pracujesz

1. **Ustal obiekt i szablon.** Boisko → `orlik-samoobslugowy`. Sala lub basen → `sala-z-obsluga`. Przeczytaj szablon na końcu tego pliku, zanim cokolwiek nadpiszesz.
2. **Ustal, czy prośba to plan czy ustawienie** (zasada 1). Jeśli ustawienie, powiedz to i zakończ.
3. **Napisz najmniejszą zmianę.** Pokaż ją jako fragment YAML albo cały plan, jeśli to nowy obiekt.
4. **Sprawdź plan**, zanim oddasz wynik:
   - w repo: `npx tsx scripts/check-plan.ts plans/demo/<obiekt>.yaml` (wypisze błędy z linią albo podsumowanie),
   - w panelu: wklej do edytora „Plan obiektu (DSL)”, sprawdzi się sam po chwili,
   - przez API: `POST /api/v1/panel/facilities/{id}/plan/validate` z `{ "yaml": "..." }`.
   Bez narzędzi przejdź ręcznie checklistę niżej.
5. **Napraw błędy po kolei.** Walidacja ma etapy: po naprawie błędu składni mogą wyjść błędy z dalszego etapu. Linia błędu wskazuje klucz. `file` w błędzie oznacza błąd w szablonie.
6. **Opisz zmianę po ludzku:** co klient zobaczy w portalu (np. „sloty po 1,5 h, można rezerwować cyklicznie”) i które sekcje się zmieniają. Publikuje operator MOSiR przyciskiem „Opublikuj”.

## Checklista przed oddaniem

- [ ] Każda sekcja i pole jest w słowniku na końcu pliku.
- [ ] `slot` i wszystkie godziny są wyrównane do siatki, slot 30–240 min.
- [ ] Godziny w cudzysłowie, kwoty w groszach, dni 1–7.
- [ ] Nadpisane listy są kompletne (np. `calendar.school` nadal zawiera `settings.blokady_szkoly`).
- [ ] Odwołania `settings.x` wskazują ustawienia właściwego typu.
- [ ] Punkty → istniejące zamki, ścieżki → istniejące punkty, `access.path` istnieje.
- [ ] `slug` i `school` bez zmian.
- [ ] Jeśli zmieniasz `access`/`devices`/`access_points`/`paths`, uprzedziłeś o `paths_in_use`.

## Kody błędów → naprawa

| Kod | Naprawa |
| --- | --- |
| `yaml_syntax` | wcięcia, dwukropki, duplikat klucza |
| `unknown_template` | `orlik-samoobslugowy` albo `sala-z-obsluga` |
| `unknown_section` / `unknown_field` | usuń albo popraw nazwę wg słownika |
| `unknown_setting_type` | `weekly_schedule`, `date_blocks`, `date_list`, `price_table`, `duration`, `number` |
| `invalid_value` | przeczytaj komunikat: podaje pole i powód (zakres, typ, zmiana sluga/szkoły) |
| `not_aligned` | zaokrąglij do siatki |
| `not_allowed_dst_window` | przesuń poza 02:00–03:00 |
| `missing_setting` / `ambiguous_binding` | zadeklaruj ustawienie / wskaż `settings.<klucz>` jawnie |
| `unknown_reference` | popraw nazwę ustawienia, urządzenia, punktu albo ścieżki |
| `unknown_driver` | `driver: sim` |
| `no_credential_strategy` | punkt wejścia musi być na zamku (`kind: lock`) |
| `paths_in_use` (publikacja) | zmiana wejścia poczeka, aż miną aktywne rezerwacje; albo zmień tylko resztę planu |
| `plan_version_conflict` (publikacja) | odśwież, nanieś zmianę na nową wersję |

## Przykład: nowa sala

Prośba: „Dodaj salę gimnastyczną SP 31, siatkówka i koszykówka, wejście boczne, PIN 4 cyfry, maks. 3 sloty pod rząd”.

```yaml
extends: sala-z-obsluga
facility:
  slug: sala-husarska
  urlSlug: sala-gimnastyczna-sp31
  name: Sala gimnastyczna SP 31
  type: sala
  school: sp-31
  address: ul. Husarska 7, Lublin
  description: Sala do siatkówki i koszykówki. Wejście boczne prowadzi wyłącznie do części sportowej.
  amenities: [Szatnia, Prysznice, Siatki]
  disciplines: [siatkówka, koszykówka]
  photoHue: 28
booking:
  max_slots: 3
settings:
  dlugosc_pinu:
    default: 4
```

Opis dla użytkownika: „Sala dziedziczy z szablonu sloty 90 min, rezerwacje jednorazowe i cykliczne, ścieżkę wejście boczne → szatnia → sala i cennik. Zmieniłem maks. liczbę slotów pod rząd na 3 i domyślną długość PIN-u na 4. Ceny i godziny ustawisz w zakładce Ustawienia po publikacji.”
