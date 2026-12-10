import { Suspense } from "react";
import { FacilityCalendarScreen } from "@/components/panel/facility-calendar/screen";
import { LoadingState, PanelFrame } from "@/components/panel/shared";

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <FacilityCalendarScreen key={id} id={id} />;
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
