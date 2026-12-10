import { Suspense } from "react";
import { PortalLoading } from "../../_loading";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppBar } from "@/components/portal/app-bar/AppBar";
import { BottomNav } from "@/components/portal/bottom-nav/BottomNav";
import { PortalShell } from "@/components/portal/portal-shell/PortalShell";
import { StickyCta } from "@/components/portal/sticky-cta/StickyCta";
import { CTA_CLASS } from "@/components/portal/ui";
import { Button } from "@/components/ui/button";
import { formatDateRange } from "@/lib/format";
import { getListing, getReservation, type ReservationStatus } from "@/lib/portal";

const STATUS: Record<ReservationStatus, string> = { held: "Oczekuje na płatność", confirmed: "Opłacona", expired: "Termin wrócił do puli", conflicted: "Zmiana terminu przez szkołę", cancelled: "Anulowana" };

export default function ReservationPage(props: PageProps<"/r/[token]">) {
  return <Suspense fallback={<PortalLoading title="Rezerwacja" />}><ReservationContent {...props} /></Suspense>;
}

async function ReservationContent({ params }: PageProps<"/r/[token]">) {
  const { token } = await params;
  const reservation = await getReservation(token);
  if (!reservation) notFound();
  const listing = await getListing(reservation.slug);
  return (
    <PortalShell header={<AppBar title="Rezerwacja" backHref="/moje-rezerwacje" />} footer={reservation.status === "held" ?
      <StickyCta><Button asChild className={CTA_CLASS}><Link href={`/bramka/${token}`}>Zapłać</Link></Button></StickyCta> : <BottomNav />
    }>
      <h2 className="mk-heading text-xl">{STATUS[reservation.status]}</h2>
      <p>{listing?.title}</p>
      <p>{formatDateRange(reservation.start, reservation.end)}</p>
      <p>TODO(screen-agent): licznik holda, bilet z PIN-em i pozostałe stany rezerwacji.</p>
    </PortalShell>
  );
}
