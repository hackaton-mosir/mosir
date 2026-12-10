import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { Suspense } from "react";

import { PhoneFrame } from "@/components/mockups/phone-frame/PhoneFrame";
import { VARIANTS } from "@/components/mockups/variant";
import { FrameSkeleton } from "../../_frame-skeleton";
import { SCREENS, getScreen } from "../../_registry";

export function generateStaticParams() {
  return SCREENS.map((s) => ({ ekran: s.slug }));
}

export default function ComparePage({ params }: PageProps<"/makiety/porownaj/[ekran]">) {
  return (
    <Suspense fallback={<FrameSkeleton />}>
      <Compare params={params} />
    </Suspense>
  );
}

async function Compare({ params }: { params: PageProps<"/makiety/porownaj/[ekran]">["params"] }) {
  const { ekran } = await params;
  const screen = getScreen(ekran);
  if (!screen) notFound();
  const { Component } = screen;

  return (
    <main className="flex flex-col gap-6 px-4 py-6">
      <header className="flex items-center gap-3">
        <Link href="/makiety" className="flex size-11 items-center justify-center rounded-full hover:bg-neutral-200" aria-label="Wróć do indeksu">
          <ChevronLeft className="size-6" />
        </Link>
        <h1 className="mk-heading text-2xl">{screen.title} — porównanie wariantów</h1>
      </header>
      <div className="flex flex-wrap justify-center gap-8">
        {VARIANTS.map((v) => (
          <figure key={v.slug} className="flex w-full min-w-0 flex-col items-center gap-3 sm:w-auto">
            <figcaption className="text-center">
              <span className="block font-semibold">{v.name}</span>
              <span className="text-sm text-neutral-600">{v.tagline}</span>
            </figcaption>
            <PhoneFrame variant={v.slug} label={`${screen.title}, wariant ${v.name}`}>
              <Component variant={v.slug} />
            </PhoneFrame>
          </figure>
        ))}
      </div>
    </main>
  );
}
