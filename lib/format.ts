/**
 * Formatowanie dat i cen dla makiet — zawsze pl-PL i strefa Europe/Warsaw,
 * niezależnie od strefy przeglądarki czy serwera.
 */

export const TIME_ZONE = "Europe/Warsaw";

const WEEKDAYS_SHORT = ["nd", "pn", "wt", "śr", "czw", "pt", "sb"] as const;
const WEEKDAYS_LONG = [
  "niedziela",
  "poniedziałek",
  "wtorek",
  "środa",
  "czwartek",
  "piątek",
  "sobota",
] as const;
const MONTHS_SHORT = [
  "sty", "lut", "mar", "kwi", "maj", "cze",
  "lip", "sie", "wrz", "paź", "lis", "gru",
] as const;

const partsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  weekday: "short",
  hourCycle: "h23",
});

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
};

export interface WarsawParts {
  readonly year: number;
  readonly month: number; // 1–12
  readonly day: number;
  readonly weekday: number; // 0 = niedziela
  readonly hour: number;
  readonly minute: number;
}

export function warsawParts(iso: string): WarsawParts {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Nieprawidłowa data: ${iso}`);
  }
  const map = Object.fromEntries(
    partsFormatter.formatToParts(date).map((p) => [p.type, p.value]),
  );
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    weekday: WEEKDAY_INDEX[map.weekday] ?? 0,
    hour: Number(map.hour),
    minute: Number(map.minute),
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** „19:00” */
export function formatTime(iso: string): string {
  const p = warsawParts(iso);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

/** „wt 15 gru” */
export function formatDay(iso: string): string {
  const p = warsawParts(iso);
  return `${WEEKDAYS_SHORT[p.weekday]} ${p.day} ${MONTHS_SHORT[p.month - 1]}`;
}

/** „wtorek” */
export function formatWeekdayLong(iso: string): string {
  return WEEKDAYS_LONG[warsawParts(iso).weekday];
}

/** Skrót dnia tygodnia: „wt” */
export function formatWeekdayShort(iso: string): string {
  return WEEKDAYS_SHORT[warsawParts(iso).weekday];
}

/** „wt 15 gru, 19:00–20:00” (ten sam dzień) lub z datą końca, gdy różne dni */
export function formatDateRange(startIso: string, endIso: string): string {
  const sameDay = formatDay(startIso) === formatDay(endIso);
  const end = sameDay ? formatTime(endIso) : `${formatDay(endIso)}, ${formatTime(endIso)}`;
  return `${formatDay(startIso)}, ${formatTime(startIso)}–${end}`;
}

/** „19:00–20:00” */
export function formatTimeRange(startIso: string, endIso: string): string {
  return `${formatTime(startIso)}–${formatTime(endIso)}`;
}

const priceFormatter = new Intl.NumberFormat("pl-PL", {
  style: "currency",
  currency: "PLN",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/** „120 zł” — z groszami, gdy zwrot nie jest pełną kwotą */
export function formatPrice(amountPln: number): string {
  if (!Number.isFinite(amountPln)) {
    throw new Error(`Nieprawidłowa kwota: ${amountPln}`);
  }
  return priceFormatter.format(amountPln);
}

const fractionalAmountFormatter = new Intl.NumberFormat("pl-PL", {
  style: "currency",
  currency: "PLN",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Kwota API w groszach: „120 zł” lub „120,50 zł”. */
export function formatAmount(grosze: number): string {
  if (!Number.isSafeInteger(grosze)) {
    throw new Error(`Nieprawidłowa kwota w groszach: ${grosze}`);
  }
  return grosze % 100 === 0
    ? formatPrice(grosze / 100)
    : fractionalAmountFormatter.format(grosze / 100);
}

/** „1,2 km” albo „450 m” */
export function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toLocaleString("pl-PL", { maximumFractionDigits: 1 })} km`;
}

/** „12:04” z liczby sekund */
export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  return `${pad(Math.floor(safe / 60))}:${pad(safe % 60)}`;
}
