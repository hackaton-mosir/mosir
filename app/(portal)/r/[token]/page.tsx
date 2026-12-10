import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarX2, CircleX, Hourglass, School, TimerOff } from "lucide-react";
import { PortalLoading } from "../../_loading";
import { AppBar } from "@/components/portal/app-bar/AppBar";
import { BottomNav } from "@/components/portal/bottom-nav/BottomNav";
import { PortalShell } from "@/components/portal/portal-shell/PortalShell";
import { StickyCta } from "@/components/portal/sticky-cta/StickyCta";
import { CTA_CLASS } from "@/components/portal/ui";
import { AlternativeSlots } from "@/components/portal/reservation/AlternativeSlots";
import { reservationAlternatives } from "@/components/portal/reservation/alternatives";
import { ReservationCountdown } from "@/components/portal/reservation/ReservationCountdown";
import { ReservationTicket } from "@/components/portal/ticket/ReservationTicket";
import { AddToCalendarButton } from "@/components/portal/ticket/AddToCalendarButton";
import { RefundDrawer } from "@/components/portal/ticket/RefundDrawer";
import { refundPreviewGrosze } from "@/components/portal/ticket/refund";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDateRange, formatPrice } from "@/lib/format";
import { getAvailability, getListing, getReservation, PAYMENT_HOLD_MINUTES } from "@/lib/portal";

export default function ReservationPage(props: PageProps<"/r/[token]">) {
  return <Suspense fallback={<PortalLoading title="Rezerwacja" />}><ReservationContent {...props} /></Suspense>;
}

async function ReservationContent({ params }: PageProps<"/r/[token]">) {
  const { token } = await params;
  const r = await getReservation(token);
  if (!r) notFound();
  const listing = await getListing(r.slug);
  if (!listing) notFound();
  // eslint-disable-next-line react-hooks/purity -- Request-time Server Component, after the portal's connection() boundary.
  const now = Date.now();
  const reservationHref = `/bramka/${encodeURIComponent(token)}`;
  const totalSeconds = PAYMENT_HOLD_MINUTES * 60;
  const alternatives = r.status === "expired" || r.status === "conflicted"
    ? reservationAlternatives(await getAvailability(r.slug) ?? [], r.slug, r.slots) : [];

  return <PortalShell header={<AppBar title={r.status === "confirmed" ? "Bilet" : "Twoja rezerwacja"} backHref="/moje-rezerwacje" />} footer={r.status === "held" ?
    <StickyCta><Button asChild className={CTA_CLASS}><Link href={reservationHref}>Zapłać · {formatPrice(r.priceGrosze / 100)}</Link></Button></StickyCta> :
    r.status === "conflicted" ? <StickyCta hint="Zmiana terminu i zwrot wymagają obsługi operatora.">
      <Button asChild className={CTA_CLASS}><Link href={`/o/${r.slug}`}><CalendarX2 aria-hidden /> Wybierz inny termin</Link></Button>
      <RefundDrawer refundGrosze={r.priceGrosze} conflict />
    </StickyCta> : <BottomNav />}>
    {r.status === "confirmed" ? <>
      <ReservationTicket reservation={r} listing={listing} />
      <div className="flex flex-col gap-2">
        <AddToCalendarButton event={{ id: r.id, name: listing.facility.name, address: listing.facility.address, start: r.start, end: r.end }} />
        <RefundDrawer refundGrosze={refundPreviewGrosze(r.start, r.priceGrosze, now)} />
      </div>
    </> : r.status === "held" ? <>
      <Badge className="h-8 gap-1.5 self-start bg-state-hold/15 px-3 text-sm text-state-hold"><Hourglass aria-hidden /> Czeka na płatność</Badge>
      <ReservationCountdown expiresAt={r.holdExpiresAt} secondsLeft={Math.max(0, Math.min(totalSeconds, Math.ceil((Date.parse(r.holdExpiresAt) - now) / 1000)))} totalSeconds={totalSeconds} />
      <p className="text-center text-muted-foreground">{r.paymentStatus === "failed" ? "Płatność została odrzucona. Możesz spróbować ponownie." : "Dokończ płatność, aby dostać bilet z PIN-em."} Po upływie czasu termin wróci do puli.</p>
      <section aria-label="Podsumowanie rezerwacji" className="flex flex-col gap-2 rounded-xl border p-4">
        <h2 className="mk-heading text-2xl">{listing.facility.name}</h2>
        <p className="text-sm text-muted-foreground">{listing.facility.address}</p>
        <p className="font-semibold">{formatDateRange(r.start, r.end)}</p>
        <p className="flex justify-between gap-2 pt-2"><span>Do zapłaty</span><strong>{formatPrice(r.priceGrosze / 100)}</strong></p>
      </section>
    </> : <>
      <div className="flex flex-col items-start gap-3">
        {r.status === "expired" ? <Badge variant="outline" className="h-8 gap-2 px-3 text-sm"><TimerOff aria-hidden /> Wygasła</Badge> :
          r.status === "conflicted" ? <Badge className="h-8 gap-2 bg-state-conflict/10 px-3 text-sm text-state-conflict"><School aria-hidden /> Konflikt ze szkołą</Badge> :
          <Badge variant="outline" className="h-8 gap-2 px-3 text-sm"><CircleX aria-hidden /> Anulowana</Badge>}
        <h2 className="mk-heading text-3xl leading-tight">{r.status === "expired" ? "Termin wrócił do puli" : r.status === "conflicted" ? "Szkoła potrzebuje tego terminu" : "Rezerwacja anulowana"}</h2>
        <p className="text-muted-foreground">{r.status === "expired" ? "Płatność nie dotarła w ciągu 15 minut. Zwolniliśmy termin, nic nie zostało pobrane." :
          r.status === "conflicted" ? "Termin koliduje z wydarzeniem szkoły. Kod do tego terminu jest nieaktywny. Możesz sprawdzić inne terminy lub poprosić operatora o pełny zwrot." :
          "Ten bilet jest nieaktywny. Kod nie otworzy wejścia. Możesz zarezerwować nowy termin."}</p>
      </div>
      <section aria-label="Poprzedni termin" className="flex flex-col gap-2 rounded-xl border bg-muted/40 p-4">
        <h3 className="mk-heading text-xl">{listing.facility.name}</h3>
        <p className="text-sm text-muted-foreground">{listing.facility.address}</p>
        <p className="text-muted-foreground line-through">{formatDateRange(r.start, r.end)}</p>
        {r.status === "conflicted" && <p>Pełny zwrot: <strong>{formatPrice(r.priceGrosze / 100)}</strong></p>}
      </section>
      {r.status !== "cancelled" && <>
        {r.status === "conflicted" && <p className="text-sm text-muted-foreground">Propozycje pokazują aktualne ceny. Link otwiera nową rezerwację; automatyczne przeniesienie bez dopłaty nie jest jeszcze dostępne.</p>}
        <AlternativeSlots alternatives={alternatives} />
      </>}
      <Button asChild variant="secondary" className={CTA_CLASS}><Link href="/szukaj">Znajdź inny termin</Link></Button>
    </>}
  </PortalShell>;
}
