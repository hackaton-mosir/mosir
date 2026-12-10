import { PanelShell } from "../panel/PanelShell";
import { WeekView } from "../week-view/WeekView";
import type { ScreenProps } from "../variant";

export function PanelReservationsScreen({ variant }: ScreenProps) {
  return (
    <PanelShell variant={variant} active="panel-rezerwacje" title="Rezerwacje" subtitle="Orlik przy ul. Husarskiej">
      <WeekView />
    </PanelShell>
  );
}
