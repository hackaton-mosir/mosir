import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PhoneFrame } from "@/components/mockups/phone-frame/PhoneFrame";
import { VARIANTS, isVariant } from "@/components/mockups/variant";
import { FrameSkeleton } from "../../_frame-skeleton";
import { SCREENS, getScreen } from "../../_registry";
import { MockupToolbar } from "../../_toolbar";

type Params = PageProps<"/makiety/[wariant]/[ekran]">["params"];

export function generateStaticParams() {
  return VARIANTS.flatMap((v) => SCREENS.map((s) => ({ wariant: v.slug, ekran: s.slug })));
}

export async function generateMetadata({ params }: PageProps<"/makiety/[wariant]/[ekran]">): Promise<Metadata> {
  const { wariant, ekran } = await params;
  const screen = getScreen(ekran);
  return { title: `${screen?.title ?? "Ekran"} · ${wariant} — makieta` };
}

export default function MockupScreenPage({ params }: PageProps<"/makiety/[wariant]/[ekran]">) {
  return (
    <Suspense fallback={<FrameSkeleton />}>
      <MockupScreen params={params} />
    </Suspense>
  );
}

async function MockupScreen({ params }: { params: Params }) {
  const { wariant, ekran } = await params;
  const screen = getScreen(ekran);
  if (!isVariant(wariant) || !screen) notFound();

  const { Component } = screen;
  return (
    <div className="flex flex-1 flex-col items-center sm:gap-4 sm:py-6">
      <MockupToolbar variant={wariant} screen={screen.slug} />
      <PhoneFrame variant={wariant}>
        <Component variant={wariant} />
      </PhoneFrame>
    </div>
  );
}
