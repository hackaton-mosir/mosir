import { Suspense } from "react";
import { Gateway } from "@/components/dev/Gateway";

async function Session({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  return <Gateway sessionId={sessionId} />;
}

export default function Page({ params }: { params: Promise<{ sessionId: string }> }) {
  return <Suspense fallback={<p className="p-8">Wczytywanie bramki…</p>}><Session params={params} /></Suspense>;
}
