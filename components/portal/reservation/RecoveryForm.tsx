"use client";

import { useState, type FormEvent } from "react";
import { Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CTA_CLASS } from "@/components/portal/ui";

export function RecoveryForm() {
  const [submitted, setSubmitted] = useState(false);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
  }
  return <div className="flex flex-col gap-6">
    <p className="text-muted-foreground">Nie potrzebujesz konta. Podaj e-mail użyty przy rezerwacji, aby odzyskać linki do biletów.</p>
    <form onSubmit={submit} className="flex flex-col gap-3">
      <Label htmlFor="recovery-email" className="text-base font-semibold">E-mail</Label>
      <Input id="recovery-email" name="email" type="email" required maxLength={254} autoComplete="email" placeholder="ty@przyklad.pl" aria-describedby="recovery-note" className="h-14 min-w-0 text-base" />
      <Button type="submit" className={CTA_CLASS}><Mail className="size-5" aria-hidden /> Wyślij linki</Button>
      <p id="recovery-note" className="text-sm text-muted-foreground">Wersja demonstracyjna: nie wysyłamy wiadomości e-mail.</p>
    </form>
    <div role="status" aria-live="polite">{submitted && <p className="rounded-xl bg-secondary p-4">Jeśli mamy rezerwacje na ten adres, wyślemy linki do biletów. W tej wersji wysyłka jest wyłączona.</p>}</div>
  </div>;
}
