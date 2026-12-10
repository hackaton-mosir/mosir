"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { HoldCountdown } from "@/components/portal/hold-countdown/HoldCountdown";
export function ReservationCountdown({ expiresAt, serverNow, totalSeconds }: {
  readonly expiresAt: string; readonly serverNow: string; readonly totalSeconds: number;
}) {
  const router = useRouter();
  useEffect(() => {
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, 2000);
    const refresh = () => router.refresh();
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [expiresAt, serverNow, router]);
  const secondsLeft = Math.max(0, Math.ceil((Date.parse(expiresAt) - Date.parse(serverNow)) / 1000));
  // HoldCountdown translates a remaining duration to the browser's clock in its effect.
  return <HoldCountdown serverNow={serverNow} expiresAt={expiresAt} secondsLeft={secondsLeft} totalSeconds={totalSeconds} onExpire={() => router.refresh()} />;
}
