import type { Lock } from "./types";

/** Kody wgrane do klawiatury działają także bez sieci. */
export function acceptsPin(codes: Lock["codes"], pin: string, now: string): boolean {
  const time = Date.parse(now);
  return codes.some((code) => code.pin === pin && Date.parse(code.from) <= time && time < Date.parse(code.to));
}
