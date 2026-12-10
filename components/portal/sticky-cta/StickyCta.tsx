import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface StickyCtaProps {
  readonly children: ReactNode;
  readonly hint?: ReactNode;
  readonly className?: string;
}

/** Remains in document flow so the last field/row can scroll above the action. */
export function StickyCta({ children, hint, className }: StickyCtaProps) {
  return (
    <div className={cn("sticky bottom-0 z-20 mt-auto border-t border-border bg-background/95 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-md", className)}>
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-2 [&>button]:min-h-14 [&>a]:min-h-14">
        {hint && <div className="text-center text-sm text-muted-foreground">{hint}</div>}
        {children}
      </div>
    </div>
  );
}
