---
name: mosir-payments-mock
description: Mock PayU / Przelewy24 payment flow for facility bookings - pricing per facility/time/customer type, checkout redirect, signed idempotent webhooks, payment statuses (pending, paid, expired, refunded) tied to the 15-minute hold. Use when implementing area 02 "Zarezerwuj i zapłać", pricing, refunds or scenarios S1/S2.
---

# Płatności (mock PayU / Przelewy24)

Prawdziwych płatności nie ma, ale przepływ ma wyglądać jak produkcyjny — jury ocenia "Bezpieczeństwo: płatności".

## Przepływ

```
POST /bookings            -> Booking PENDING_PAYMENT + Payment PENDING (expiresAt = hold)
POST /payments/:id/checkout -> { redirectUrl: /mock-gateway/:sessionId }
/mock-gateway/:sessionId  -> strona "bramki" z przyciskami: Zapłać (BLIK) | Odrzuć | Porzuć
mock gateway              -> POST /webhooks/payments  (podpisany HMAC)
webhook PAID              -> Booking CONFIRMED -> generuj kody (mosir-devices-simulator)
```

Mock-bramka to osobny moduł z tym samym kontraktem co prawdziwy dostawca (`PaymentProvider` interfejs: `createSession`, `verifyWebhook`, `refund`). Podmiana na sandbox PayU/P24 = nowa implementacja, nie zmiana domeny.

## Reguły

- **Kwota liczona na serwerze** z cennika; klient nigdy nie wysyła ceny. Kwoty w groszach (`int`), nie float.
- **Webhook idempotentny:** klucz `providerTransactionId`; powtórzony webhook nie generuje drugiego kodu.
- **Weryfikacja podpisu** (HMAC-SHA256, sekret z env) i statusu — nie ufaj redirectowi przeglądarki ("success URL" ≠ zapłacone).
- Webhook PAID po wygaśnięciu holdu: jeśli slot wolny — można potwierdzić; jeśli zajęty — `REFUNDED` + komunikat. Opisz wybór w README.
- Statusy: `PENDING → PAID | EXPIRED | FAILED`, `PAID → REFUNDED`. Przejścia tylko do przodu.
- Zero danych kart w systemie (RODO / PCI) — obsługuje operator płatności.

## Cennik (przykład seed)

| Obiekt | Mieszkaniec | Klub / grupa zorg. | Firma | Uwagi |
|--------|------------|--------------------|-------|-------|
| Orlik /h | 60 zł | 50 zł | 120 zł | +20 zł z oświetleniem po zmroku |
| Sala /h | 90 zł | 70 zł | 150 zł | |
| Basen wejście | 18 zł | — | — | tor dla klubu 80 zł/h |

Cena widoczna przed płatnością (wymóg briefu). Klub na semestr: faktura (mock PDF lub widok) zamiast płatności per trening — opcjonalnie.

## Testy

- Kwota z cennika, manipulacja ceną w żądaniu ignorowana.
- Zły podpis webhooka → 401, brak zmian.
- Podwójny webhook → jeden kod.
- Brak płatności 15 min → Payment EXPIRED, Booking EXPIRED (S2).
