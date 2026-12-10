"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type FormEvent } from "react";
import { ShieldCheck } from "lucide-react";

import { AppBar } from "@/components/portal/app-bar/AppBar";
import { PortalShell } from "@/components/portal/portal-shell/PortalShell";
import { StickyCta } from "@/components/portal/sticky-cta/StickyCta";
import { CTA_CLASS } from "@/components/portal/ui";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatPrice } from "@/lib/format";
import { createReservationAction } from "@/lib/portal/actions";
import type { Listing, PortalError, Quote } from "@/lib/portal/types";
import { BookingSummaryCard } from "./BookingSummaryCard";
import { BookingUnavailable } from "./BookingUnavailable";

export function BookingForm({ listing, quote, idempotencyKey }: { readonly listing: Listing; readonly quote: Quote; readonly idempotencyKey: string }) {
  const router = useRouter();
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<PortalError | null>(null);
  const [networkError, setNetworkError] = useState("");
  const [pending, startTransition] = useTransition();
  const [emailFocused, setEmailFocused] = useState(false);
  const listingHref = `/o/${encodeURIComponent(listing.slug)}`;
  const emailError = error?.details.email;
  const consentError = error?.details.consent;

  useEffect(() => {
    if (!error || pending) return;
    const field = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    field?.focus();
    field?.scrollIntoView({ block: "center", behavior: "instant" });
  }, [error, pending]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError(null);
    setNetworkError("");
    startTransition(async () => {
      try {
        const result = await createReservationAction({ slug: listing.slug, start: quote.start, slots: quote.slots, email, consent, idempotencyKey });
        if ("error" in result) {
          setError(result);
          if (result.error === "slot_taken") router.refresh();
        } else {
          router.push(result.paymentUrl);
        }
      } catch {
        setNetworkError("Nie udało się połączyć. Spróbuj ponownie — zachowaliśmy wpisane dane.");
      }
    });
  }

  if (error?.error === "slot_taken") return <BookingUnavailable listing={listing} error={error} alternatives={[]} />;

  return (
    <PortalShell header={<AppBar title="Podsumowanie" backHref={listingHref} />} footer={
      <StickyCta className={emailFocused ? "static" : undefined} hint={`Termin trzymamy ${listing.holdMinutes} minut od przejścia do płatności.`}>
        <Button type="submit" form={`${id}-form`} disabled={pending} className={CTA_CLASS}>
          {pending ? "Rezerwujemy…" : `Rezerwuj i zapłać · ${formatPrice(quote.priceGrosze / 100)}`}
        </Button>
      </StickyCta>
    }>
      <BookingSummaryCard listing={listing} quote={quote} />
      <form ref={formRef} id={`${id}-form`} noValidate onSubmit={submit} aria-label="Dane do rezerwacji" aria-busy={pending} className="flex flex-col gap-5">
        <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
        {(networkError || (error && !emailError && !consentError)) && (
          <div role="alert" className="rounded-xl border border-state-conflict/40 bg-state-conflict/10 p-4 text-sm">
            <p>{networkError || error?.message}</p>
            {error && <Link href={listingHref} prefetch={false} className="mt-2 inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Wybierz inny termin</Link>}
          </div>
        )}
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-email`} className="text-base font-semibold">E-mail</Label>
          <Input
            id={`${id}-email`} name="email" required type="email" inputMode="email" autoComplete="email" maxLength={254}
            placeholder="np. ania@example.com" value={email} onChange={(event) => setEmail(event.target.value)} disabled={pending}
            onFocus={() => setEmailFocused(true)} onBlur={() => setEmailFocused(false)}
            aria-invalid={Boolean(emailError)} aria-describedby={`${id}-email-hint${emailError ? ` ${id}-email-error` : ""}`}
            className="h-13 scroll-mt-24 rounded-[var(--radius)] px-4 text-base"
          />
          <p id={`${id}-email-hint`} className="text-sm text-muted-foreground">E-mail do obsługi rezerwacji. Konto nie jest potrzebne.</p>
          {emailError && <p id={`${id}-email-error`} role="alert" className="text-sm text-destructive">{emailError}</p>}
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex min-h-11 items-start gap-3">
            <Checkbox
              id={`${id}-consent`} name="consent" required checked={consent} onCheckedChange={(checked) => setConsent(checked === true)} disabled={pending}
              aria-invalid={Boolean(consentError)} aria-describedby={consentError ? `${id}-consent-error` : undefined}
              className="mt-0.5 size-6 after:-inset-2.5"
            />
            <div className="min-w-0 leading-6">
              <Label htmlFor={`${id}-consent`} className="inline cursor-pointer text-base font-normal">Akceptuję </Label>
              <Link href={`${listingHref}#regulamin`} target="_blank" className="rounded-sm font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">regulamin obiektu<span className="sr-only"> (nowa karta)</span></Link>
              <Label htmlFor={`${id}-consent`} className="inline cursor-pointer text-base font-normal"> i zasady anulowania.</Label>
            </div>
          </div>
          {consentError && <p id={`${id}-consent-error`} role="alert" className="text-sm text-destructive">{consentError}</p>}
        </div>
        <p className="text-sm text-muted-foreground">MOSiR Lublin używa adresu e-mail do obsługi tej rezerwacji.</p>
      </form>
      <p className="flex items-start gap-2 text-sm text-muted-foreground"><ShieldCheck className="mt-0.5 size-5 shrink-0 text-state-ok" aria-hidden />Po rezerwacji przejdziesz do płatności. PIN otrzymasz po jej potwierdzeniu.</p>
    </PortalShell>
  );
}
