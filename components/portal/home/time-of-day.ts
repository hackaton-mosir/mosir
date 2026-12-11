/** Nagłówek sekcji „wolne w pobliżu” na stronie głównej — zależny od pory dnia (Europe/Warsaw). */
export interface NearbyHeading {
  readonly title: string;
  readonly linkLabel: string;
}

const HEADINGS: readonly { readonly from: number; readonly heading: NearbyHeading }[] = [
  { from: 5 * 60, heading: { title: "Wolne dziś po lekcjach w pobliżu", linkLabel: "Zobacz wszystkie wolne terminy po lekcjach" } },
  { from: 12 * 60, heading: { title: "Wolne dziś po południu w pobliżu", linkLabel: "Zobacz wszystkie wolne terminy po południu" } },
  { from: 16 * 60, heading: { title: "Wolne dziś wieczorem w pobliżu", linkLabel: "Zobacz wszystkie wolne terminy wieczorem" } },
  { from: 21 * 60, heading: { title: "Najbliższe wolne terminy w pobliżu", linkLabel: "Zobacz wszystkie najbliższe wolne terminy" } },
];

/** `minutes` — minuty od północy czasu lokalnego (0–1439). */
export function nearbyHeading(minutes: number): NearbyHeading {
  const match = [...HEADINGS].reverse().find((entry) => minutes >= entry.from);
  return (match ?? HEADINGS[HEADINGS.length - 1]).heading;
}
