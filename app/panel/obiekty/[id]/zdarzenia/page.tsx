import { Suspense } from "react";
import { EventsScreen } from "@/components/panel/events";
import { LoadingState, PanelFrame } from "@/components/panel/shared";

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EventsScreen key={id} id={id} />;
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <PanelFrame>
      <Suspense fallback={<LoadingState />}>
        <Content params={params} />
      </Suspense>
    </PanelFrame>
  );
}
