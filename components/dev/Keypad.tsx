"use client";

import { PIN_LENGTH, PIN_PATTERN } from "@/src/contracts/access";
import { Delete } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function Keypad({ id, disabled, onSubmit }: { id: string; disabled: boolean; onSubmit: (pin: string) => Promise<void> }) {
  const [pin, setPin] = useState("");
  return <form className="mx-auto w-full max-w-xs space-y-3" onSubmit={(event) => {
    event.preventDefault();
    if (PIN_PATTERN.test(pin)) { void onSubmit(pin); setPin(""); }
  }}>
    <Label htmlFor={`pin-${id}`}>Kod dostępu · {PIN_LENGTH.min}–{PIN_LENGTH.max} cyfr</Label>
    <Input id={`pin-${id}`} className="h-14 text-center font-mono text-2xl tracking-[.3em] md:text-2xl" type="text" inputMode="numeric" autoComplete="off" pattern={PIN_PATTERN.source} minLength={PIN_LENGTH.min} maxLength={PIN_LENGTH.max} required value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, PIN_LENGTH.max))} disabled={disabled} />
    <div className="grid grid-cols-3 gap-2" role="group" aria-label="Klawiatura PIN">
      {"123456789".split("").map((digit) => <Button type="button" variant="secondary" className="h-12 text-lg" key={digit} disabled={disabled || pin.length === PIN_LENGTH.max} onClick={() => setPin(pin + digit)}>{digit}</Button>)}
      <Button type="button" variant="ghost" className="h-12" disabled={disabled || !pin} aria-label="Usuń cyfrę" onClick={() => setPin(pin.slice(0, -1))}><Delete aria-hidden /></Button>
      <Button type="button" variant="secondary" className="h-12 text-lg" disabled={disabled || pin.length === PIN_LENGTH.max} onClick={() => setPin(pin + "0")}>0</Button>
      <Button className="h-12" disabled={disabled || !PIN_PATTERN.test(pin)}>Otwórz</Button>
    </div>
  </form>;
}
