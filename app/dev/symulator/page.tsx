import { Suspense } from "react";
import { Simulator } from "@/components/dev/Simulator";

export default function Page() {
  return <Suspense fallback={<p className="p-8">Wczytywanie symulatora…</p>}><Simulator /></Suspense>;
}
