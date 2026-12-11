import Link from "next/link";
import { ChevronRight, RefreshCw, TriangleAlert } from "lucide-react";
import { AppBar } from "@/components/portal/app-bar/AppBar";
import { PortalShell } from "@/components/portal/portal-shell/PortalShell";
import { StickyCta } from "@/components/portal/sticky-cta/StickyCta";
import { NearbyAlternatives } from "@/components/portal/nearby/NearbyAlternatives";
import { CTA_CLASS } from "@/components/portal/ui";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { formatDateRange, formatPrice } from "@/lib/format";
import type { NearbyAlternative } from "@/lib/portal/nearby";
import type { Listing, PortalError, Quote } from "@/lib/portal/types";

interface Props {
  readonly listing: Listing;
  readonly error: PortalError;
  readonly alternatives: readonly Quote[];
  readonly nearby?: readonly NearbyAlternative[];
}

export function BookingUnavailable({ listing, error, alternatives, nearby = [] }: Props) {
  const listingHref = `/o/${encodeURIComponent(listing.slug)}`;
  const taken = error.error === "slot_taken";
  return (
    <PortalShell header={<AppBar title="Podsumowanie" backHref={listingHref} />} footer={
      <StickyCta>
        <Button asChild className={CTA_CLASS}>
          {/* A full navigation also refreshes availability after a competing reservation. */}
          <a href={listingHref}><RefreshCw className="size-5" aria-hidden />Wróć do kalendarza</a>
        </Button>
      </StickyCta>
    }>
      <Alert role="alert" className="border-state-conflict/40 bg-state-conflict/10">
        <TriangleAlert className="text-state-conflict" aria-hidden />
        <AlertTitle className="text-base">{taken ? "Ktoś był szybszy" : "Nie możemy zarezerwować tego terminu"}</AlertTitle>
        <AlertDescription className="text-foreground/80">
          {taken ? "Ten termin został właśnie zarezerwowany. Nic nie zapłaciłeś. Wybierz inną wolną godzinę." : `${error.message} Wróć do kalendarza i wybierz wolny termin.`}
        </AlertDescription>
      </Alert>
      <NearbyAlternatives alternatives={nearby} />
      <h2 className="mk-heading text-xl wrap-anywhere">{listing.title}</h2>
      {alternatives.length > 0 && (
        <section aria-labelledby="alternatywy" className="flex flex-col gap-3">
          <h3 id="alternatywy" className="mk-heading text-lg">Inne wolne terminy tutaj</h3>
          <ul className="flex flex-col gap-2">
            {alternatives.map((alternative) => (
              <li key={alternative.start}>
                <Link prefetch={false} href={`${listingHref}/rezerwuj?${new URLSearchParams({ start: alternative.start, slots: String(alternative.slots) })}`} className="flex min-h-16 flex-wrap items-center gap-2 rounded-xl border border-slot-free p-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                  <span className="min-w-0 flex-1 text-sm font-semibold">{formatDateRange(alternative.start, alternative.end)}</span>
                  <span className="font-bold whitespace-nowrap text-slot-free">{formatPrice(alternative.priceGrosze / 100)}</span>
                  <ChevronRight className="size-5 shrink-0" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </PortalShell>
  );
}
