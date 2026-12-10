"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId } from "react";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { HOLD_SECONDS_TOTAL } from "@/lib/mock/reservations";

export function ContactForm({ id, rulesHref, nextHref }: { id: string; rulesHref: string; nextHref: string }) {
  const emailId = useId();
  const agreementId = useId();
  const router = useRouter();

  return (
    <form id={id} className="flex flex-col gap-5" aria-label="Dane do rezerwacji" onSubmit={(event) => {
      event.preventDefault();
      const gateway = new URL(nextHref, window.location.origin);
      gateway.searchParams.set("wygasa", String(Date.now() + HOLD_SECONDS_TOTAL * 1000));
      router.push(gateway.pathname + gateway.search);
    }}>
      <div className="flex flex-col gap-2">
        <Label htmlFor={emailId} className="text-base font-semibold">E-mail</Label>
        <Input id={emailId} required type="email" inputMode="email" autoComplete="email" defaultValue="ania.kowalska@example.com" className="h-13 rounded-[var(--radius)] px-4 text-base" aria-describedby={`${emailId}-hint`} />
        <p id={`${emailId}-hint`} className="text-sm text-muted-foreground">Wyślemy tu bilet z PIN-em. Konto nie jest potrzebne.</p>
      </div>
      <div className="flex min-h-11 items-start gap-3 text-base">
        <Checkbox id={agreementId} required defaultChecked className="mt-0.5 size-5" />
        <span>
          <label htmlFor={agreementId}>Akceptuję </label>
          <Link href={rulesHref} className="font-semibold underline underline-offset-4">regulamin obiektu</Link>
          <label htmlFor={agreementId}> i zasady anulowania.</label>
        </span>
      </div>
      <p className="text-xs text-muted-foreground">MOSiR Lublin używa adresu e-mail do obsługi tej rezerwacji.</p>
    </form>
  );
}
