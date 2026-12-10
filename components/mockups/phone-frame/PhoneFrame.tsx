"use client";

import { useState, type ReactNode } from "react";

import { Toaster } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";
import { PortalContainerProvider } from "@/lib/portal-container";
import type { Variant } from "../variant";

interface PhoneFrameProps {
  readonly variant: Variant;
  readonly children: ReactNode;
  readonly label?: string;
  readonly className?: string;
}

/**
 * Ramka telefonu 390×844 na desktopie, pełny ekran na telefonie.
 * Ekran ma `transform`, więc elementy `fixed` (arkusze, toasty) pozycjonują się
 * względem niego — a portale trafiają do kontenera w ekranie.
 */
export function PhoneFrame({ variant, children, label, className }: PhoneFrameProps) {
  const [container, setContainer] = useState<HTMLDivElement | null>(null);

  return (
    <div className={cn(variant === "night" && "dark", "w-full sm:w-auto sm:p-2", className)}>
      <div
        data-mk-variant={variant}
        aria-label={label}
        role={label ? "region" : undefined}
        className="relative isolate h-dvh w-full overflow-hidden [transform:translateZ(0)] sm:h-[844px] sm:w-[390px] sm:rounded-[44px] sm:shadow-2xl sm:ring-[10px] sm:ring-neutral-900"
      >
        <PortalContainerProvider value={container}>
          <div className="h-full overflow-x-hidden overflow-y-auto overscroll-contain">{children}</div>
        </PortalContainerProvider>
        <div ref={setContainer} />
        <Toaster position="top-center" theme={variant === "night" ? "dark" : "light"} />
      </div>
    </div>
  );
}
