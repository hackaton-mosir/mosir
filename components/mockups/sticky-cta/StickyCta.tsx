import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

interface StickyCtaProps {
  readonly children: ReactNode;
  readonly hint?: ReactNode;
  readonly className?: string;
}

/** Przyklejony dolny pasek z głównym CTA — jedna ręka, kciuk. */
export function StickyCta({ children, hint, className }: StickyCtaProps) {
  return (
    <div
      className={cn(
        "sticky bottom-0 z-20 mt-auto flex flex-col gap-2 border-t border-border bg-background/95 px-4 pt-3 pb-5 backdrop-blur-md",
        className,
      )}
    >
      {hint && <div className="text-center text-sm text-muted-foreground">{hint}</div>}
      {children}
    </div>
  );
}
