"use client";

import { Delete } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function Keypad({ id, disabled, onSubmit }: { id: string; disabled: boolean; onSubmit: (pin: string) => Promise<void> }) {
  const [pin, setPin] = useState("");
  return <form className="mx-auto w-full max-w-xs space-y-3" onSubmit={(event) => {
    event.preventDefault();
    if (/^\d{6}$/.test(pin)) { void onSubmit(pin); setPin(""); }
  }}>
    <Label htmlFor={`pin-${id}`}>Kod dostępu · 6 cyfr</Label>
    <Input id={`pin-${id}`} className="h-14 text-center font-mono text-2xl tracking-[.3em] md:text-2xl" type="text" inputMode="numeric" autoComplete="off" pattern="[0-9]{6}" minLength={6} maxLength={6} required value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 6))} disabled={disabled} />
    <div className="grid grid-cols-3 gap-2" role="group" aria-label="Klawiatura PIN">
      {"123456789".split("").map((digit) => <Button type="button" variant="secondary" className="h-12 text-lg" key={digit} disabled={disabled || pin.length === 6} onClick={() => setPin(pin + digit)}>{digit}</Button>)}
      <Button type="button" variant="ghost" className="h-12" disabled={disabled || !pin} aria-label="Usuń cyfrę" onClick={() => setPin(pin.slice(0, -1))}><Delete aria-hidden /></Button>
      <Button type="button" variant="secondary" className="h-12 text-lg" disabled={disabled || pin.length === 6} onClick={() => setPin(pin + "0")}>0</Button>
      <Button className="h-12" disabled={disabled || pin.length !== 6}>Otwórz</Button>
    </div>
  </form>;
}
