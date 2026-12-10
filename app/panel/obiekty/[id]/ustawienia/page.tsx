import { Suspense } from "react";
import { SettingsScreen } from "@/components/panel/settings";
import { LoadingState, PanelFrame } from "@/components/panel/shared";

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SettingsScreen key={id} id={id} />;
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
