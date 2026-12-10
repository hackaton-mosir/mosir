// Kody dostępu do zamków. Długość PIN-u wybiera operator obiektu
// (ustawienie `dlugosc_pinu`, właściciel: operator). Zmiana dotyczy nowych
// rezerwacji; kody już wgrane na zamki zostają, jakie były.

export const PIN_LENGTH = { min: 4, max: 8, default: 6 } as const;

/** Każdy dozwolony PIN: od 4 do 8 cyfr. */
export const PIN_PATTERN = /^\d{4,8}$/;

/** Klucz ustawienia w planie obiektu. */
export const PIN_LENGTH_SETTING = "dlugosc_pinu";

/** Ile kombinacji daje PIN danej długości (do podpowiedzi w panelu). */
export function pinCombinations(length: number): number {
  return 10 ** length;
}
