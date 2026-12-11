import { AppBar } from "@/components/portal/app-bar/AppBar";
import { PortalShell } from "@/components/portal/portal-shell/PortalShell";
import { RecoveryForm } from "@/components/portal/reservation/RecoveryForm";
import { StaffLoginPrompt } from "@/components/portal/staff-entry/StaffEntry";

export default function MyReservationsPage() {
  return (
    <PortalShell header={<AppBar title="Rezerwacje" backHref="/" />} tabPage>
      <h2 className="mk-heading text-3xl">Moje rezerwacje</h2>
      <RecoveryForm />
      <StaffLoginPrompt className="mt-auto pt-6 lg:hidden" />
    </PortalShell>
  );
}
