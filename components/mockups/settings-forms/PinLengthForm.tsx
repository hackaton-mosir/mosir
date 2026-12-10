"use client";

import { useState } from "react";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Label } from "@/components/ui/label";
import { validatePinLength } from "@/lib/mock/settings";
import { PIN_LENGTH, pinCombinations } from "@/src/contracts/access";
import { FieldError } from "./FieldError";

const LENGTHS = Array.from({ length: PIN_LENGTH.max - PIN_LENGTH.min + 1 }, (_, i) => PIN_LENGTH.min + i);

/** number — długość PIN-u do zamków obiektu. Ustawia operator; dotyczy nowych rezerwacji. */
export function PinLengthForm() {
  const [value, setValue] = useState<number>(PIN_LENGTH.default);
  const error = validatePinLength(value);
  return (
    <div className="flex flex-col gap-2">
      <Label id="pin-length-label" className="text-base font-semibold">Długość PIN-u</Label>
      <ToggleGroup
        type="single"
        value={String(value)}
        onValueChange={(v) => v && setValue(Number(v))}
        aria-labelledby="pin-length-label"
        aria-describedby="pin-length-hint"
        className="flex-wrap justify-start"
      >
        {LENGTHS.map((n) => (
          <ToggleGroupItem key={n} value={String(n)} className="h-12 min-w-12 text-lg">
            {n}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <p id="pin-length-hint" className="text-sm text-muted-foreground">
        {pinCombinations(value).toLocaleString("pl-PL")} kombinacji. Zamek blokuje klawiaturę po 5 błędnych próbach.
        Zmiana dotyczy nowych rezerwacji, wydane kody działają do końca swojego okna.
      </p>
      {error && <FieldError id="pin-length-error">{error}</FieldError>}
    </div>
  );
}
