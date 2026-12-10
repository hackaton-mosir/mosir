import { Suspense } from "react";
import { PlanScreen } from "@/components/panel/plan";
import { LoadingState, PanelFrame } from "@/components/panel/shared";

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PlanScreen key={id} id={id} />;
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
