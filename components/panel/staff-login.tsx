"use client";
import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { sanitizeNext } from "@/lib/auth-next";
import { PanelFrame } from "./shared";

export function StaffLoginForm() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return <form className="mx-auto grid max-w-sm gap-5 py-8" onSubmit={async (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const next = sanitizeNext(new URLSearchParams(window.location.search).get("next"));
      const response = await fetch("/api/v1/panel/login", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: data.get("email"), password: data.get("password"), next }) });
      if (!response.ok) {
        setError(response.status === 401 ? "Nieprawidłowy e-mail lub hasło." : response.status === 429
          ? "Zbyt wiele prób. Spróbuj ponownie za minutę." : "Logowanie nie powiodło się. Spróbuj ponownie.");
        setBusy(false);
        return;
      }
      // Reload discards the previous account's client cache after the server sets the cookie.
      window.location.replace(next);
    } catch {
      setError("Nie udało się połączyć. Spróbuj ponownie.");
      setBusy(false);
    }
  }} aria-busy={busy}>
    <h1 className="text-2xl font-bold">Logowanie pracownika</h1>
    <div className="grid gap-2"><Label htmlFor="staff-email">E-mail</Label><Input id="staff-email" name="email" type="email" autoComplete="username" maxLength={254} required disabled={busy} /></div>
    <div className="grid gap-2"><Label htmlFor="staff-password">Hasło</Label><Input id="staff-password" name="password" type="password" autoComplete="current-password" maxLength={256} required disabled={busy} /></div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <Button disabled={busy}>{busy ? "Logowanie…" : "Zaloguj się"}</Button>
    <Link href="/panel/logowanie/reset" className="text-sm underline">Nie pamiętasz hasła?</Link>
  </form>;
}
export function StaffLogin() { return <PanelFrame login><StaffLoginForm /></PanelFrame>; }
