import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CreditCard, FlaskConical, Info } from "lucide-react";
import { PortalLoading } from "../../_loading";
import { AppBar } from "@/components/portal/app-bar/AppBar";
import { PortalShell } from "@/components/portal/portal-shell/PortalShell";
import { PaymentSubmit } from "@/components/portal/payment/PaymentSubmit";
import { CTA_CLASS, CTA_SECONDARY_CLASS } from "@/components/portal/ui";
import { Button } from "@/components/ui/button";
import { formatDateRange, formatPrice } from "@/lib/format";
import { getListing, getReservation } from "@/lib/portal";
import { payAndReturnAction, rejectAndReturnAction } from "@/lib/portal/actions";

export default function GatewayPage(props: PageProps<"/bramka/[token]">) {
  return <Suspense fallback={<PortalLoading title="Bramka testowa" />}><GatewayContent {...props} /></Suspense>;
}

async function GatewayContent({ params }: PageProps<"/bramka/[token]">) {
  const { token } = await params;
  const r = await getReservation(token);
  if (!r) notFound();
  const listing = await getListing(r.slug);
  if (!listing) notFound();
  const href = `/r/${encodeURIComponent(token)}`;
  return <PortalShell header={<AppBar title="Bramka testowa" backHref={href} />} className="justify-center pb-10">
    <div className="flex items-start gap-2 rounded-xl bg-state-hold/15 p-4 text-sm font-semibold text-state-hold"><FlaskConical className="size-5 shrink-0" aria-hidden /> Bramka testowa — pieniądze nie są pobierane</div>
    <section aria-label="Dane płatności" className="flex flex-col items-center gap-3 rounded-xl border p-6 text-center">
      <CreditCard className="size-8 text-muted-foreground" aria-hidden />
      <h2 className="text-sm text-muted-foreground">Kwota do zapłaty</h2>
      <p className="mk-heading text-5xl">{formatPrice(r.priceGrosze / 100)}</p>
      <p className="w-full text-sm wrap-anywhere">Tytuł: <strong>Rezerwacja {r.token} · {listing.facility.name}</strong></p>
      <p className="text-sm">{formatDateRange(r.start, r.end)}</p>
      <p className="text-sm text-muted-foreground">Odbiorca: MOSiR Lublin</p>
    </section>
    {r.status === "held" ? <>
      <p className="text-center text-sm text-muted-foreground">Wybierz wynik testowej płatności. Po zatwierdzeniu wrócisz do swojej rezerwacji.</p>
      <div className="flex flex-col gap-2">
        <form action={payAndReturnAction.bind(null, token)}><PaymentSubmit /></form>
        <form action={rejectAndReturnAction.bind(null, token)}><PaymentSubmit reject /></form>
        <Button asChild variant="ghost" className={`${CTA_SECONDARY_CLASS} h-auto min-h-12 whitespace-normal text-center`}><Link href={href}>Nic nie rób — wróć bez płatności</Link></Button>
      </div>
      <p className="text-center text-sm text-muted-foreground">Odrzucenie płatności nie przedłuża czasu na zapłatę. Po wygaśnięciu termin wróci do puli.</p>
    </> : <>
      <p className="flex items-start gap-2 rounded-xl bg-secondary p-4" role="status"><Info className="size-5 shrink-0" aria-hidden />{r.status === "confirmed" ? "Ta rezerwacja jest już opłacona. Bilet i PIN znajdziesz na stronie rezerwacji." : "Ta rezerwacja nie oczekuje na płatność. Sprawdź jej aktualny status."}</p>
      <Button asChild className={CTA_CLASS}><Link href={href}>Przejdź do rezerwacji</Link></Button>
    </>}
  </PortalShell>;
}
