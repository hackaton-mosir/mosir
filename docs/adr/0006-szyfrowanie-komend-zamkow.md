# ADR 0006: Szyfrowanie komend zamków AES-128 i HMAC-SHA256

Status: przyjęta (11.12.2026)

## Kontekst

Brief MOSiR wymaga AES-128 i SHA-256 w komunikacji z zamkami. Sterownik symulatora przekazywał wcześniej jawne argumenty do implementacji urządzenia. Potrzebujemy działającego, testowanego kanału bez zmiany interfejsu `DeviceDriver` i bez migracji bazy.

## Decyzja

- Każde `installCode`, `removeCode`, `remoteUnlock` i `setSwitch` przechodzi przez kopertę szyfrowaną po stronie sterownika i weryfikowaną przez odbiornik symulowanego urządzenia przed zmianą stanu. JSON zawiera typ komendy i argumenty, w tym PIN oraz okres ważności; odpowiedzi i odczyty stanu nie są objęte tym protokołem.
- HKDF-SHA256 wyprowadza z `LOCK_CHANNEL_SECRET` i identyfikatora urządzenia oddzielny klucz AES o długości 16 bajtów oraz klucz HMAC o długości 32 bajtów. Wersja protokołu i osobne konteksty HKDF rozdzielają zastosowania kluczy. Sekret ma minimum 32 znaki; publiczny domyślny sekret jest dozwolony wyłącznie przy `DEV_MODULES=1`.
- AES-128-CTR korzysta z nowego losowego IV (16 bajtów) dla każdej komendy. Encrypt-then-MAC: HMAC-SHA256 obejmuje uporządkowaną tablicę JSON: wersja, identyfikator urządzenia, nonce, czas wystawienia, IV i szyfrogram. Odbiornik sprawdza MAC przez `timingSafeEqual` przed odszyfrowaniem i odrzuca zły adres urządzenia lub niepoprawny payload.
- Losowy nonce (16 bajtów) jest pamiętany przed wykonaniem komendy. Odbiornik odrzuca powtórzenia, komendy starsze niż 60 sekund oraz czas wystawienia ponad 5 sekund w przyszłości. Wygasłe nonce są usuwane z pamięci. Kanał używa zegara transmisji serwera, niezależnie od demonstracyjnego zegara rezerwacji.

## Konsekwencje

- PIN i argumenty nie przekraczają granicy sterownik–symulator w postaci jawnej. Testy obejmują wszystkie komendy, manipulacje szyfrogramem/MAC/metadanymi, niewłaściwy klucz lub odbiorcę, replay i wygaśnięcie.
- Symulator działa w tym samym procesie: nie jest to połączenie z prawdziwym zamkiem ani implementacja protokołu producenta. Pamięć nonce jest lokalna dla procesu i zeruje się przy restarcie; wiele procesów nie współdzieli ochrony przed replay. Ponowienie operacji biznesowej wymaga nowej koperty.
- Prawdziwa integracja TTLock wymaga protokołu i SDK producenta, bezpiecznego provisioningu kluczy do urządzeń, rotacji i unieważniania kluczy, trwałej ochrony przed replay po restarcie, synchronizacji zegarów oraz uwierzytelnionego transportu (np. TLS do bramki). Niniejsza koperta nie deklaruje zgodności z protokołem TTLock.
