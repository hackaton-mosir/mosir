"use client";

import { Delete } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";

export function LockKeypad({ onSubmit, disabled }: { onSubmit: (pin: string) => void; disabled: boolean }) {
  const [pin, setPin] = useState("");
  return (
    <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Klawiatura PIN">
      <output className="col-span-3 mb-1 rounded-lg bg-muted py-2 text-center font-mono text-lg tracking-[.45em]" aria-label="Wpisane cyfry">
        {pin.padEnd(4, "–")}
      </output>
      {"123456789".split("").map((digit) => (
        <Button key={digit} variant="secondary" className="h-11 text-base" disabled={disabled || pin.length === 4} onClick={() => setPin(pin + digit)}>
          {digit}
        </Button>
      ))}
      <Button variant="ghost" className="h-11" aria-label="Usuń cyfrę" disabled={!pin || disabled} onClick={() => setPin(pin.slice(0, -1))}><Delete aria-hidden /></Button>
      <Button variant="secondary" className="h-11 text-base" disabled={disabled || pin.length === 4} onClick={() => setPin(pin + "0")}>0</Button>
      <Button className="h-11" disabled={disabled || pin.length !== 4} onClick={() => { onSubmit(pin); setPin(""); }}>Otwórz</Button>
    </div>
  );
}
