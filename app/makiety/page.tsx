import Link from "next/link";
import { ArrowUpRight, Columns3 } from "lucide-react";

import { VARIANTS, type Variant } from "@/components/mockups/variant";
import { SCREENS, SCREEN_GROUPS } from "./_registry";

const SWATCHES: Record<Variant, readonly string[]> = {
  ride: ["oklch(0.14 0 0)", "oklch(1 0 0)", "oklch(0.48 0.14 150)", "oklch(0.55 0.14 62)", "oklch(0.53 0.21 27)"],
  night: ["oklch(0.17 0.012 265)", "oklch(0.225 0.016 265)", "oklch(0.9 0.2 128)", "oklch(0.83 0.15 78)", "oklch(0.72 0.18 24)"],
  miejski: ["oklch(0.985 0.008 85)", "oklch(0.5 0.2 27)", "oklch(0.87 0.15 92)", "oklch(0.48 0.13 150)", "oklch(0.21 0.02 40)"],
};

export default function MakietyIndexPage() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-10 px-4 py-10 sm:px-8">
      <header className="flex flex-col gap-3">
        <p className="text-sm font-semibold tracking-wide text-neutral-600 uppercase">Sport po dzwonku · MOSiR Lublin</p>
        <h1 className="mk-heading text-4xl sm:text-6xl">Makiety: 3 warianty, {SCREENS.length} ekranów</h1>
        <p className="max-w-2xl text-lg text-neutral-700">
          Te same komponenty shadcn i te same dane — warianty różnią się wyłącznie tokenami. Ścieżka S1 jest klikalna
          od startu do biletu. Na telefonie każdy ekran otwiera się na pełnym ekranie.
        </p>
      </header>

      <section aria-labelledby="warianty" className="flex flex-col gap-4">
        <h2 id="warianty" className="mk-heading text-2xl">Warianty</h2>
        <ul className="grid gap-4 sm:grid-cols-3">
          {VARIANTS.map((v) => (
            <li key={v.slug}>
              <Link
                href={`/makiety/${v.slug}/start`}
                className="group flex h-full flex-col gap-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-neutral-200 transition-shadow hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950"
              >
                <div className="flex gap-1.5" aria-hidden>
                  {SWATCHES[v.slug].map((c) => (
                    <span key={c} className="size-8 rounded-full ring-1 ring-black/10" style={{ background: c }} />
                  ))}
                </div>
                <span className="mk-heading flex items-center justify-between text-2xl">
                  {v.name} <ArrowUpRight className="size-5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden />
                </span>
                <span className="text-neutral-600">{v.tagline}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {SCREEN_GROUPS.map((group) => (
        <section key={group} aria-labelledby={`g-${group}`} className="flex flex-col gap-2">
          <h2 id={`g-${group}`} className="mk-heading text-2xl">{group}</h2>
          <ul className="divide-y divide-neutral-200 overflow-hidden rounded-2xl bg-white ring-1 ring-neutral-200">
            {SCREENS.filter((s) => s.group === group).map((s) => (
              <li key={s.slug} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
                <span className="flex flex-1 flex-col">
                  <span className="font-semibold">{s.title}</span>
                  <code className="text-xs text-neutral-500">{s.route}</code>
                </span>
                <span className="flex flex-wrap gap-1.5">
                  {VARIANTS.map((v) => (
                    <Link key={v.slug} href={`/makiety/${v.slug}/${s.slug}`} className="flex h-11 items-center rounded-full bg-neutral-100 px-4 text-sm font-medium hover:bg-neutral-950 hover:text-white">
                      {v.name.split(" ")[1]}
                    </Link>
                  ))}
                  <Link href={`/makiety/porownaj/${s.slug}`} className="flex h-11 items-center gap-1 rounded-full px-3 text-sm font-medium hover:bg-neutral-100" aria-label={`Porównaj warianty: ${s.title}`}>
                    <Columns3 className="size-4" aria-hidden /> Porównaj
                  </Link>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
