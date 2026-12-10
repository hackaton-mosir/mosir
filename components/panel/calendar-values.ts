import { warsawParts } from "@/lib/format";

export function localDate(iso: string): string {
  const { year, month, day } = warsawParts(iso);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Local date arithmetic at UTC noon; never use the browser's timezone. */
export function shiftDate(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function mondayOf(iso: string): string {
  const date = localDate(iso);
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return shiftDate(date, -(day === 0 ? 6 : day - 1));
}

export function onLocalDay(start: string, end: string, date: string): boolean {
  // Subtract 1 ms so a block ending at midnight does not spill into the next day.
  return (
    localDate(start) <= date &&
    localDate(new Date(Date.parse(end) - 1).toISOString()) >= date
  );
}

export const STATUS_LABELS: Record<string, string> = {
  held: "Oczekuje na płatność",
  confirmed: "Potwierdzona",
  active: "Aktywna",
  expired: "Wygasła",
  cancelled: "Anulowana",
  completed: "Zakończona",
  conflicted: "Kolizja ze szkołą",
  rebooked: "Przeniesiona",
  refunded: "Zwrócona",
  pending: "Płatność oczekuje",
  paid: "Opłacona",
  failed: "Płatność nieudana",
  partially_refunded: "Częściowy zwrot",
};

export function holdSeconds(
  expiresAt: string,
  serverNow: string,
  receivedAt: number,
  now: number,
): number {
  return Math.max(
    0,
    Math.ceil(
      (Date.parse(expiresAt) - Date.parse(serverNow) - (now - receivedAt)) /
        1000,
    ),
  );
}
