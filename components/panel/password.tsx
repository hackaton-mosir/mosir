"use client";
import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { command, PanelApiError } from "./api";
import { PanelFrame } from "./shared";

export function PasswordScreen({ token }: { token?: string }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [sent, setSent] = useState(false);
  return <PanelFrame login><form className="mx-auto grid max-w-sm gap-5 py-8" aria-busy={busy} onSubmit={async event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (token && data.get("password") !== data.get("confirm")) { setError("Hasła muszą być takie same."); return; }
    setBusy(true); setError("");
    try {
      await command(token ? "/panel/password" : "/panel/password/reset-request", "POST", token ? { token, password: data.get("password") } : { email: data.get("email") });
      if (token) window.location.replace("/panel");
      else setSent(true);
    } catch (e) {
      setError(e instanceof PanelApiError ? e.status === 404 ? "Link wygasł lub został już użyty. Poproś o nowy link." : Object.values(e.fieldErrors).flat().join(" ") || e.message : "Nie udało się połączyć. Spróbuj ponownie.");
    } finally { setBusy(false); }
  }}>
    <h1 className="mk-heading text-3xl">{token ? "Ustaw hasło do panelu" : "Nie pamiętasz hasła?"}</h1>
    <p className="text-sm text-muted-foreground">{token ? "Wybierz hasło o długości co najmniej 12 znaków. Po zapisaniu zalogujemy Cię do panelu." : "Podaj e-mail używany do logowania. Wyślemy link ważny przez godzinę."}</p>
    {sent ? <p role="status">Jeśli konto jest aktywne, otrzymasz wiadomość z linkiem do zmiany hasła.</p> : <>
      {token ? <>
        <div className="grid gap-2"><Label htmlFor="new-password">Nowe hasło</Label><Input id="new-password" name="password" type="password" autoComplete="new-password" minLength={12} maxLength={256} required disabled={busy} /></div>
        <div className="grid gap-2"><Label htmlFor="confirm-password">Powtórz hasło</Label><Input id="confirm-password" name="confirm" type="password" autoComplete="new-password" minLength={12} maxLength={256} required disabled={busy} /></div>
      </> : <div className="grid gap-2"><Label htmlFor="reset-email">E-mail</Label><Input id="reset-email" name="email" type="email" autoComplete="email" maxLength={254} required disabled={busy} /></div>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button disabled={busy}>{busy ? "Zapisywanie…" : token ? "Ustaw hasło i zaloguj" : "Wyślij link"}</Button>
    </>}
    {token && <Link href="/panel/logowanie/reset" className="text-sm underline">Poproś o nowy link</Link>}
    <Link href="/panel/logowanie" className="text-sm underline">Wróć do logowania</Link>
  </form></PanelFrame>;
}
