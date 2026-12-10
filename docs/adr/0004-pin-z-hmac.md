# ADR 0004: PIN wyliczany z HMAC, skrót w pamięci zamka

Status: przyjęta (10.12.2026)

## Kontekst

Mieszkaniec dostaje PIN długości 4–8 cyfr, ustawianej przez operatora (domyślnie 6) do zamków na ścieżce obiektu. Tabele dostępu mają zawierać tylko skróty kodów. Dyspozytor nie odczytuje PIN-ów rezerwacji; kod serwisowy widzi raz, przy wydaniu. Skrzynka demo zawiera jawne bilety i nie spełnia założenia ochrony kodów przy wycieku całej bazy.

## Decyzja

- `pin = uint32BE(HMAC_SHA256(PIN_SECRET_V1, grantId + ":" + pinVersion)[0..4]) mod 10**pin_length`, dopełnione zerami do `pin_length` cyfr. Długość jest zapisywana w `access_grant.pin_length` przy holdzie (dla kodu serwisowego przy wydaniu) i nie zmienia się dla istniejących grantów ani kodów na zamkach.
- Słabe PIN-y (`000000`, `123456`, ciągi i powtórzenia) zwiększają `pin_version`.
- Kolizje na tych samych zamkach wykrywa `pin_lookup = HMAC(PIN_LOOKUP_SECRET, pin)`, sprawdzany przy potwierdzeniu rezerwacji albo wydaniu kodu serwisowego, przed pokazaniem PIN-u.
- Bilet, mail i strona `/r/<token>` wyliczają PIN na bieżąco. Symulowany zamek (`sim_code`) przechowuje tylko HMAC `pin_lookup`. Jawny PIN jest w bilecie i skrzynce demo (`dev_mailbox`).
- Każda para termin × punkt ścieżki ma przydział z oknem `[start − 10 min, koniec + 5 min)`; kod serwisowy ma jeden przydział bez terminu, ważny 30 minut od wydania. Reconciler wgrywa i usuwa kody na zamkach.

## Konsekwencje

- Cztery cyfry dają 10 000 kombinacji. Przy 5 próbach / 10 min to około 720 prób dziennie, zanim zareaguje operator. Alert i czasowa blokada klawiatury wymagają reakcji operatora; krótszy PIN jest świadomym kompromisem wygody i bezpieczeństwa.
- PIN-u nie ma w tabelach domeny, dzienniku zdarzeń ani payloadach zadań (test `I-N1`).
- Grant zapisuje `key_version`, ale implementacja obsługuje tylko V1. Podmiana `PIN_SECRET_V1` zmieni także PIN-y odtwarzane dla istniejących grantów i może rozjechać je z kodami na zamkach. Rotacja z obsługą wielu wersji jest poza MVP.
- Seria używa jednego PIN-u w wielu rozłącznych oknach. Trzeba sprawdzić, czy TTLock na to pozwala, zanim podłączymy prawdziwy sprzęt.
