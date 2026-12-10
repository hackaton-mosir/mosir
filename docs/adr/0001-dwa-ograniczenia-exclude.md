# ADR 0001: Dwa ograniczenia EXCLUDE zamiast jednego

Status: przyjęta (10.12.2026)

## Kontekst

Rezerwacja nie może nachodzić na inną rezerwację tego samego zasobu ani na czas szkoły lub przerwę serwisową. Blokady mogą się za to nakładać: dzień otwarty szkoły wypada w środku stałego grafiku lekcji, przerwa serwisowa w czasie lekcji. Sprawdzanie tego tylko w aplikacji przegrywa z wyścigiem dwóch równoległych żądań.

## Decyzja

Wszystkie zajętości są wierszami `calendar_entry` z warstwą: `layer = 0` blokada, `layer = 1` rezerwacja. Postgres z `btree_gist` pilnuje dwóch ograniczeń na przedziałach półotwartych `[start, end)`:

- `cal_no_double_booking`: dwie aktywne rezerwacje tego samego zasobu nie nachodzą na siebie,
- `cal_no_booking_in_blocked_time`: aktywne wiersze różnych warstw nie nachodzą na siebie (operator `<>` na `layer`).

Aplikacja dodatkowo bierze advisory lock na zasób i sprawdza kolizję jawnie, żeby zwrócić czytelny błąd (`school_time`, `slot_taken`). Kod `23P01` z bazy mapujemy na `slot_taken`.

## Konsekwencje

- Gwarancja „nigdy w czasie szkoły” nie zależy od poprawności kodu. Test `I-K1` wstawia rezerwację surowym SQL i dostaje `23P01`; test `I-R1` puszcza dwa równoległe holdy i dokładnie jeden wygrywa.
- Blokady zachowują własne opisy i klucze źródła, nie trzeba ich scalać.
- Drizzle nie zna tych ograniczeń, więc są w ręcznej migracji `0001_invariants.sql`, a test sprawdza ich obecność w `pg_constraint`.
- Dodanie blokady na istniejącą rezerwację wymaga kolejności: najpierw zwolnić kolidujące rezerwacje (konflikt), potem wstawić blokadę.
