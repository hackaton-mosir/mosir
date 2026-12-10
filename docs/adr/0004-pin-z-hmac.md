# ADR 0004: PIN wyliczany z HMAC, nigdy nie zapisywany

Status: przyjęta (10.12.2026)

## Kontekst

Mieszkaniec dostaje sześciocyfrowy PIN do zamków na ścieżce obiektu. Wyciek bazy nie powinien ujawniać działających kodów, a dyspozytor ani panel nie potrzebują ich widzieć.

## Decyzja

- `pin = uint32(HMAC_SHA256(PIN_SECRET_v{key_version}, grantId + ":" + pinVersion)[0..4]) mod 1 000 000`, dopełnione zerami.
- Słabe PIN-y (`000000`, `123456`, ciągi i powtórzenia) zwiększają `pin_version`.
- Kolizje na tych samych zamkach wykrywa `pin_lookup = HMAC(PIN_LOOKUP_SECRET, pin)`, sprawdzany przy potwierdzeniu rezerwacji, zanim klient zobaczy PIN.
- Bilet, mail i strona `/r/<token>` wyliczają PIN na bieżąco. Jedyne jawne kopie to pamięć symulowanego zamka (`sim_code`, jak w prawdziwym urządzeniu) i skrzynka demo (`dev_mailbox`).
- Każda para termin × punkt ścieżki ma przydział z oknem `[start − 10 min, koniec + 5 min)`; reconciler wgrywa i usuwa kody na zamkach.

## Konsekwencje

- PIN-u nie ma w tabelach domeny, dzienniku zdarzeń ani payloadach zadań (test `I-N1`).
- Zmiana sekretu dotyczy tylko nowych grantów (`key_version` w grancie). Pełny proces rotacji jest poza MVP.
- Seria używa jednego PIN-u w wielu rozłącznych oknach. Trzeba sprawdzić, czy TTLock na to pozwala, zanim podłączymy prawdziwy sprzęt.
