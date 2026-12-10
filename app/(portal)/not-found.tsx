import Link from "next/link";
import { AppBar } from "@/components/portal/app-bar/AppBar";
import { BottomNav } from "@/components/portal/bottom-nav/BottomNav";
import { PortalShell } from "@/components/portal/portal-shell/PortalShell";
import { Button } from "@/components/ui/button";

export default function PortalNotFound() {
  return (
    <PortalShell header={<AppBar title="Nie znaleziono" backHref="/szukaj" />} footer={<BottomNav />}>
      <p>Ten obiekt lub link rezerwacji nie istnieje.</p>
      <Button asChild className="min-h-11"><Link href="/szukaj">Szukaj wolnych terminów</Link></Button>
    </PortalShell>
  );
}
