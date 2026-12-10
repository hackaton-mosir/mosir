export const VARIANTS = [
  { slug: "ride", name: "A. Ride", tagline: "Czerń i biel, kolor tylko w stanach" },
  { slug: "night", name: "B. Night", tagline: "Wieczorne granie, ciemne warstwy, limonka" },
  { slug: "miejski", name: "C. Miejski", tagline: "Ciepła biel, czerwień i żółć Lublina" },
] as const;

export type Variant = (typeof VARIANTS)[number]["slug"];

export function isVariant(value: string): value is Variant {
  return VARIANTS.some((v) => v.slug === value);
}

export const SCREEN_SLUGS = [
  "start",
  "wyniki",
  "wyniki-puste",
  "ogloszenie",
  "seria",
  "podsumowanie",
  "podsumowanie-zajety",
  "bramka",
  "rezerwacja-hold",
  "bilet",
  "bilet-seria",
  "rezerwacja-wygasla",
  "rezerwacja-konflikt",
  "moje-rezerwacje",
  "panel-pulpit",
  "panel-ustawienia",
  "panel-rezerwacje",
  "symulator",
] as const;

export type ScreenSlug = (typeof SCREEN_SLUGS)[number];

export function screenHref(variant: Variant, screen: ScreenSlug): string {
  return `/makiety/${variant}/${screen}`;
}

/** Wspólny kontrakt propsów każdego ekranu makiety. */
export interface ScreenProps {
  readonly variant: Variant;
}
