"use client";

import { useEffect, useEffectEvent, useState } from "react";

import { countdownDeadline } from "@/lib/portal/core";
import { Progress } from "@/components/ui/progress";
import { formatCountdown } from "@/lib/format";

const TICK_MS = 1000;

export interface HoldCountdownProps {
  readonly secondsLeft: number;
  readonly totalSeconds: number;
  readonly deadline?: number;
  readonly serverNow?: string;
  readonly expiresAt?: string;
  readonly onExpire: () => void;
}

/** Licznik holda: mm:ss + pasek postępu. Użyj deadline (Unix ms) dla rzeczywistego czasu wygaśnięcia. */
export function HoldCountdown({ secondsLeft, totalSeconds, deadline, serverNow, expiresAt, onExpire }: HoldCountdownProps) {
  const [left, setLeft] = useState(secondsLeft);

  const expire = useEffectEvent(onExpire);

  useEffect(() => {
    const effectiveDeadline = serverNow && expiresAt ? countdownDeadline(expiresAt, serverNow, Date.now()) : deadline ?? Date.now() + secondsLeft * TICK_MS;
    const id = setInterval(() => {
      const remaining = Math.max(0, Math.min(totalSeconds, Math.ceil((effectiveDeadline - Date.now()) / TICK_MS)));
      setLeft(remaining);
      if (remaining === 0) {
        clearInterval(id);
        expire();
      }
    }, TICK_MS);
    return () => clearInterval(id);
  }, [deadline, serverNow, expiresAt, secondsLeft, totalSeconds]);

  return (
    <div className="flex flex-col items-center gap-3">
      <span className="text-sm font-medium text-muted-foreground">Termin trzymamy jeszcze</span>
      <span className="font-mono text-6xl leading-none font-bold tracking-tight text-state-hold tabular-nums" role="timer" aria-live="off">
        {formatCountdown(left)}
      </span>
      <Progress
        value={(left / totalSeconds) * 100}
        aria-label="Pozostały czas na płatność"
        className="h-2 bg-state-hold/15 [&>[data-slot=progress-indicator]]:bg-state-hold"
      />
    </div>
  );
}
