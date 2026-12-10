"use client";

import { useState } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { validateHoldMinutes } from "@/lib/mock/settings";
import { FieldError } from "./FieldError";

/** duration — czas na płatność (hold). */
export function HoldDurationForm() {
  const [value, setValue] = useState("15");
  const error = validateHoldMinutes(Number(value));
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="hold-minutes" className="text-base font-semibold">Czas na płatność</Label>
      <span className="flex items-center gap-2">
        <Input id="hold-minutes" inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} aria-invalid={!!error} aria-describedby="hold-hint" className="h-12 w-24 text-center text-lg" />
        <span>minut</span>
      </span>
      <p id="hold-hint" className="text-sm text-muted-foreground">Tyle termin czeka zablokowany, zanim wróci do puli.</p>
      {error && <FieldError id="hold-error">{error}</FieldError>}
    </div>
  );
}
