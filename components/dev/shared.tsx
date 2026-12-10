"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { formatDay, formatTime, formatWeekdayLong, warsawParts } from "@/lib/format";
import { devApi } from "./api";
import { useDevQuery } from "./hooks";

export function DevPage({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8 sm:px-8">
    <nav aria-label="Narzędzia demo" className="flex flex-wrap gap-2 border-b pb-4">
      {[["/dev", "Konsola"], ["/dev/symulator", "Symulator"], ["/dev/poczta", "Poczta"], ["/dev/stan", "Stan silnika"], ["/dyspozytor", "Dyspozytor"], ["/panel", "Panel"], ["/", "Portal"]].map(([href, label]) =>
        <Button key={href} asChild variant="outline" className="min-h-11"><Link href={href}>{label}</Link></Button>)}
    </nav>
    <header className="space-y-2">
      <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">Sport po dzwonku / narzędzia demo</p>
      <h1 className="font-heading text-3xl font-extrabold tracking-tight">{title}</h1>
      <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>
    </header>
    {children}
  </main>;
}

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return <section className="min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-6">
    <h2 className="font-heading text-xl font-bold tracking-tight">{title}</h2>
    {children}
  </section>;
}

export function ErrorNotice({ error, retry }: { error?: string; retry?: () => void }) {
  if (!error) return null;
  return <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
    <span>{error}</span>
    {retry && <Button variant="outline" className="min-h-11" onClick={retry}>Spróbuj ponownie</Button>}
  </div>;
}

export function ActionNotice({ action }: { action: { busy: boolean; message?: string; error?: string } }) {
  return <div aria-live="polite" className="space-y-2">
    {action.busy && <p className="text-sm text-muted-foreground">Wykonywanie operacji…</p>}
    {action.message && <p className="rounded-lg bg-state-ok/10 p-3 text-sm text-state-ok">{action.message}</p>}
    <ErrorNotice error={action.error} />
  </div>;
}

export function ClockReadout({ now }: { now?: string }) {
  return <div className="space-y-1">
    <p className="text-xs text-muted-foreground">Zegar biznesowy · Europe/Warsaw</p>
    {now ? <><p className="font-mono text-4xl font-semibold tabular-nums">{formatTime(now)}</p>
      <p className="text-sm">{formatWeekdayLong(now)}, {formatDay(now).split(" ").slice(1).join(" ")} {warsawParts(now).year}</p></>
      : <p className="text-sm text-muted-foreground">Oczekiwanie na zegar…</p>}
  </div>;
}

export function BusinessClock() {
  const clock = useDevQuery(devApi.clock);
  return <section className="space-y-3 rounded-xl bg-muted p-4">
    <ClockReadout now={clock.data?.now} />
    <ErrorNotice error={clock.error} retry={clock.reload} />
  </section>;
}

export function Timestamp({ value }: { value: string }) {
  return <time dateTime={value}>{formatDay(value)}, {formatTime(value)}</time>;
}
