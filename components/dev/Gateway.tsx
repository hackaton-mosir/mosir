"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, CreditCard, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatAmount, formatCountdown } from "@/lib/format";
import { devApi } from "./api";
import { useDevAction, useDevQuery } from "./hooks";
import { remainingSeconds, safeReturnPath } from "./logic";
import { ActionNotice, ErrorNotice } from "./shared";

const STATUS = { pending: "Oczekiwanie na płatność", paid: "Płatność przyjęta", failed: "Płatność odrzucona", expired: "Sesja wygasła" } as const;

export function Gateway({ sessionId }: { sessionId: string }) {
  const load = useCallback((signal?: AbortSignal) => devApi.gatewaySession(sessionId, signal), [sessionId]);
  const query = useDevQuery(load);
  const action = useDevAction();
  const [wallNow, setWallNow] = useState(0);
  const [abandoned, setAbandoned] = useState(false);
  const session = query.data?.session;

  useEffect(() => {
    const timer = setInterval(() => setWallNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);

  const seconds = query.data ? remainingSeconds(query.data.session.expiresAt, query.data.serverNow, query.receivedAt, Math.max(wallNow, query.receivedAt)) : 0;
  const payOrFail = (type: "pay" | "fail") => action.run(async () => {
    if (!session) return;
    const returnPath = safeReturnPath(session.returnUrl, window.location.origin);
    await devApi.gatewayAction(sessionId, type);
    window.location.assign(returnPath);
    return "Powrót do rezerwacji…";
  });
  const returnToBooking = () => action.run(async () => {
    if (session) window.location.assign(safeReturnPath(session.returnUrl, window.location.origin));
  });

  return <main className="min-h-screen bg-muted px-4 py-6 sm:py-12">
    <div className="mx-auto max-w-md space-y-5">
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 font-heading text-lg font-extrabold"><span className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground"><CreditCard aria-hidden className="size-5" /></span>Przelew demo</div>
        <span className="rounded-full border bg-background px-3 py-1 text-xs font-medium">Tryb testowy</span>
      </header>
      <section className="space-y-6 rounded-2xl border bg-card p-5 shadow-sm sm:p-8">
        <div className="space-y-2"><p className="text-xs font-medium text-muted-foreground">Płatność dla MOSiR Lublin</p><h1 className="font-heading text-2xl font-extrabold tracking-tight">Opłać rezerwację</h1></div>
        <p className="rounded-lg bg-state-hold/10 p-3 text-xs leading-relaxed text-state-hold">Bramka demonstracyjna. Przyciski symulują płatność — nie pobieramy pieniędzy.</p>
        <ErrorNotice error={query.error} retry={query.reload} />
        {query.loading && <p role="status" className="py-8 text-center text-sm text-muted-foreground">Pobieranie sesji płatności…</p>}
        {session && <>
          <div className="space-y-2 border-b pb-5"><p className="break-words text-sm text-muted-foreground">{session.description}</p><p className="font-heading text-4xl font-extrabold tracking-tight">{formatAmount(session.amount)}</p><p className={`text-sm font-medium ${session.status === "paid" ? "text-state-ok" : session.status === "pending" ? "text-state-hold" : "text-state-conflict"}`}>{STATUS[session.status]}</p></div>
          {session.status === "pending" ? <>
            <div className="flex items-center justify-between gap-3 rounded-xl bg-muted p-4">
              <p className="max-w-40 text-sm text-muted-foreground">Czas na dokończenie płatności</p><output aria-label="Pozostały czas" className="font-mono text-3xl font-semibold tabular-nums">{formatCountdown(seconds)}</output>
            </div>
            {seconds === 0 && <p className="text-xs text-state-hold">Czas minął. Sprawdzamy status sesji na serwerze…</p>}
            <div className="space-y-3">
              <Button className="h-14 w-full text-base font-semibold" disabled={action.busy || abandoned || !!query.error} onClick={() => void payOrFail("pay")}>Zapłać (BLIK)</Button>
              <Button variant="outline" className="h-12 w-full" disabled={action.busy || abandoned || !!query.error} onClick={() => void payOrFail("fail")}>Odrzuć</Button>
              <Button variant="ghost" className="h-11 w-full" disabled={action.busy || abandoned} onClick={() => setAbandoned(true)}>Nic nie rób</Button>
            </div>
            {abandoned && <div role="status" className="space-y-2 rounded-lg border p-3 text-sm"><p>Płatność pozostaje nieopłacona. Zaczekaj lub przewiń zegar o 15 minut w konsoli demo, aby pokazać wygaśnięcie rezerwacji.</p><Button variant="outline" className="min-h-11" onClick={() => setAbandoned(false)}>Wróć do płatności</Button></div>}
          </> : <div className="space-y-3"><p className="text-sm text-muted-foreground">{session.status === "expired" ? "Czas na płatność minął. Sprawdź rezerwację i dostępne terminy." : "Sprawdź aktualny status rezerwacji po powrocie do portalu."}</p><Button className="h-12 w-full" disabled={action.busy} onClick={() => void returnToBooking()}><ArrowLeft aria-hidden />Wróć do rezerwacji</Button></div>}
          <ActionNotice action={action} />
          <details className="border-t pt-4 text-sm"><summary className="min-h-11 cursor-pointer py-3 text-muted-foreground">Narzędzia deweloperskie</summary><div className="space-y-3 pt-2"><p className="break-all font-mono text-xs text-muted-foreground">Sesja: {session.id}</p><Button variant="outline" className="min-h-11 w-full whitespace-normal" disabled={action.busy} onClick={() => void action.run(async () => {
            await devApi.gatewayAction(sessionId, "resend-webhook"); query.reload(); return "Webhook wysłany ponownie. Sprawdź idempotencję w stanie rezerwacji.";
          })}>Wyślij webhook ponownie</Button><Link href="/dev" className="inline-flex min-h-11 items-center underline underline-offset-4">Otwórz konsolę demo</Link></div></details>
        </>}
      </section>
      <p className="flex items-center justify-center gap-2 text-center text-xs text-muted-foreground"><ShieldCheck aria-hidden className="size-4" />Nie wpisuj prawdziwych danych karty ani kodu BLIK.</p>
    </div>
  </main>;
}
