"use client";

import { useRouter } from "next/navigation";
import { HoldCountdown } from "@/components/portal/hold-countdown/HoldCountdown";

export function ReservationCountdown({ expiresAt, secondsLeft, totalSeconds }: {
  readonly expiresAt: string;
  readonly secondsLeft: number;
  readonly totalSeconds: number;
}) {
  const router = useRouter();
  return <div className="motion-reduce:[&_[data-slot=progress-indicator]]:transition-none">
    <HoldCountdown secondsLeft={secondsLeft} totalSeconds={totalSeconds} deadline={Date.parse(expiresAt)} onExpire={() => router.refresh()} />
  </div>;
}
