---
name: mosir-devices-simulator
description: Software simulator for smart locks/padlocks (TTLock-style), turnstiles, lights, intercom and cameras, plus access-code generation/revocation, access paths, passage mode, event log, alerts (5 failed attempts, battery < 20%, tamper, offline), service codes and operator remote unlock. Use when building areas 03-06 (keyless entry, check-in, dispatcher dashboard, plan B) or scenarios S1, S4-S8.
---

# Symulator urządzeń i kody dostępu

Sprzęt nie istnieje — budujemy symulator z API, który zachowuje się jak TTLock. Kontekst: `mosir-domain`.

## Architektura

```
Core (rezerwacje, kody)  ──DeviceGateway (interfejs)──>  SimulatedGateway  (dziś)
                                                    └─>  TTLockGateway    (później, ten sam interfejs)
```

Domena zależy od interfejsu `DeviceGateway`, nie od symulatora. To jest odpowiedź na pytanie jury o rozwój i o "prawdziwy sprzęt".

Interfejs (minimum):
```ts
interface DeviceGateway {
  pushCode(deviceId, code: { hash, validFrom, validTo, kind }): Promise<void>
  revokeCode(deviceId, codeId): Promise<void>
  remoteUnlock(deviceId, reason, operatorId): Promise<void>
  setPassageMode(deviceId, on: boolean, until?): Promise<void>
  setLight(facilityId, on: boolean): Promise<void>
  getStatus(deviceId): Promise<{ online, batteryPct, passageMode, tampered }>
}
```

Symulator: endpointy dev/UI do "wpisz kod na klawiaturze", "ustaw baterię", "rozłącz zamek", "szarpnij kłódkę", "naciśnij domofon".

## Kody dostępu

| Rodzaj | Ważność | Użycie |
|--------|---------|--------|
| TIMED | okno rezerwacji (+ np. 10 min wcześniej, 10 min po) | S1 |
| ONE_TIME | jedno otwarcie w oknie | wejście jednorazowe basen |
| RECURRING | tylko w wystąpieniach serii (wt/czw 18:00–19:30) | S4 trener |
| SERVICE | krótko (np. 30 min), wydaje dyspozytor, zawsze audytowany | S7, plan B |

Zasady:
- Generuj `crypto.randomInt` (6–8 cyfr), **nigdy** `Math.random`. Unikalny w obrębie urządzenia i okna ważności.
- W bazie przechowuj **hash** (SHA-256 z solą/pepperem), plaintext pokazuj klientowi raz (bilet) — lub zaszyfrowany, jeśli musi być pokazywany ponownie.
- Kod przypisany do **ścieżki** (lista `accessPointIds`), np. Orlik: brama + sanitariaty; sala: wejście → szatnia → sala. Walidacja: urządzenie ∈ ścieżka ∧ now ∈ okno ∧ kod nieunieważniony ∧ rezerwacja w stanie CONFIRMED/CHECKED_IN.
- Kod powstaje dopiero po płatności (PAID). Przy EXPIRED/CANCELLED/NEEDS_RESCHEDULE → `revokeCode` na wszystkich urządzeniach ścieżki.
- Kody aktywne wypychane do zamków **z wyprzedzeniem** (zamek offline też je zna — tak działają kody czasowe TTLock). Odpowiedź na "zamek bez połączenia".

## Zdarzenia i alerty

Każda próba = `Event` (deviceId, codeId?, bookingId?, result, at). Log jest append-only i ma retencję (np. 90 dni — w README).

| Wyzwalacz | Reakcja |
|-----------|---------|
| 5 błędnych prób w oknie (np. 10 min) na urządzeniu | Alert `BRUTE_FORCE` dla dyspozytora, klawiatura zablokowana na N min (S6) |
| bateria < 20% | Alert `LOW_BATTERY` + zadanie serwisu z lokalizacją i "co zabrać" (S7) |
| naruszenie mechaniczne | Alert `TAMPER` krytyczny |
| brak heartbeatu > X min | Alert `OFFLINE` |
| wezwanie domofonu | Karta w panelu: obiekt + bieżąca rezerwacja + przycisk zdalnego otwarcia (S8) |

Alert ma stan: `OPEN → ACKNOWLEDGED → RESOLVED` i deduplikację (jeden otwarty alert baterii na urządzenie).

## Check-in (S5)

Pierwsze poprawne użycie kodu → rezerwacja `CHECKED_IN` → użytkownik dostaje formularz stanu obiektu ("OK" / "zgłaszam usterkę" + zdjęcie). Zgłoszenie `DAMAGE_REPORT` zapisuje: obiekt, datę, bieżącą rezerwację i **poprzednią rezerwację** (kto był przed nim) — to zdejmuje odpowiedzialność. Zdjęcia: lokalny storage, limit rozmiaru, walidacja typu MIME.

## Passage mode i światło

- Passage mode: zamek stale otwarty w oknie (lekcje WF, turniej). Ustawiany przez szkołę/dyspozytora, logowany, z automatycznym końcem.
- Światło: scheduler włącza na start rezerwacji, gasi `end + 5 min` (S8). Ten sam wstrzykiwalny zegar co w `mosir-scheduling`.

## Plan B (obszar 06)

- Bateria padła / brak prądu → dyspozytor wydaje SERVICE code albo zdalne otwarcie; procedura klucza awaryjnego (kto ma klucz, gdzie) jako checklist w panelu.
- Błąd systemu → kody już wypchnięte do zamków działają offline.

## Bezpieczeństwo transmisji (opisz w README)

PRD MOSiR: AES-128 + SHA-256. Na hackathonie wystarczy projekt: payload do zamka szyfrowany AES-128-GCM kluczem per-urządzenie, podpis/integralność, nonce + timestamp przeciw replay, klucze nie w repo (env). Możesz zaimplementować to w symulatorze (`node:crypto`) — mocny punkt "Bezpieczeństwo" (10 pkt).

## Panel dyspozytora (obszar 05)

Jeden ekran, 5 obiektów: status zamków (online, bateria z progiem 20%), otwarte alerty posortowane po krytyczności, bieżąca/następna rezerwacja per obiekt, światło on/off, zdalne otwarcie (z potwierdzeniem i powodem), kolejka domofonu. Aktualizacje live: SSE lub polling 2–5 s (prościej niż WebSocket).
