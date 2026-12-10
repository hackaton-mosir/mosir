# Fundament portalu Ride

Interfejs dla agentów ekranowych. Ekrany importują dane z `@/lib/portal`, typy z
`@/lib/portal/types`, mutacje klienta z `@/lib/portal/actions` i pomocniczą logikę
wyboru z `@/lib/portal/selection`. Nie importują bezpośrednio `lib/mock`.

## Dane

Wszystkie funkcje eksportowane z `lib/portal/index.ts` są asynchroniczne i tylko
serwerowe. Odczyty wykonują `connection()`, więc wymagają granicy `Suspense`
(każdy szkielet strony zapewnia lokalną granicę `Suspense`; granica wyłącznie
w layoucie nie spełnia walidacji nawigacji między ekranami w Next.js 16.5). Nie otaczaj dostępności ani rezerwacji
dyrektywą `use cache`.

```ts
searchListings(filters?: SearchFilters): Promise<SearchResult>
getListing(slug: string): Promise<Listing | null>
getAvailability(slug: string): Promise<readonly DayAvailability[] | null>
quote(slug: string, start: string, slots: number): Promise<Result<Quote>>
createReservation(input: CreateReservationInput): Promise<Result<{ token: string }>>
getReservation(token: string): Promise<Reservation | null>
payReservation(token: string): Promise<Result<Reservation>>
rejectPayment(token: string): Promise<Result<Reservation>>

const DEMO_WEEK_START = "2026-12-15"
const PAYMENT_HOLD_MINUTES = 15
const LEAD_MINUTES = 30            // później sloty mają stan too_soon
```

Publiczne typy są zdefiniowane w [lib/portal/types.ts](../lib/portal/types.ts):

```ts
interface SearchFilters {
  query?: string; dateFrom?: string; timeFrom?: string;
  priceMax?: number; distanceKm?: number; type?: string;
  discipline?: string; amenities?: readonly string[];
  sort?: "nearest_free" | "cheapest" | "earliest"; page?: number;
}
interface SearchResult { listings: readonly Listing[]; total: number }
interface Listing {
  slug: string; facilityId: string; title: string;
  facility: Facility; school: School; typeLabel: string;
  priceFromGrosze: number; nextFree: readonly Slot[];
}
interface DayAvailability { date: string; slots: readonly Slot[] }
interface Slot {
  id: string; start: string; end: string;
  state: "free" | "taken" | "school" | "maintenance" | "closed" | "too_soon";
  note?: string; // opis blokady: „wymiana siatek”, „jasełka”
  priceGrosze: number; price: number;
}
interface Quote {
  slug: string; start: string; end: string; slots: number; priceGrosze: number;
}
interface CreateReservationInput {
  slug: string; start: string; slots: number; email: string; consent: boolean;
}
type ReservationStatus = "held" | "confirmed" | "expired" | "conflicted" | "cancelled";
interface Reservation extends Quote {
  id: string; token: string; facilityId: string; status: ReservationStatus;
  email: string; holdExpiresAt: string;
  pin: string; validFrom: string; validTo: string; entryPath: readonly string[];
  paymentStatus: "pending" | "paid" | "failed" | "expired" | "refunded";
}
type Result<T> = T | PortalError;
interface PortalError {
  error: PortalErrorCode; message: string; details: Readonly<Record<string, string>>;
}
type PortalErrorCode =
  | "not_found" | "slot_taken" | "invalid_email" | "consent_required"
  | "too_many_slots" | "not_aligned" | "school_time" | "outside_operator_hours"
  | "too_soon" | "hold_expired" | "wrong_status";
```

Pola kontraktów są `readonly`. Daty są zapisane jako ISO UTC. `date` ma format
`YYYY-MM-DD` w Warszawie, a `timeFrom` to `HH:mm`. `dateFrom` ogranicza wyniki
do tej daty i późniejszych dni tygodnia demonstracyjnego; obsługuje również
`weekend`, jak istniejąca wyszukiwarka makiet. `type` przyjmuje `orlik`, `sala`,
`basen` lub etykietę `Orlik`, `Sala`, `Basen`. Strona ma 20 wyników.

`priceMax` jest filtrem ceny w zł/h zgodnie z kontraktem wyszukiwarki. Pola
`priceGrosze` i `priceFromGrosze` to kwoty całkowite. Dla wspólnych komponentów
z makietami zachowano projekcję `Slot.price` w zł oraz `Facility.priceFrom` w zł
za slot. Formatowanie: `formatPrice(priceGrosze / 100)`; `SlotGrid` wykonuje to
na projekcji automatycznie. Pełne współdzielone typy `Facility`, `School`,
`Discipline`, `FacilityType`, `SlotState` są re-eksportowane przez portal.

Nieznany slug/token w odczycie zwraca `null`: strona wywołuje `notFound()`.
Błąd mutacji/wyceny rozpoznaje się przez `"error" in result`. `details` wiąże
komunikat z polem (`email`, `consent`, `slots`, `start`). Złe lub niedostępne
sloty nie mają ścieżki obejścia przez bezpośrednie wywołanie mutacji.

## Akcje i wybór slotów

```ts
// "use server": import do komponentów klienta albo serwera
createReservationAction(input: CreateReservationInput): Promise<Result<{ token: string }>>
payReservationAction(token: string): Promise<Result<Reservation>>
rejectPaymentAction(token: string): Promise<Result<Reservation>>
payAndReturnAction(token: string): Promise<never>
rejectAndReturnAction(token: string): Promise<never>

// Browser-safe, lib/portal/selection.ts
toggleSlot(selected: readonly string[], slotId: string,
           slots: readonly Slot[], maxSlots: number): readonly string[]
selectionTotal(selected: readonly string[], slots: readonly Slot[]): number // zł
```

Po sukcesie `createReservationAction` ekran przekierowuje na
`/bramka/${result.token}`. Akcje z końcówką `AndReturnAction` służą natywnym
formularzom bramki (`action={payAndReturnAction.bind(null, token)}`) i wracają
na `/r/:token`. Pozostałe zwracają wynik do wyświetlenia błędów przy polach.

## Komponenty

Importuj komponent po ścieżce `@/components/portal/<folder>/<Component>`.
Wszystkie wartości `children`, `header`, `footer`, `action`, `hint` mają typ
`ReactNode`; opcjonalne `className` mają typ `string`. Żaden komponent portalu
nie przyjmuje wariantu makiety.

| Folder / eksport | Props |
| --- | --- |
| `app-bar/AppBar` | `title?: string`, `backHref?: string`, `action?: ReactNode` |
| `bottom-nav/BottomNav` | brak; aktywność wynika z `usePathname()` |
| `sticky-cta/StickyCta` | `children: ReactNode`, `hint?: ReactNode`, `className?: string` |
| `portal-shell/PortalShell` | `children: ReactNode`, `header?: ReactNode`, `footer?: ReactNode`, `className?: string` (na `main`) |
| `listing-card/ListingCard` | `listing: Listing`, `href?: string` (domyślnie `/o/${slug}`), `className?: string`; godziny prowadzą na `/o/${slug}/rezerwuj?start=...` |
| `slot-grid/SlotGrid` | `slots: readonly Pick<Slot, "id" \| "start" \| "end" \| "state" \| "price">[]`, `selected: readonly string[]`, `onToggle: (slotId: string) => void` |
| `day-strip/DayStrip` | `dates: readonly string[]` (`YYYY-MM-DD`), `value: string`, `onChange: (date: string) => void` |
| `pin-display/PinDisplay` | `pin: string`, `validity: string` |
| `hold-countdown/HoldCountdown` | `secondsLeft: number`, `totalSeconds: number`, `deadline?: number` (Unix ms), `onExpire: () => void` |
| `facility-photo/FacilityPhoto` | `facility: Facility`, `width: number`, `height: number`, `className?: string`, `index?: number` |
| `icons/DisciplineIcon` | `discipline: Discipline`, `className?: string` |
| `icons/FacilityTypeIcon` (ten sam plik) | `type: FacilityType`, `className?: string` |

`ui.ts` eksportuje stałe tekstowe `CTA_CLASS` (56 px), `CTA_SECONDARY_CLASS`
(48 px), `TOUCH_CLASS`, `CHIP_CLASS` (44 px), `SECTION_TITLE_CLASS`.

`PortalShell` daje jedną kolumnę do 768 px i boczne marginesy 16 px. Pasek CTA
lub `BottomNav` przekazuje się w `footer`, `AppBar` w `header`. Dolny pasek
pozostaje w przepływie dokumentu, uwzględnia safe area i nie zakrywa ostatniego
wiersza. Na stronie wybierania/kupowania terminu używaj CTA zamiast nawigacji.

Komponenty bez zależności od wariantów przeniesiono, a stare ścieżki makiet
zachowano jako re-eksporty. `Drawer`/`Sheet` domyślnie portalują do `body`, które
dziedziczy Ride z `:root`; makiety nadal podają własny kontener pod wariantem.
Nie trzeba osobnego providera motywu ani kontenera dla portalu produkcyjnego.

## Stany demonstracyjne i ograniczenia adaptera

| URL | Stan |
| --- | --- |
| `/r/k7Q2-4821` | confirmed (S1), PIN 4821 |
| `/r/h8L4-1200` | held, 15 min od inicjalizacji procesu |
| `/r/e2X6-0000` | expired |
| `/r/m3P9-1177` | conflicted (S3) |
| `/r/c5N1-0000` | cancelled |

Tydzień dostępności pozostaje 15–21 grudnia 2026 zgodnie z makietą. Zegar jest
rzeczywisty, więc licznik działa i przeszłe terminy stają się niedostępne.
Po tym tygodniu dane demonstracyjne należy zaktualizować. Daty świadomie nie
przesuwają się automatycznie: blokady i scenariusze jury muszą wskazywać
te same konkretne dni.

Serwer trzyma `Map` rezerwacji na `globalThis.__mosirPortalV1`; przetrwa HMR,
ale nie restart procesu. Sprawdzenie kolizji i zapis są synchroniczne, bez
`await`, więc dwa wywołania w jednym procesie nie mogą kupić tego samego slotu.
Wieloprocesowe wdrożenie wymaga bazy z transakcją/ograniczeniem wykluczającym.
Wygaśnięcie jest leniwe przy każdym odczycie dostępności/rezerwacji oraz przed
mutacją. Nie ma osobnego timera ani sweepera.

Płatności są symulatorem serwerowym, bez prawdziwej bramki i webhooka HTTP.
Powtórne potwierdzenie zachowuje ten sam PIN. Odrzucenie zostawia hold do
pierwotnego terminu. Płatność po terminie jest odrzucana (`hold_expired`),
zgodnie z F3 specyfikacji, i nigdy nie odtwarza wygasłej rezerwacji. PIN oraz
okno start−10 min / koniec+5 min powstają wyłącznie po potwierdzeniu.

`core.ts` jest synchroniczny i testowalny bez Next.js:

```ts
type Clock = () => number;
type PortalStore = Map<string, Reservation>;
createPortal(options?: { now?: Clock; store?: PortalStore }): Portal;
createPortalStore(now: number): PortalStore;
overlaps(a: Pick<Slot, "start" | "end">, b: Pick<Slot, "start" | "end">): boolean;
```

Do izolowanych testów użyj `store: new Map()` oraz własnego zegara. Domyślna
fabryka inicjuje pięć stanów demo. Zwrócone rezerwacje są kopiami danych.

Szkielet `/moje-rezerwacje` nie wylicza rezerwacji na podstawie e-maila ani nie
udaje wysłania wiadomości. Właściwa implementacja wymaga nieujawniającej
istnienia adresu akcji odzyskania oraz adaptera powiadomień; pozostawiono TODO.

## Trasy do zastąpienia ekranami

`/`, `/szukaj`, `/o/[slug]`, `/o/[slug]/rezerwuj`, `/bramka/[token]`,
`/r/[token]`, `/moje-rezerwacje`. Wszystkie są w `app/(portal)`; widoki makiet
pozostają pod `app/makiety`. Każdy szkielet ma `TODO(screen-agent)`.

## Pliki zmienione w fazie 1

- [app/(portal)/_loading.tsx](../app/(portal)/_loading.tsx)
- [app/(portal)/bramka/[token]/page.tsx](../app/(portal)/bramka/[token]/page.tsx)
- [app/(portal)/layout.tsx](../app/(portal)/layout.tsx)
- [app/(portal)/moje-rezerwacje/page.tsx](../app/(portal)/moje-rezerwacje/page.tsx)
- [app/(portal)/not-found.tsx](../app/(portal)/not-found.tsx)
- [app/(portal)/o/[slug]/page.tsx](../app/(portal)/o/[slug]/page.tsx)
- [app/(portal)/o/[slug]/rezerwuj/page.tsx](../app/(portal)/o/[slug]/rezerwuj/page.tsx)
- [app/(portal)/page.tsx](../app/(portal)/page.tsx)
- [app/(portal)/r/[token]/page.tsx](../app/(portal)/r/[token]/page.tsx)
- [app/(portal)/szukaj/page.tsx](../app/(portal)/szukaj/page.tsx)
- [app/globals.css](../app/globals.css)
- [app/makiety/variants.css](../app/makiety/variants.css)
- `app/page.tsx` — usunięty placeholder, zastąpiony przez `app/(portal)/page.tsx`.
- [components/mockups/app-bar/AppBar.tsx](../components/mockups/app-bar/AppBar.tsx)
- [components/mockups/day-strip/DayStrip.tsx](../components/mockups/day-strip/DayStrip.tsx)
- [components/mockups/hold-countdown/HoldCountdown.tsx](../components/mockups/hold-countdown/HoldCountdown.tsx)
- [components/mockups/icons/DisciplineIcon.tsx](../components/mockups/icons/DisciplineIcon.tsx)
- [components/mockups/photo/FacilityPhoto.tsx](../components/mockups/photo/FacilityPhoto.tsx)
- [components/mockups/slot-grid/SlotGrid.tsx](../components/mockups/slot-grid/SlotGrid.tsx)
- [components/mockups/ticket/PinDisplay.tsx](../components/mockups/ticket/PinDisplay.tsx)
- [components/mockups/ui.ts](../components/mockups/ui.ts)
- [components/portal/app-bar/AppBar.tsx](../components/portal/app-bar/AppBar.tsx)
- [components/portal/bottom-nav/BottomNav.tsx](../components/portal/bottom-nav/BottomNav.tsx)
- [components/portal/day-strip/DayStrip.tsx](../components/portal/day-strip/DayStrip.tsx)
- [components/portal/facility-photo/FacilityPhoto.tsx](../components/portal/facility-photo/FacilityPhoto.tsx)
- [components/portal/hold-countdown/HoldCountdown.tsx](../components/portal/hold-countdown/HoldCountdown.tsx)
- [components/portal/icons/DisciplineIcon.tsx](../components/portal/icons/DisciplineIcon.tsx)
- [components/portal/listing-card/ListingCard.tsx](../components/portal/listing-card/ListingCard.tsx)
- [components/portal/pin-display/PinDisplay.tsx](../components/portal/pin-display/PinDisplay.tsx)
- [components/portal/portal-shell/PortalShell.tsx](../components/portal/portal-shell/PortalShell.tsx)
- [components/portal/slot-grid/SlotGrid.tsx](../components/portal/slot-grid/SlotGrid.tsx)
- [components/portal/sticky-cta/StickyCta.tsx](../components/portal/sticky-cta/StickyCta.tsx)
- [components/portal/ui.ts](../components/portal/ui.ts)
- [docs/portal-foundation.md](../docs/portal-foundation.md)
- [lib/mock/search.ts](../lib/mock/search.ts)
- [lib/portal/actions.ts](../lib/portal/actions.ts)
- [lib/portal/core.test.ts](../lib/portal/core.test.ts)
- [lib/portal/core.ts](../lib/portal/core.ts)
- [lib/portal/index.ts](../lib/portal/index.ts)
- [lib/portal/selection.ts](../lib/portal/selection.ts)
- [lib/portal/types.ts](../lib/portal/types.ts)
- [package.json](../package.json)
