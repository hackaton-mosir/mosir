import { ViewTransition, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface PortalShellProps {
  readonly tabPage?: boolean;
  readonly children: ReactNode;
  readonly header?: ReactNode;
  readonly footer?: ReactNode;
  readonly className?: string;
}

/** Full viewport shell; one content column, 16px gutters, no phone frame. */
export function PortalShell({ children, header, footer, className, tabPage }: PortalShellProps) {
  const main = (
    <main className={cn("mx-auto flex w-full min-w-0 max-w-3xl flex-1 flex-col gap-6 px-4 py-6", className)}>
      {children}
    </main>
  );

  return (
    <div className={cn("flex min-w-0 flex-1 flex-col bg-background text-foreground", !tabPage && "min-h-dvh")}>
      {header}
      {tabPage ? main : <ViewTransition name="portal-content" share="portal-page" default="none">{main}</ViewTransition>}
      {footer}
    </div>
  );
}
