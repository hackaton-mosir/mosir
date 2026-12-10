import Link from "next/link";
import { Newspaper } from "lucide-react";

import { FACILITIES } from "@/lib/mock/facilities";
import { DISCIPLINE_TILES, LISTINGS, NEWS } from "@/lib/mock/listings";
import { cn } from "@/lib/utils";
import { BottomNav } from "../bottom-nav/BottomNav";
import { DisciplineIcon } from "../icons/DisciplineIcon";
import { ListingCard } from "../listing-card/ListingCard";
import { MockMap } from "../mock-map/MockMap";
import { SearchPanel } from "../search/SearchPanel";
import { CHIP_CLASS, SECTION_TITLE_CLASS } from "../ui";
import { screenHref, type ScreenProps, type ScreenSlug } from "../variant";

const CHIPS: readonly { label: string; screen: ScreenSlug; query?: string }[] = [
  { label: "Dziś wieczorem", screen: "wyniki" },
  { label: "Jutro", screen: "wyniki-puste" },
  { label: "Weekend", screen: "wyniki", query: "data=weekend" },
  { label: "Orlik", screen: "wyniki", query: "typ=Orlik" },
  { label: "Sala", screen: "wyniki", query: "typ=Sala" },
];

const MAP_PINS = FACILITIES.map((f, i) => ({ x: f.mapPin.x, y: f.mapPin.y, label: f.name, active: i === 0 }));

export function StartScreen({ variant }: ScreenProps) {
  const listings = LISTINGS.slice(0, 3);
  const isCatalog = variant === "miejski";

  return (
    <main className="flex min-h-full flex-col">
      <Hero variant={variant} />
      <nav aria-label="Skróty" className="mk-scroll-x flex gap-2 overflow-x-auto px-4 pt-4">
        {CHIPS.map((chip) => (
          <Link key={chip.label} href={screenHref(variant, chip.screen) + (chip.query ? `?${chip.query}` : "")} className={CHIP_CLASS}>
            {chip.label}
          </Link>
        ))}
      </nav>

      <section aria-labelledby="wolne-dzis" className="flex flex-col gap-3 pt-7">
        <h2 id="wolne-dzis" className={cn(SECTION_TITLE_CLASS, "px-4")}>Wolne dziś wieczorem w pobliżu</h2>
        <div className={cn(isCatalog ? "flex flex-col gap-4 px-4" : "mk-scroll-x flex gap-3 overflow-x-auto px-4 pb-1")}>
          {listings.map((l) => (
            <ListingCard key={l.facilityId} variant={variant} listing={l} className={isCatalog ? "" : "w-[300px] shrink-0"} />
          ))}
        </div>
      </section>

      <section aria-labelledby="dyscypliny" className="flex flex-col gap-3 px-4 pt-8">
        <h2 id="dyscypliny" className={SECTION_TITLE_CLASS}>Dyscypliny</h2>
        <ul className="grid grid-cols-3 gap-2">
          {DISCIPLINE_TILES.map((tile) => (
            <li key={tile.name}>
              <Link
                href={`${screenHref(variant, "wyniki")}?sport=${encodeURIComponent(tile.name)}`}
                className="mk-surface flex h-24 flex-col justify-between rounded-[var(--radius)] bg-card p-3 text-card-foreground transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <DisciplineIcon discipline={tile.name} className="size-6 text-primary" />
                <span className="text-sm leading-tight font-semibold first-letter:uppercase">{tile.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="aktualnosci" className="flex flex-col gap-1 px-4 pt-8 pb-6">
        <h2 id="aktualnosci" className={SECTION_TITLE_CLASS}>Aktualności</h2>
        <ul className="divide-y divide-border">
          {NEWS.map((n) => (
            <li key={n.id} className="flex min-h-16 items-center gap-3 py-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-secondary">
                <Newspaper className="size-5" aria-hidden />
              </span>
              <span className="flex flex-col">
                <span className="text-sm font-semibold">{n.title}</span>
                <span className="text-xs text-muted-foreground">{n.date}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
      <BottomNav variant={variant} active="start" />
    </main>
  );
}

function Hero({ variant }: ScreenProps) {
  const resultsHref = screenHref(variant, "wyniki");

  if (variant === "ride") {
    return (
      <div className="relative">
        <div className="h-60">
          <MockMap pins={MAP_PINS} showUser title="Mapa obiektów w pobliżu" />
        </div>
        <div className="relative -mt-6 rounded-t-[1.5rem] bg-background px-4 pt-3 shadow-[0_-8px_24px_-12px_oklch(0_0_0/0.25)]">
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border" aria-hidden />
          <h1 className="mk-heading mb-3 text-[2rem]">Czego szukasz?</h1>
          <SearchPanel resultsHref={resultsHref} />
        </div>
      </div>
    );
  }

  return (
    <div className={cn("px-4 pt-6 pb-5", variant === "miejski" && "bg-[var(--mk-hero)] text-[var(--mk-hero-foreground)]")}>
      <p className={cn("text-sm font-medium", variant === "night" ? "text-primary" : "opacity-90")}>
        {variant === "night" ? "Wtorek, 17:40 · po dzwonku" : "Sport po dzwonku · Lublin"}
      </p>
      <h1 className="mk-heading mt-1 mb-4 text-[2.25rem]">
        {variant === "night" ? "Gramy dziś wieczorem?" : "Czego szukasz?"}
      </h1>
      <SearchPanel resultsHref={resultsHref} className={variant === "miejski" ? "[&_a]:bg-accent [&_a]:text-accent-foreground" : ""} />
    </div>
  );
}
