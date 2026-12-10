import { TZDate } from "@date-fns/tz";

import { TIME_ZONE, warsawParts } from "@/lib/format";
import type { KeypadResponse, SimDevice } from "@/src/contracts/api";

export const DEMO_TIMES = {
  entry: "2026-12-15T17:55:00.000Z",
  damage: "2026-12-15T19:00:00.000Z",
  afterWindow: "2026-12-15T19:10:00.000Z",
  beforeLightsOff: "2026-12-15T20:04:00.000Z",
  afterLightsOff: "2026-12-15T20:06:00.000Z",
} as const;

export function toWarsawInput(iso: string): string {
  const { year, month, day, hour, minute } = warsawParts(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}`;
}

/** A datetime-local field is Warsaw wall time, even on a phone in another zone. */
export function fromWarsawInput(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) throw new Error("Wpisz poprawną datę i godzinę.");
  const [, year, month, day, hour, minute] = match.map(Number);
  const time = new TZDate(year, month - 1, day, hour, minute, 0, TIME_ZONE).getTime();
  if (!Number.isFinite(time) || toWarsawInput(new Date(time).toISOString()) !== value) {
    throw new Error("Ta data lub godzina nie istnieje w strefie Europe/Warsaw.");
  }
  if ([-3_600_000, 3_600_000].some((delta) => toWarsawInput(new Date(time + delta).toISOString()) === value)) {
    throw new Error("Ta godzina występuje dwa razy przy zmianie czasu. Wybierz inną godzinę.");
  }
  return new Date(time).toISOString();
}

export function remainingSeconds(expiresAt: string, serverNow: string, receivedAt: number, wallNow: number): number {
  const elapsed = Math.max(0, wallNow - receivedAt);
  return Math.max(0, Math.ceil((Date.parse(expiresAt) - Date.parse(serverNow) - elapsed) / 1000));
}

export function keypadMessage(response: KeypadResponse, lockedUntil?: string): string {
  if (response.result === "opened") return "Otwarto zamek";
  switch (response.reason) {
    case "unknown_code": return "Nieznany kod";
    case "outside_window": return "Kod poza oknem ważności";
    case "keypad_locked": return lockedUntil
      ? `Klawiatura zablokowana do ${new Intl.DateTimeFormat("pl-PL", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(lockedUntil))}`
      : "Klawiatura zablokowana. Sprawdź czas blokady na karcie urządzenia.";
    default: return "Kod odrzucony";
  }
}

export function findGateLock(devices: SimDevice[]): SimDevice {
  const lock = devices.find((device) => device.kind === "lock" && /bram|gate/i.test(`${device.name} ${device.id}`));
  if (!lock) throw new Error("Nie znaleziono zamka bramy Orlika Kraśnicka.");
  return lock;
}

/** Return paths stay within this application, never javascript: or an external redirect. */
export function safeReturnPath(value: string, origin: string): string {
  const url = new URL(value, origin);
  if (url.origin !== origin || !["http:", "https:"].includes(url.protocol)) {
    throw new Error("Bramka zwróciła nieprawidłowy adres powrotu.");
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

export type TextPart = { text: string; href?: string };

/** Keep HTML as text. Only HTTP(S) URLs and local manage links become anchors. */
export function linkifyMessage(body: string): TextPart[] {
  const matches = body.matchAll(/https?:\/\/[^\s<>"']+|(?<![\w/])\/r\/[A-Za-z0-9_-]+/g);
  const parts: TextPart[] = [];
  let cursor = 0;
  for (const match of matches) {
    const start = match.index;
    if (start > cursor) parts.push({ text: body.slice(cursor, start) });
    const href = match[0].replace(/[.,;!?)\]}]+$/, "");
    parts.push({ text: href, href });
    cursor = start + href.length;
  }
  if (cursor < body.length) parts.push({ text: body.slice(cursor) });
  return parts;
}
