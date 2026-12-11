"use client";

import { useState, type FormEvent } from "react";
import { Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CTA_CLASS } from "@/components/portal/ui";

export function RecoveryForm() {
  const [state, setState] = useState<"idle" | "sending" | "success" | "error">("idle");
  const [message, setMessage] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state === "sending") return;
    const email = String(new FormData(event.currentTarget).get("email") ?? "");
    setState("sending");
    setMessage("");
    try {
      const response = await fetch("/api/v1/my-reservations", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }),
      });
      if (!response.ok) {
        setMessage(response.status === 429 ? "Zbyt wiele prób. Spróbuj ponownie później." : "Nie udało się wysłać prośby. Spróbuj ponownie.");
        setState("error");
        return;
      }
      setState("success");
    } catch {
      setMessage("Nie udało się połączyć. Sprawdź połączenie i spróbuj ponownie.");
      setState("error");
    }
  }
  return <div className="flex flex-col gap-6">
    <p className="text-muted-foreground">Nie potrzebujesz konta. Podaj e-mail użyty przy rezerwacji, aby odzyskać linki do biletów.</p>
    <form onSubmit={submit} aria-busy={state === "sending"} className="flex flex-col gap-3">
      <Label htmlFor="recovery-email" className="text-base font-semibold">E-mail</Label>
      <Input id="recovery-email" name="email" type="email" required maxLength={254} autoComplete="email" placeholder="ty@przyklad.pl" aria-describedby="recovery-note" className="h-14 min-w-0 text-base" />
      <Button type="submit" disabled={state === "sending"} className={CTA_CLASS}><Mail className="size-5" aria-hidden /> {state === "sending" ? "Wysyłanie…" : "Wyślij linki"}</Button>
      <p id="recovery-note" className="text-sm text-muted-foreground">Linki obejmują przyszłe rezerwacje i te zakończone w ostatnich 30 dniach.</p>
    </form>
    {state === "error" && <p role="alert" className="text-destructive">{message}</p>}
    <div role="status" aria-live="polite">{state === "success" && <p className="rounded-xl bg-secondary p-4">Jeśli mamy rezerwacje na ten adres, wyślemy linki do zarządzania rezerwacjami.</p>}</div>
  </div>;
}
