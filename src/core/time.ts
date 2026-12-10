import { TZDate } from "@date-fns/tz";

/**
 * Jedyne miejsce konwersji czasu lokalnego obiektu na chwile UTC.
 * Reguły planu (godziny operatora, warstwa szkoły, cennik) są w czasie lokalnym,
 * baza i API w UTC. Pętle po dniach idą po datach lokalnych, nigdy po +24 h.
 */

export type Instant = Date;
export type LocalDate = string; // '2026-12-15'
export type LocalTime = string; // '19:00'
export type IsoWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7; // poniedziałek = 1

export const DEFAULT_ZONE = "Europe/Warsaw";

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function parseDate(date: LocalDate): [number, number, number] {
  const m = DATE_RE.exec(date);
  if (!m) throw new Error(`Nieprawidłowa data lokalna: ${date}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

export function parseTime(time: LocalTime): [number, number] {
  const m = TIME_RE.exec(time);
  if (!m) throw new Error(`Nieprawidłowa godzina: ${time}`);
  return [Number(m[1]), Number(m[2])];
}

export function isLocalDate(value: string): boolean {
  return DATE_RE.test(value);
}

export function isLocalTime(value: string): boolean {
  return TIME_RE.test(value);
}

/** Minuty od północy dla 'HH:mm'. '24:00' dozwolone jako koniec dnia. */
export function timeToMinutes(time: LocalTime): number {
  if (time === "24:00") return 1440;
  const [h, m] = parseTime(time);
  return h * 60 + m;
}

export function minutesToTime(minutes: number): LocalTime {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function localToInstant(date: LocalDate, time: LocalTime, zone: string = DEFAULT_ZONE): Instant {
  const [y, mo, d] = parseDate(date);
  const minutes = timeToMinutes(time);
  const tz = new TZDate(y, mo - 1, d, Math.floor(minutes / 60), minutes % 60, 0, 0, zone);
  return new Date(tz.getTime());
}

export function instantToLocal(
  instant: Instant,
  zone: string = DEFAULT_ZONE,
): { date: LocalDate; time: LocalTime; weekday: IsoWeekday; minutes: number } {
  const tz = new TZDate(instant.getTime(), zone);
  const date = `${tz.getFullYear()}-${String(tz.getMonth() + 1).padStart(2, "0")}-${String(tz.getDate()).padStart(2, "0")}`;
  const minutes = tz.getHours() * 60 + tz.getMinutes();
  const day = tz.getDay();
  return { date, time: minutesToTime(minutes), weekday: (day === 0 ? 7 : day) as IsoWeekday, minutes };
}

/** Dzień tygodnia ISO dla daty lokalnej (niezależny od strefy procesu). */
export function weekdayOf(date: LocalDate): IsoWeekday {
  const [y, mo, d] = parseDate(date);
  const day = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
  return (day === 0 ? 7 : day) as IsoWeekday;
}

export function addLocalDays(date: LocalDate, n: number): LocalDate {
  const [y, mo, d] = parseDate(date);
  const u = new Date(Date.UTC(y, mo - 1, d + n));
  return `${u.getUTCFullYear()}-${String(u.getUTCMonth() + 1).padStart(2, "0")}-${String(u.getUTCDate()).padStart(2, "0")}`;
}

/** Każda data lokalna z [from, to] włącznie, dokładnie raz. */
export function eachLocalDay(from: LocalDate, to: LocalDate): LocalDate[] {
  const out: LocalDate[] = [];
  for (let day = from; day <= to; day = addLocalDays(day, 1)) out.push(day);
  return out;
}

export function addMinutes(instant: Instant, minutes: number): Instant {
  return new Date(instant.getTime() + minutes * 60_000);
}

/** Przedziały półotwarte [aStart, aEnd) i [bStart, bEnd). Styk nie koliduje. */
export function overlaps(aStart: Instant, aEnd: Instant, bStart: Instant, bEnd: Instant): boolean {
  return aStart.getTime() < bEnd.getTime() && bStart.getTime() < aEnd.getTime();
}

/** Okno zmiany czasu 02:00–03:00: godziny w planie z tego przedziału są niedozwolone. */
export function isInDstWindow(time: LocalTime): boolean {
  const m = timeToMinutes(time);
  return m > 120 && m < 180;
}
