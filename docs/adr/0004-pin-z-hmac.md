# ADR 0004: PIN wyliczany z HMAC, nigdy nie zapisywany

Status: przyjęta (10.12.2026)

## Kontekst

Mieszkaniec dostaje PIN długości 4–8 cyfr, ustawianej przez operatora (domyślnie 6) do zamków na ścieżce obiektu. Wyciek bazy nie powinien ujawniać działających kodów, a dyspozytor ani panel nie potrzebują ich widzieć.

## Decyzja

- `pin = uint32(HMAC_SHA256(PIN_SECRET_v{key_version}, grantId + ":" + pinVersion)[0..4]) mod 10**pin_length`, dopełnione zerami do `pin_length` cyfr. Długość jest zapisywana w `access_grant.pin_length` przy holdzie i nie zmienia się dla istniejących grantów ani kodów na zamkach.
- Słabe PIN-y (`000000`, `123456`, ciągi i powtórzenia) zwiększają `pin_version`.
- Kolizje na tych samych zamkach wykrywa `pin_lookup = HMAC(PIN_LOOKUP_SECRET, pin)`, sprawdzany przy potwierdzeniu rezerwacji, zanim klient zobaczy PIN.
- Bilet, mail i strona `/r/<token>` wyliczają PIN na bieżąco. Symulowany zamek (`sim_code`) przechowuje tylko HMAC `pin_lookup`. Jawny PIN jest w bilecie i skrzynce demo (`dev_mailbox`).
- Każda para termin × punkt ścieżki ma przydział z oknem `[start − 10 min, koniec + 5 min)`; reconciler wgrywa i usuwa kody na zamkach.

## Konsekwencje

- Cztery cyfry dają 10 000 kombinacji. Przy 5 próbach / 10 min to około 720 prób dziennie, zanim zareaguje operator. Alert i czasowa blokada klawiatury wymagają reakcji operatora; krótszy PIN jest świadomym kompromisem wygody i bezpieczeństwa.

- PIN-u nie ma w tabelach domeny, dzienniku zdarzeń ani payloadach zadań (test `I-N1`).
- Zmiana sekretu dotyczy tylko nowych grantów (`key_version` w grancie). Pełny proces rotacji jest poza MVP.
- Seria używa jednego PIN-u w wielu rozłącznych oknach. Trzeba sprawdzić, czy TTLock na to pozwala, zanim podłączymy prawdziwy sprzęt.
