"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { command } from "./api";
import { PanelFrame } from "./shared";

export function StaffLogin() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return <PanelFrame login><form className="mx-auto grid max-w-sm gap-5 py-12" onSubmit={async (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    try {
      await command("/panel/login", "POST", { email: data.get("email"), password: data.get("password") });
      window.location.replace("/panel");
    } catch {
      setError("Logowanie nie powiodło się. Sprawdź dane i spróbuj ponownie.");
      setBusy(false);
    }
  }}>
    <h1 className="text-2xl font-bold">Logowanie pracownika</h1>
    <label>E-mail<input className="block w-full rounded border p-2" name="email" type="email" autoComplete="username" required /></label>
    <label>Hasło<input className="block w-full rounded border p-2" name="password" type="password" autoComplete="current-password" required /></label>
    {error && <p role="alert">{error}</p>}
    <Button disabled={busy}>Zaloguj się</Button>
  </form></PanelFrame>;
}
