import { Suspense } from "react";
import { PortalLoading } from "../../_loading";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppBar } from "@/components/portal/app-bar/AppBar";
import { PortalShell } from "@/components/portal/portal-shell/PortalShell";
import { StickyCta } from "@/components/portal/sticky-cta/StickyCta";
import { CTA_CLASS, CTA_SECONDARY_CLASS } from "@/components/portal/ui";
import { Button } from "@/components/ui/button";
import { formatPrice } from "@/lib/format";
import { getReservation } from "@/lib/portal";
import { payAndReturnAction, rejectAndReturnAction } from "@/lib/portal/actions";

export default function GatewayPage(props: PageProps<"/bramka/[token]">) {
  return <Suspense fallback={<PortalLoading title="Testowa płatność" />}><GatewayContent {...props} /></Suspense>;
}

async function GatewayContent({ params }: PageProps<"/bramka/[token]">) {
  const { token } = await params;
  const reservation = await getReservation(token);
  if (!reservation) notFound();
  return (
    <PortalShell header={<AppBar title="Testowa płatność" backHref={`/r/${token}`} />} footer={
      <StickyCta><form action={payAndReturnAction.bind(null, token)}><Button className={CTA_CLASS} disabled={reservation.status !== "held"}>Zapłać · {formatPrice(reservation.priceGrosze / 100)}</Button></form></StickyCta>
    }>
      <h2 className="mk-heading text-xl">Bramka testowa</h2>
      <p>TODO(screen-agent): podsumowanie i wybór metody płatności.</p>
      <p>Kwota: {formatPrice(reservation.priceGrosze / 100)}</p>
      <form action={rejectAndReturnAction.bind(null, token)}><Button variant="outline" className={CTA_SECONDARY_CLASS} disabled={reservation.status !== "held"}>Odrzuć płatność</Button></form>
      <Button asChild variant="ghost" className={CTA_SECONDARY_CLASS}><Link href={`/r/${token}`}>Wróć do rezerwacji</Link></Button>
    </PortalShell>
  );
}
