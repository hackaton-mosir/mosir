# Jak dobrze pisać plan obiektu

Krótko: **pisz tylko to, czym ten obiekt różni się od innych.** Dobry plan zwykle ma 20–60 linii.

## 1. Kolejność pracy

1. **`spaces` i `devices`.** Co się wynajmuje, na jakie części, kto kupuje i jakie urządzenia stoją na drodze klienta. Już z tym obiekt działa: rezerwacje, płatności, bilety, kody, światło.
2. **`extra_schedules` i `extra_fields`.** Tylko jeśli obiekt zależy od czegoś, co dyrektor musi wpisywać (dyżury, mecze, limity).
3. **`actions`.** Co klient albo administrator ma móc zrobić jednym kliknięciem.
4. **`rules`.** Tylko to, czego nie robi system sam (lista w [jezyk.md](jezyk.md), sekcja 1).
5. **`messages`.** Na końcu. Domyślne wiadomości są dobre; nadpisuj, gdy chcesz pokazać przycisk akcji, zdjęcie wejścia albo specyficzną instrukcję.
6. **Sprawdzenie:** walidacja w edytorze, potem symulacja zdarzeń (sekcja 6).

**Edytor w panelu ma trzy widoki tego samego tekstu.**

- **Bloki.** Reguły i akcje układa się jak w Scratchu. Każda zmiana od razu przepisuje sekcje `rules` i `actions`. Błąd kompilatora pokazuje się na bloku, którego dotyczy. Pusty slot jest zawsze błędem, więc planu z dziurą nie da się opublikować.
- **Wiadomości i dane.** Wiadomości mają formularz (temat i treść). Pozostałe sekcje to krótkie pola z YAML-em.
- **YAML.** Pełny tekst planu.

Bloki pokazują cały język. Jeśli tekstu nie da się pokazać jako bloki (błąd składni, wyrażenie, które się nie parsuje, nieznana opcja), edytor wskazuje linię do poprawienia w YAML-u.

## 2. Czego nie pisać

System robi to sam. Takie reguły są zbędne, a często szkodliwe:

| Nie pisz | Bo |
| --- | --- |
| reguły blokującej lekcje albo dni wolne | grafiki szkoły blokują kalendarz same |
| `swiatlo.on` przed rezerwacją i `swiatlo.off` po niej | światło jest automatyczne, z obsługą rezerwacji jedna po drugiej |
| wysyłki biletu po `booking.confirmed` | bilet wychodzi sam; zmień `messages.ticket`, jeśli chcesz inną treść |
| odwołania i zwrotu, gdy szkoła zajmie termin | dzieje się samo |
| alertu przy awarii urządzenia | dzieje się samo; reguła `furtka.failed` tylko dla dodatkowych kroków |
| cen w regułach | ceny są w cenniku w CMS-ie; reguła `booking.pricing` tylko do modyfikacji (weekend, last minute) |

## 3. Nazwy

- Małe litery, polski bez ogonków, `_` między słowami: `furtka`, `drzwi_hali`, `zla_woda`.
- Urządzenia i przestrzenie to rzeczowniki opisujące miejsce: `furtka_od_boiska`, a nie `lock1` ani `ttlock`.
- Akcje to czynność z punktu widzenia osoby, która ją klika: `wejscie`, `zamknij_basen`, `festyn`.
- Webhooki nazywaj od systemu albo czynności: `pogoda`, `karta_miejska`, `zamow_sprzatanie`.
- `name` reguły to zdanie opisujące skutek: „Sprzątanie co 3 rezerwacje”, a nie „reguła 1”. Pokazuje się w dzienniku zdarzeń i w alertach.

## 4. Reguły

**Jedna reguła, jeden cel.** Jeśli `name` wymaga słowa „oraz”, podziel regułę.

**Odmawiaj przed, nie odwołuj po.** Ograniczenie (limit, wiek, warunek) pisz w `booking.requested` z `booking.reject`. Odwoływanie po potwierdzeniu oznacza zwrot pieniędzy i złe doświadczenie klienta.

```yaml
# Dobrze
- name: Mieszkaniec najwyżej 2 razy dziennie
  when: booking.requested
  if: bookings.where(customer = customer, date = booking.date).count >= 2
  do:
    - booking.reject: { reason: Możesz mieć najwyżej 2 rezerwacje dziennie. }

# Źle: klient płaci, a potem dostaje odwołanie
- when: booking.confirmed
  if: bookings.where(customer = customer, date = booking.date).count > 2
  do:
    - booking.cancel: { refund: 100% }
```

**Wartości, które ktoś będzie chciał zmienić, wynoś do `extra_fields`.** `weekly_limit` w CMS-ie zamiast `2` w regule. Dyrektor zmieni limit bez publikowania planu.

**Czas zależny od ludzi wynoś do `extra_schedules`.** Dyżury, mecze, sprzątanie stałe. Nie pisz `if: booking.weekday == tue and booking.start > 17:00`, jeśli to w praktyce „kiedy jest trener”.

**`choose` dla wariantów wykluczających się, kilka `if` dla niezależnych.** Rabat last minute *albo* dopłata weekendowa to `choose`. Dopłata weekendowa *i* rabat klubowy to dwie reguły albo dwa `if`.

**Operacje masowe zawsze z `space` i `date`.**

```yaml
- bookings.where(space = basen, date = today..input.until).cancel: { refund: 100%, reason: Zła jakość wody }
```

Walidator ostrzega, gdy w `bookings.where(…)` z metodą zmieniającą brakuje `space` albo `date`.

**Nie licz w kółko tego samego.** Jeśli kilka reguł używa tego samego filtru, to znak, że potrzebna jest jedna reguła z `if` w środku.

## 5. Linki, przyciski i wiadomości

- **Daj klientowi jedną akcję zamiast kilku przycisków.** `wejscie` (furtka, potem drzwi) jest lepsze niż dwa osobne przyciski, z których klient kliknie zły.
- **Zawsze daj drogę zapasową.** Jeśli wejście opiera się na linku, niech drugie urządzenie ma `accepts: pin` albo wiadomość podaje kod: „Gdyby link nie działał…”.
- **Najważniejsze na górze wiadomości.** Najpierw termin i przycisk wejścia, potem mapa i zdjęcie, na końcu odwołanie.
- **Bez metod administratora w wiadomościach dla klienta.** Walidator i tak to odrzuci.
- **Wstawki zamiast surowych adresów.** `@button("Odwołaj", booking.cancel)`, nigdy wklejony adres.
- **Krótko.** Wiadomość czytana na telefonie przed furtką. Bez regulaminów; link do regulaminu jest w stopce domyślnie.

## 6. Webhooki

- Klucze tylko w `secrets.*` (wpisane w panelu: Plan obiektu → Integracje). Nigdy w planie.
- Sekret w nagłówku (`Authorization`, `X-Api-Key`), nie w adresie.
- Przed publikacją kliknij **Wyślij testowo** przy webhooku. Sprawdzisz klucz, adres i odczyt pól `response` bez czekania na prawdziwą rezerwację.
- Ustaw krótki `timeout`, jeśli od odpowiedzi zależy bilet (np. kod z karty miejskiej). Klient czeka na bilet.
- Deklaruj w `response` tylko pola, których używasz.
- Przy przychodzących deklaruj wszystkie wymagane pola. To Twoja walidacja wejścia.
- Gdy od webhooka zależy coś krytycznego (bilet, wejście), dodaj `on_error` z planem B (np. zostaw kod wygenerowany przez system).

## 7. Sprawdzanie przed publikacją

**W edytorze.** Każdy błąd ma linię i opis. Plan z błędem nie da się opublikować.

**Symulacja.** Wybierz zdarzenie (np. `booking.ended` dla przykładowej rezerwacji) i zobacz, które reguły by się uruchomiły, jak wyliczyłyby się warunki i jakie kroki by się wykonały. Bez efektów ubocznych.

**Na środowisku deweloperskim** z symulatorem urządzeń, bramką płatności i zegarem (`/dev`):
1. zrób rezerwację i opłać ją w bramce testowej;
2. otwórz wiadomość w skrzynce deweloperskiej i kliknij przyciski;
3. przesuń zegar o godzinę i sprawdź reguły `booking.ended`;
4. wyłącz urządzenie w symulatorze i sprawdź drogę zapasową.

**Lista kontrolna:**

- [ ] Każda reguła ma `name` opisujące skutek.
- [ ] Żadna reguła nie powtarza tego, co system robi sam.
- [ ] Ograniczenia są w `booking.requested`, nie po potwierdzeniu.
- [ ] Liczby do zmiany są w `extra_fields`.
- [ ] Każde wejście ma drogę zapasową.
- [ ] Każde `bookings.where(…)` z metodą ma `space` i `date`.
- [ ] Sekrety są tylko w `secrets.*`.
- [ ] Przeklikane w dev: rezerwacja, wiadomość, przyciski, awaria urządzenia.

## 8. Częste błędy walidacji

| Komunikat | Co zrobić |
| --- | --- |
| `Nieznana nazwa "furtak"` | literówka albo brak w `devices` / `spaces` / … |
| `Metoda "open" nie istnieje dla rodzaju "light"` | światło ma `on` i `off` |
| `"booking" nie istnieje w zdarzeniu "every day 06:30"` | harmonogram nie dotyczy rezerwacji; użyj `bookings.where(…)` |
| `Krok "furtka.open" niedozwolony w "booking.requested"` | decyzje są bez efektów ubocznych; przenieś do `booking.confirmed` |
| `"set" na "price" poza "booking.pricing"` | ceny zmieniaj tylko w regule `pricing` |
| `Akcja "zla_woda" (who: admin) użyta w wiadomości dla klienta` | daj klientowi tylko metody rezerwacji, urządzeń z jego przestrzeni i akcje `who: customer` |
| `Cykl: sprzatanie → booking.cancelled → sprzatanie` | reguła wywołuje sama siebie przez zdarzenie; zmień `when` albo dodaj warunek |
| `Sterownik "tlock" nie jest zainstalowany` | literówka albo brak wtyczki (lista w panelu) |
| `Sterownik "shelly" nie obsługuje rodzaju "lock"` | dobierz inny sterownik albo rodzaj |
