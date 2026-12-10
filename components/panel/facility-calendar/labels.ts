import { weekday } from "./editor";

const MONTHS = ["styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec", "lipiec", "sierpień", "wrzesień", "październik", "listopad", "grudzień"];
const MONTHS_GEN = ["stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca", "sierpnia", "września", "października", "listopada", "grudnia"];
const WEEKDAYS = ["poniedziałek", "wtorek", "środa", "czwartek", "piątek", "sobota", "niedziela"];
export const WEEKDAYS_SHORT = ["Pn", "Wt", "Śr", "Cz", "Pt", "Sb", "Nd"];

export const monthLabel = (month: string) => `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
export const dayLabel = (date: string) => `${Number(date.slice(8))} ${MONTHS_GEN[Number(date.slice(5, 7)) - 1]}`;
export const dayLabelLong = (date: string) => `${WEEKDAYS[weekday(date) - 1]}, ${dayLabel(date)}`;
export const shortDate = (date: string) => `${date.slice(8)}.${date.slice(5, 7)}`;
export const rangeLabel = (from: string, to: string) => (from === to ? dayLabel(from) : `${dayLabel(from)} – ${dayLabel(to)}`);
export function plural(n: number, one: string, few: string, many: string) {
  if (n === 1) return one;
  return [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? few : many;
}
