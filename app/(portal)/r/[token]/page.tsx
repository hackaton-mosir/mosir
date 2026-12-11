import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PortalLoading } from "../../_loading";
import { AppBar } from "@/components/portal/app-bar/AppBar";
import { BottomNav } from "@/components/portal/bottom-nav/BottomNav";
import { PortalShell } from "@/components/portal/portal-shell/PortalShell";
import { StickyCta } from "@/components/portal/sticky-cta/StickyCta";
import { CTA_CLASS } from "@/components/portal/ui";
import { AlternativeSlots } from "@/components/portal/reservation/AlternativeSlots";
import { findAlternativeQuotes } from "@/lib/portal/alternatives";
import { ConditionCheckIn } from "@/components/portal/reservation/ConditionCheckIn";
import { RescheduleOptions } from "@/components/portal/reservation/RescheduleOptions";
import { rescheduleOptions } from "@/lib/portal/reschedule";
import { ReservationCountdown } from "@/components/portal/reservation/ReservationCountdown";
import { ReservationTicket } from "@/components/portal/ticket/ReservationTicket";
import { AddToCalendarButton } from "@/components/portal/ticket/AddToCalendarButton";
import { Button } from "@/components/ui/button";
import { formatDateRange, formatAmount, formatDay, formatTime } from "@/lib/format";
import { getAvailability, getListing, getReservation } from "@/lib/portal";
import { manageReservationAction, payAndReturnAction } from "@/lib/portal/actions";
import { portalError } from "@/lib/portal/core";
import { ERROR_CODES, ERROR_MESSAGES, type ErrorCode } from "@/src/contracts/errors";
export default function ReservationPage(props: PageProps<"/r/[token]">) {
  return <Suspense fallback={<PortalLoading title="Rezerwacja" />}><ReservationContent {...props} /></Suspense>;
}
async function ReservationContent({ params, searchParams }: PageProps<"/r/[token]">) {
  const { token } = await params;
  const r = await getReservation(token); if (!r) notFound();
  if (r.anonymised) return <PortalShell header={<AppBar title="Rezerwacja" backHref="/moje-rezerwacje" />} footer={<BottomNav />}>
    <h2 className="mk-heading text-2xl">Dane rezerwacji zostały zanonimizowane</h2>
    <p role="status" className="text-muted-foreground">{ERROR_MESSAGES.reservation_anonymised}</p>
    <Button asChild className={CTA_CLASS}><Link href="/szukaj">Znajdź nowy termin</Link></Button>
  </PortalShell>;
  const listing = await getListing(r.slug); if (!listing) notFound();
  const query = await searchParams;
  const error = typeof query.error === "string" && ERROR_CODES.includes(query.error as ErrorCode) ? portalError(query.error as ErrorCode).message : undefined;
  const alternatives = r.status === "expired" ? findAlternativeQuotes(r.slug, await getAvailability(r.slug) ?? [], r.slots, { disjoint: true }).slice(0, 3) : [];
  const manage = manageReservationAction.bind(null, token);
  const deadline = r.actions.cancel.until ? `${formatDay(r.actions.cancel.until)}, ${formatTime(r.actions.cancel.until)}` : undefined;
  // A paid term can move until the same deadline as cancellation; the server re-checks every rule.
  const movable = r.status === "confirmed" && r.actions.cancel.allowed ? r.occurrences.filter(o => o.status === "active"
    && Date.parse(o.start) - listing.cancelUntilHours * 3_600_000 > Date.parse(r.serverNow)) : [];
  const days = movable.length ? await getAvailability(r.slug) ?? [] : [];
  const reschedule = (o: (typeof movable)[number]) => <RescheduleOptions key={`move-${o.id}`} occurrenceId={o.id} current={o} action={manage}
    days={rescheduleOptions(days, { start: o.start, end: o.end, amount: o.amount })} />;
  return <PortalShell header={<AppBar title={r.status === "confirmed" ? "Bilet" : "Twoja rezerwacja"} backHref="/moje-rezerwacje" />} footer={r.status === "held" && r.actions.pay ?
    <StickyCta><form action={payAndReturnAction.bind(null, token)}><Button type="submit" className={CTA_CLASS}>Zapłać · {formatAmount(r.priceGrosze)}</Button></form></StickyCta> : <BottomNav />}>
    {error && <p role="alert" className="rounded-xl bg-state-conflict/10 p-4 text-state-conflict">{error}</p>}
    {r.status === "held" ? <>
      <h2 className="mk-heading text-2xl text-state-hold">Czeka na płatność</h2>
      <ReservationCountdown expiresAt={r.holdExpiresAt} serverNow={r.serverNow} totalSeconds={listing.holdMinutes * 60} />
      <p className="text-center text-muted-foreground">Dokończ płatność, aby dostać bilet z PIN-em. Po upływie czasu termin wróci do puli.</p>
      <h3 className="mk-heading text-2xl">{listing.title}</h3>
      <p>{formatDateRange(r.start, r.end)}</p><p>Do zapłaty: <strong>{formatAmount(r.priceGrosze)}</strong></p>
    </> : r.status === "confirmed" ? <>
      {r.pin ? <ReservationTicket reservation={r} listing={listing} /> : <><h2 className="mk-heading text-2xl">Rezerwacja opłacona</h2><p>Kod do kolidującego terminu jest nieaktywny. Wybierz zmianę lub zwrot poniżej.</p></>}
      {r.pin && <AddToCalendarButton event={{ id: r.id, name: listing.title, address: listing.facility.address, start: r.start, end: r.end }} />}
      <section aria-labelledby="manage-title" className="flex flex-col gap-3">
        <h2 id="manage-title" className="mk-heading text-xl">Zarządzaj rezerwacją</h2>
        {r.actions.cancel.allowed ? <>
          {r.type !== "recurring" && movable.map(reschedule)}
          <form action={manage} className="flex flex-col gap-3 rounded-xl border p-4">
            <p>Zmiana godziny i anulowanie do <strong>{deadline}</strong>. Zwrot po anulowaniu: <strong>{formatAmount(r.actions.cancel.refundAmount ?? 0)}</strong>.</p>
            <Button type="submit" name="operation" value="cancel" variant="outline" className="min-h-12">Anuluj rezerwację</Button>
          </form>
        </> : <p role="status" className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
          {deadline ? <>Zmienić godzinę lub anulować można było do <strong className="text-foreground">{deadline}</strong></> : "Tej rezerwacji nie można już zmienić ani anulować"} — najpóźniej {listing.cancelUntilHours} h przed startem. W razie problemu skontaktuj się z obsługą obiektu.
        </p>}
      </section>
    </> : <>
      <h2 className="mk-heading text-3xl">{r.status === "expired" ? "Termin wrócił do puli" : r.status === "completed" ? "Rezerwacja zakończona" : "Rezerwacja anulowana"}</h2>
      <p className="text-muted-foreground">{r.status === "expired" ? r.expiredReason === "school_block" ? "Termin został zablokowany przez szkołę. Rezerwacja wygasła." : "Płatność nie dotarła przed upływem czasu na opłacenie. Termin jest ponownie dostępny." : "Kod do tego biletu jest nieaktywny."}</p>
      <AlternativeSlots alternatives={alternatives} />
      <Button asChild className={CTA_CLASS}><Link href="/szukaj">Znajdź inny termin</Link></Button>
    </>}
    {(r.type === "recurring" || r.occurrences.some(o => o.conflict)) && <section aria-label="Terminy rezerwacji" className="flex flex-col gap-4">
      <h2 className="mk-heading text-xl">Terminy rezerwacji</h2>
      {r.occurrences.map(o => <article key={o.id} className="flex flex-col gap-3 rounded-xl border p-4">
        <h3 className="font-semibold">{formatDateRange(o.start, o.end)}</h3>
        {o.conflict ? <>
          <p role="status" className="text-state-conflict">{o.conflict.note}. Kod do tego terminu jest nieaktywny.</p>
          <p className="text-sm">Wybierz zmianę przed {formatDateRange(o.conflict.decideBy, o.conflict.decideBy)} lub odbierz zwrot.</p>
          {o.conflict.proposals.map(p => <form key={p.start} action={manage} className="flex flex-wrap items-center justify-between gap-2">
            <input type="hidden" name="occurrenceId" value={o.id} /><input type="hidden" name="start" value={p.start} />
            <span>{formatDateRange(p.start, p.end)}</span><Button type="submit" name="operation" value="rebook" className="min-h-11">Wybierz</Button>
          </form>)}
          <form action={manage}><input type="hidden" name="occurrenceId" value={o.id} /><Button name="operation" value="refund" variant="outline" className="min-h-12 w-full">Zwrot pieniędzy · {formatAmount(o.amount)}</Button></form>
        </> : <p className="text-sm text-muted-foreground">{{ active: "Zarezerwowany", completed: "Zakończony", cancelled: "Anulowany", refunded: "Zwrócony", rebooked: "Przeniesiony", conflicted: "Konflikt" }[o.status]} · {formatAmount(o.amount)}</p>}
        {r.type === "recurring" && movable.some(m => m.id === o.id) && reschedule(o)}
      </article>)}
    </section>}
    {["confirmed", "completed"].includes(r.status) && <ConditionCheckIn token={token} />}
    {r.refundedAmount > 0 && <p>Zwrócono {formatAmount(r.refundedAmount)}.</p>}
  </PortalShell>;
}
