"use client";

import { MailCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BottomNav } from "../bottom-nav/BottomNav";
import { CTA_CLASS } from "../ui";
import type { ScreenProps } from "../variant";

const SENT_MESSAGE = "Jeśli masz u nas rezerwacje, wysłaliśmy link na ten adres.";

/** Bez konta: e-mail → link do rezerwacji. Ten sam komunikat niezależnie od wyniku. */
export function MyReservationsScreen({ variant }: ScreenProps) {
  const [isSent, setIsSent] = useState(false);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSent(true);
    toast.success(SENT_MESSAGE);
  };

  return (
    <main className="flex min-h-full flex-col">
      <div className="flex flex-1 flex-col gap-6 px-4 pt-10">
        <h1 className="mk-heading text-[2rem]">Moje rezerwacje</h1>
        <p className="text-muted-foreground">Nie potrzebujesz konta. Podaj e-mail z rezerwacji — wyślemy link do wszystkich biletów.</p>
        <form onSubmit={onSubmit} className="flex flex-col gap-3" noValidate={false}>
          <Label htmlFor="my-email" className="text-base font-semibold">E-mail</Label>
          <Input id="my-email" type="email" required autoComplete="email" placeholder="ty@example.com" defaultValue="ania.kowalska@example.com" className="h-13 rounded-[var(--radius)] px-4 text-base" />
          <Button type="submit" className={CTA_CLASS}>Wyślij link</Button>
        </form>
        {isSent && (
          <div role="status" className="flex items-start gap-3 rounded-[var(--radius)] bg-state-ok/10 p-4">
            <MailCheck className="mt-0.5 size-5 shrink-0 text-state-ok" aria-hidden />
            <span>{SENT_MESSAGE} Sprawdź skrzynkę (także spam).</span>
          </div>
        )}
      </div>
      <BottomNav variant={variant} active="moje-rezerwacje" />
    </main>
  );
}
