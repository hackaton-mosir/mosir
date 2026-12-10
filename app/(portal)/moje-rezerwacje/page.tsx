import { AppBar } from "@/components/portal/app-bar/AppBar";
import { BottomNav } from "@/components/portal/bottom-nav/BottomNav";
import { PortalShell } from "@/components/portal/portal-shell/PortalShell";

export default function MyReservationsPage() {
  // TODO(screen-agent): recovery is deliberately not a public list-by-email read.
  // Add a non-enumerating request-links action when the delivery adapter exists.
  return (
    <PortalShell header={<AppBar title="Rezerwacje" backHref="/" />} footer={<BottomNav />}>
      <h2 className="mk-heading text-xl">Moje rezerwacje</h2>
      <p>TODO(screen-agent): formularz odzyskania linków do rezerwacji.</p>
      <p>Link do rezerwacji znajdziesz w wiadomości e-mail.</p>
    </PortalShell>
  );
}
