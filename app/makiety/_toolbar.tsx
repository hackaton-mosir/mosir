import Link from "next/link";
import { Columns3, LayoutGrid } from "lucide-react";

import { VARIANTS, type ScreenSlug, type Variant } from "@/components/mockups/variant";
import { cn } from "@/lib/utils";
import { getScreen } from "./_registry";

/** Pasek nad ramką (tylko desktop): wariant, ekran, powrót do indeksu, porównanie. */
export function MockupToolbar({ variant, screen }: { variant: Variant; screen: ScreenSlug }) {
  const entry = getScreen(screen);
  return (
    <nav aria-label="Makiety" className="hidden w-full max-w-[640px] items-center gap-2 px-4 text-sm sm:flex">
      <Link href="/makiety" className="flex h-10 items-center gap-1.5 rounded-full px-3 font-medium hover:bg-neutral-200">
        <LayoutGrid className="size-4" aria-hidden /> Wszystkie
      </Link>
      <span className="flex-1 truncate font-semibold">{entry?.title}</span>
      <div className="flex rounded-full bg-neutral-200 p-1">
        {VARIANTS.map((v) => (
          <Link
            key={v.slug}
            href={`/makiety/${v.slug}/${screen}`}
            aria-current={v.slug === variant ? "page" : undefined}
            className={cn("rounded-full px-3 py-1.5 font-medium", v.slug === variant ? "bg-neutral-950 text-white" : "hover:bg-neutral-300")}
          >
            {v.name.split(" ")[0]}
          </Link>
        ))}
      </div>
      <Link href={`/makiety/porownaj/${screen}`} className="flex h-10 items-center gap-1.5 rounded-full px-3 font-medium hover:bg-neutral-200">
        <Columns3 className="size-4" aria-hidden /> Porównaj
      </Link>
    </nav>
  );
}
