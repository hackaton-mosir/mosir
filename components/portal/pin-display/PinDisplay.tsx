"use client";

import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";

export interface PinDisplayProps {
  readonly pin: string;
  readonly validity: string;
}

/** Duży PIN tylko do odczytu (InputOTP readOnly) + okno ważności. */
export function PinDisplay({ pin, validity }: PinDisplayProps) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-[var(--radius)] bg-secondary px-4 py-5">
      <span className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">PIN do bramy i zaplecza</span>
      <InputOTP maxLength={pin.length} value={pin} readOnly aria-label={`PIN: ${pin.split("").join(" ")}`}>
        <InputOTPGroup className="gap-1 sm:gap-2">
          {pin.split("").map((_, i) => (
            <InputOTPSlot
              key={i}
              index={i}
              className="h-18 w-[clamp(1.75rem,8vw,3.75rem)] rounded-[var(--radius)]! border-2! border-primary bg-background font-mono text-4xl font-bold text-foreground dark:bg-background"
            />
          ))}
        </InputOTPGroup>
      </InputOTP>
      <span className="text-sm font-medium">{validity}</span>
    </div>
  );
}
