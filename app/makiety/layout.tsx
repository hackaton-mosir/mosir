import type { Metadata } from "next";

import "./variants.css";

export const metadata: Metadata = {
  title: "Makiety — Sport po dzwonku",
  description: "Klikalne makiety portalu, panelu i symulatora w trzech wariantach wizualnych.",
};

export default function MakietyLayout({ children }: LayoutProps<"/makiety">) {
  return <div className="flex min-h-dvh flex-col bg-neutral-100 text-neutral-950">{children}</div>;
}
