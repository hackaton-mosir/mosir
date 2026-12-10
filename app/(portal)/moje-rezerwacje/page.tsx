import { AppBar } from "@/components/portal/app-bar/AppBar";
import { BottomNav } from "@/components/portal/bottom-nav/BottomNav";
import { PortalShell } from "@/components/portal/portal-shell/PortalShell";
import { RecoveryForm } from "@/components/portal/reservation/RecoveryForm";

export default function MyReservationsPage() {
  return (
    <PortalShell header={<AppBar title="Rezerwacje" backHref="/" />} footer={<BottomNav />}>
      <h2 className="mk-heading text-3xl">Moje rezerwacje</h2>
      <RecoveryForm />
    </PortalShell>
  );
}
