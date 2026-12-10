import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface PortalShellProps {
  readonly children: ReactNode;
  readonly header?: ReactNode;
  readonly footer?: ReactNode;
  readonly className?: string;
}

/** Full viewport shell; one content column, 16px gutters, no phone frame. */
export function PortalShell({ children, header, footer, className }: PortalShellProps) {
  return (
    <div className="flex min-h-dvh min-w-0 flex-1 flex-col bg-background text-foreground">
      {header}
      <main className={cn("mx-auto flex w-full min-w-0 max-w-3xl flex-1 flex-col gap-6 px-4 py-6", className)}>
        {children}
      </main>
      {footer}
    </div>
  );
}
