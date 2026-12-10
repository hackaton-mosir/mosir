import Link from "next/link";
import { Compass, Search, Ticket } from "lucide-react";

import { cn } from "@/lib/utils";
import { screenHref, type ScreenSlug, type Variant } from "../variant";

const ITEMS = [
  { screen: "start", label: "Odkrywaj", Icon: Compass },
  { screen: "wyniki", label: "Szukaj", Icon: Search },
  { screen: "moje-rezerwacje", label: "Rezerwacje", Icon: Ticket },
] as const satisfies readonly { screen: ScreenSlug; label: string; Icon: unknown }[];

/** Dolna nawigacja portalu mieszkańca. */
export function BottomNav({ variant, active }: { variant: Variant; active: ScreenSlug }) {
  return (
    <nav aria-label="Nawigacja główna" className="sticky bottom-0 z-20 mt-auto grid grid-cols-3 border-t border-border bg-background/95 pb-3 backdrop-blur-md">
      {ITEMS.map(({ screen, label, Icon }) => {
        const isActive = screen === active;
        return (
          <Link
            key={screen}
            href={screenHref(variant, screen)}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "flex h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-ring",
              isActive ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className={cn("size-6", isActive && "stroke-[2.5]")} aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
