# ADR 0002: Zdarzenia synchroniczne w transakcji, tabela `job` jako outbox

Status: przyjęta (10.12.2026)

## Kontekst

Opłacenie rezerwacji dotyka kilku modułów: płatności, rezerwacji, dostępu (PIN), powiadomień i oświetlenia. Stan „zapłacone, a kodu brak” po awarii procesu jest niedopuszczalny. Moduły nie mogą też importować się nawzajem w dowolnych kierunkach.

## Decyzja

- `ctx.emit()` zapisuje zdarzenie w `event_log` i wywołuje zarejestrowane handlery **w tej samej transakcji**, z limitem głębokości 8.
- Handlery robią tylko zapisy w bazie. Wszystko zewnętrzne (mail, komenda do zamka, zwrot w bramce, budzik wygaśnięcia) to wiersz w tabeli `job`, zapisany w tej samej transakcji i wykonany po commicie przez worker (`FOR UPDATE SKIP LOCKED`, deduplikacja po `dedupe_key`, ponowienia z narastającym odstępem).
- Moduły rejestrują handlery w jednym miejscu, `src/composition.ts`. Moduły niżej w grafie dostają dane z wyższych przez porty podpinane tam samo.

## Konsekwencje

- Płatność, potwierdzenie, grant i zlecenie biletu zapisują się razem albo wcale. Po restarcie worker nadrabia zaległe zadania.
- `event_log` i `job` są gotowym outboxem; broker można dodać za tym samym interfejsem.
- Handlery muszą być idempotentne (compare-and-set), bo webhook może przyjść drugi raz.
- Długi łańcuch handlerów wydłuża transakcję; przy obecnym ruchu to nie problem.
