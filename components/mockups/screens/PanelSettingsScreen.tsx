import { Card } from "@/components/ui/card";
import { PanelShell } from "../panel/PanelShell";
import { DateBlocksForm } from "../settings-forms/DateBlocksForm";
import { HoldDurationForm } from "../settings-forms/HoldDurationForm";
import { PinLengthForm } from "../settings-forms/PinLengthForm";
import { PriceTableForm } from "../settings-forms/PriceTableForm";
import { WeeklyScheduleForm } from "../settings-forms/WeeklyScheduleForm";
import type { ScreenProps } from "../variant";

const SETTINGS = [
  { id: "godziny", title: "Godziny operatora", Component: WeeklyScheduleForm },
  { id: "blokady", title: "Blokady szkoły", Component: DateBlocksForm },
  { id: "cennik", title: "Cennik", Component: PriceTableForm },
  { id: "platnosc", title: "Płatność", Component: HoldDurationForm },
  { id: "dostep", title: "Kody dostępu", Component: PinLengthForm },
] as const;

export function PanelSettingsScreen({ variant }: ScreenProps) {
  return (
    <PanelShell variant={variant} active="panel-ustawienia" title="Ustawienia obiektu" subtitle="Sala gimnastyczna SP 31">
      <div className="flex flex-col gap-6 px-4 py-5">
        {SETTINGS.map(({ id, title, Component }) => (
          <section key={id} id={`${id}-${variant}`} className="flex scroll-mt-44 flex-col gap-3">
            <h2 className="mk-heading text-xl">{title}</h2>
            <Card className="mk-surface gap-2 p-3"><Component /></Card>
          </section>
        ))}
      </div>
    </PanelShell>
  );
}
