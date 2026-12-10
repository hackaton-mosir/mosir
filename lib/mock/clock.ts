/** Stały „teraz” silnika makiety: wtorek 15 grudnia 2026, 17:40 czasu Warszawy. */
export const MOCK_NOW = "2026-12-15T17:40:00+01:00";

/** Godzina w strefie Europe/Warsaw (grudzień–styczeń: UTC+1) jako ISO. */
export function warsaw(date: string, time: string): string {
  return new Date(`${date}T${time}:00+01:00`).toISOString();
}

export function addMinutes(iso: string, minutes: number): string {
  return new Date(new Date(iso).getTime() + minutes * 60_000).toISOString();
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
