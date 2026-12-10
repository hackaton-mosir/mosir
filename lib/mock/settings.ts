/** Walidacja formularzy ustawień — czyste funkcje, testowane. */
import { PIN_LENGTH } from "@/src/contracts/access";

export interface TimeRangeInput {
  readonly from: string; // "HH:MM"
  readonly to: string;
}

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function toMinutes(time: string): number {
  const match = TIME_RE.exec(time);
  if (!match) throw new Error(`Nieprawidłowa godzina: ${time}`);
  return Number(match[1]) * 60 + Number(match[2]);
}

/** Zwraca komunikat błędu albo null. Przedział [from, to). */
export function validateTimeRange({ from, to }: TimeRangeInput): string | null {
  if (!TIME_RE.test(from) || !TIME_RE.test(to)) return "Wpisz godzinę w formacie GG:MM";
  if (toMinutes(to) <= toMinutes(from)) return "Koniec musi być po początku";
  return null;
}

export const SCHOOL_DAY_END = "15:00";

/** Godziny operatora nie mogą zaczynać się przed końcem lekcji (pn–pt). */
export function validateOperatorHours(range: TimeRangeInput, isWeekday: boolean): string | null {
  const base = validateTimeRange(range);
  if (base) return base;
  if (isWeekday && toMinutes(range.from) < toMinutes(SCHOOL_DAY_END)) {
    return `W dni szkolne start najwcześniej o ${SCHOOL_DAY_END} — wcześniej trwają lekcje`;
  }
  return null;
}

export function validatePrice(value: string): string | null {
  const amount = Number(value.replace(",", "."));
  if (value.trim() === "" || Number.isNaN(amount)) return "Podaj cenę w złotych";
  if (amount <= 0) return "Cena musi być większa od 0";
  if (!Number.isInteger(amount)) return "Cena w pełnych złotych";
  return null;
}

export function validateHoldMinutes(value: number): string | null {
  if (!Number.isInteger(value) || value < 5 || value > 30) return "Od 5 do 30 minut";
  return null;
}

/** Długość PIN-u wybiera operator obiektu: od 4 do 8 cyfr. */
export function validatePinLength(value: number): string | null {
  if (!Number.isInteger(value) || value < PIN_LENGTH.min || value > PIN_LENGTH.max) {
    return `Od ${PIN_LENGTH.min} do ${PIN_LENGTH.max} cyfr`;
  }
  return null;
}
