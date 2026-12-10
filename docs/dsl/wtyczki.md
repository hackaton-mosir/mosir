# Wtyczki

Plan mówi `driver: ttlock` albo `payment: przelewy24`. Za tymi nazwami stoją wtyczki: moduły TypeScript, które implementują stały interfejs. DSL się nie zmienia, gdy dochodzi nowy sterownik czy nowa płatność. Dochodzi tylko nowa nazwa do wyboru.

## 1. Zasady

- **Wtyczki pisze zespół wdrożeniowy, nie dyrektor.** To kod w repozytorium, przechodzi przegląd i testy. Dyrektor wybiera tylko nazwę w planie i wypełnia konfigurację w CMS-ie.
- **Jeden interfejs na rodzaj.** Każdy `type` urządzenia ma stały zestaw metod i zdarzeń (tabela w [jezyk.md](jezyk.md), sekcja 3). Sterownik deklaruje, które rodzaje obsługuje, i implementuje ich metody.
- **Konfiguracja jako schemat.** Wtyczka opisuje swoje ustawienia schematem `zod`. CMS buduje z niego formularz dla każdego urządzenia albo obiektu. Pola oznaczone `secret()` są szyfrowane i nigdy niewidoczne w planie ani w logach.
- **Wtyczka nie dotyka bazy.** Dostaje `ctx` z `http` (fetch z limitem czasu), `log`, `now` i `signal` (przerwanie). Stan biznesowy (granty, płatności, rezerwacje) trzyma silnik.
- **Idempotencja.** Każde wywołanie dostaje `idempotencyKey`. Wtyczka przekazuje go dalej (np. jako `Idempotency-Key`) albo sama pilnuje, żeby powtórka nic nie zepsuła.
- **Błędy mają typ.** `DeviceOfflineError`, `DeviceRejectedError`, `PaymentDeclinedError`, `TemporaryError`. Silnik wie, które ponawiać, a które od razu zgłaszać.

## 2. Struktura

```
plugins/
  ttlock/
    index.ts          # defineDriver(...)
    ttlock.test.ts    # testy zgodności + własne
  przelewy24/
    index.ts          # definePayment(...)
  index.ts            # lista zainstalowanych wtyczek
```

```ts
// plugins/index.ts
import ttlock from "./ttlock";
import przelewy24 from "./przelewy24";
export const plugins = [ttlock, przelewy24];
```

Przy starcie aplikacji rejestr ładuje listę (tak jak dziś `registerModule`). Walidator planu sprawdza nazwy z planu w tym rejestrze, a edytor podpowiada dostępne nazwy.

## 3. Sterownik urządzenia

```ts
import { defineDriver, secret, DeviceOfflineError } from "@/src/plugins";
import { z } from "zod";

export default defineDriver({
  name: "ttlock",
  label: "TTLock (Wi-Fi gateway)",
  kinds: ["lock"],

  // Formularz w CMS-ie dla każdego urządzenia z `driver: ttlock`
  config: z.object({
    lockId: z.string().describe("ID zamka z aplikacji TTLock"),
    clientId: z.string(),
    clientSecret: secret(),
  }),

  // Co urządzenie potrafi poza metodami rodzaju
  capabilities: { pin: { maxCodes: 150, timed: true }, qr: false },

  // Metody rodzaju `lock`: open, lock, hold_open
  methods: {
    async open(device, ctx) {
      const res = await ctx.http.post(`https://api.ttlock.com/v3/lock/unlock`, {
        form: { lockId: device.config.lockId, clientId: device.config.clientId },
        auth: device.config.clientSecret,
        idempotencyKey: ctx.idempotencyKey,
      });
      if (res.status === 503) throw new DeviceOfflineError();
    },
    async lock(device, ctx) { /* … */ },
    async hold_open(device, ctx) { /* … */ },
  },

  // Wymagane, bo capabilities.pin: wgrywanie kodów z biletów (`accepts: pin`)
  codes: {
    async install(device, code, ctx) { /* code.pin, code.from, code.to */ return { ref: "…" }; },
    async remove(device, ref, ctx) { /* … */ },
  },

  // Skąd sterownik wie o zdarzeniach (`furtka.opened`, `furtka.failed`)
  events: {
    // urządzenie samo dzwoni: POST /plugins/ttlock/events
    async webhook(req, ctx) {
      const body = await req.json();
      return [{ deviceRef: String(body.lockId), event: "opened", by: body.method === 2 ? "pin" : "app" }];
    },
    // albo odpytywanie: async poll(device, ctx) { … }, every: "1m"
  },

  async health(device, ctx) { return "online"; },
});
```

**Jak silnik tego używa.**
- `- furtka.open` w regule, w linku albo w przycisku → zadanie `device.method`, potem `ttlock.methods.open(device, ctx)`, potem zdarzenie `furtka.opened` (albo `furtka.failed` po ponowieniach).
- `accepts: pin` → istniejący mechanizm grantów woła `codes.install` i `codes.remove` (dziś robi to `reconcileDevice` dla sterownika `sim`).
- Walidator odrzuca `accepts: pin` dla sterownika bez `codes`, a `type: light` dla sterownika z `kinds: ["lock"]`.

**Sterownik symulatora.** Obecny `sim` staje się zwykłą wtyczką obsługującą wszystkie rodzaje. W dev (`DEV_MODULES=1`) można włączyć „wszystko na symulatorze”: każdy sterownik zostaje podmieniony na `sim`, więc plan z `driver: ttlock` da się przeklikać bez sprzętu.

## 4. Dostawca płatności

```ts
import { definePayment, secret } from "@/src/plugins";
import { z } from "zod";

export default definePayment({
  name: "przelewy24",
  label: "Przelewy24",
  config: z.object({ merchantId: z.string(), crc: secret(), apiKey: secret() }),
  supports: { refunds: true, partialRefunds: true, currencies: ["PLN"] },

  async createSession(input, ctx) {
    // input: paymentId, amount, currency, expiresAt, returnUrl, webhookUrl, description
    return { externalId: "…", redirectUrl: "https://secure.przelewy24.pl/trnRequest/…" };
  },
  verifyWebhook(req, ctx) {
    // sprawdź podpis z config.crc; zwróć znormalizowany wynik
    return { externalId: "…", eventId: "…", status: "paid", amount: 4000 };
  },
  async cancelSession(externalId, ctx) { /* … */ },
  async refund(externalId, amount, reason, ctx) { return { refundExternalId: "…" }; },
});
```

To jest dokładnie obecny interfejs `PaymentProvider` (`src/modules/payments/provider.ts`), tylko z nazwą zamiast stałej listy `"mock" | "payu" | "p24"` oraz z `config`. Hold 15 minut, idempotencja webhooków, zwroty według polityki i księgowanie zostają w silniku płatności. Wtyczka tylko rozmawia z bramką.

**Płatności bez bramki** (`free`, `on_site`, `invoice`) to też wtyczki, tylko bez `createSession`: rezerwacja potwierdza się od razu, a `invoice` dodatkowo tworzy pozycję do rozliczenia w raporcie.

## 5. Inne rodzaje wtyczek

| Rodzaj | Do czego | Co implementuje |
| --- | --- | --- |
| `defineChannel` | kanał wiadomości (SMS, push) | `send(to, rendered)`; deklaruje, które wstawki obsługuje (reszta zamienia się na linki) |
| `defineIntegration` | gotowe połączenie z popularnym systemem, żeby nie pisać webhooka od zera | gotowe definicje webhooków: plan pisze `pogoda: { use: imgw.ostrzezenia }`, a pola `receive` przychodzą z wtyczki |
| `defineTicketIssuer` | zewnętrzny wystawca biletów jako stała część obiektu | `issue(booking)`, `revoke(ticket)`; plan: `tickets: { issuer: karta_miejska }` zamiast reguły z `send` + `set` |

Zasada wyboru: **webhook w planie** dla jednorazowej integracji jednego obiektu, **wtyczka** dla czegoś, czego będzie używać wiele obiektów albo co wymaga logiki (podpisy, odpytywanie, stan).

## 6. Testy wtyczek

Każdy rodzaj ma zestaw testów zgodności:

```ts
import { runDriverConformance } from "@/src/plugins/testing";
import ttlock from ".";

runDriverConformance(ttlock, {
  fakeHttp: recorded("./fixtures"),   // nagrane odpowiedzi API
  device: { lockId: "123", clientId: "x", clientSecret: "y" },
});
```

Sprawdza między innymi:
- każda metoda zadeklarowanych rodzajów istnieje;
- powtórzone wywołanie z tym samym `idempotencyKey` nie robi drugiej operacji;
- limit czasu (`signal`) przerywa wywołanie;
- błąd sieci daje `TemporaryError` albo `DeviceOfflineError`, a nie zwykły `Error`;
- kody: `install` i potem `remove` zostawia urządzenie czyste.

Dla płatności: `createSession` → `verifyWebhook` (poprawny i sfałszowany podpis) → `refund` (pełny i częściowy).

## 7. Bezpieczeństwo

- Wtyczki działają w procesie serwera, więc trafiają do repozytorium tylko po przeglądzie (jak każdy inny kod).
- `secret()` szyfrowane w bazie, odszyfrowywane tylko na czas wywołania, maskowane w logach.
- `ctx.http` wymusza limit czasu i blokuje adresy wewnętrzne (localhost, sieci prywatne), żeby błędna konfiguracja nie odpytywała infrastruktury.
- Zdarzenia z `events.webhook` muszą wskazać urządzenie, które istnieje i należy do sterownika. Obce urządzenia są ignorowane.
