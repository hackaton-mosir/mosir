import Link from "next/link";
import type { ReactNode } from "react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { screenHref, type ScreenSlug, type Variant } from "../variant";

const TABS = [
  { screen: "panel-pulpit", label: "Pulpit" },
  { screen: "panel-ustawienia", label: "Ustawienia" },
  { screen: "panel-rezerwacje", label: "Rezerwacje" },
  { screen: "symulator", label: "Symulator" },
] as const satisfies readonly { screen: ScreenSlug; label: string }[];

interface PanelShellProps {
  readonly variant: Variant;
  readonly active: ScreenSlug;
  readonly title: string;
  readonly subtitle?: string;
  readonly children: ReactNode;
}

/** Rama panelu CMS: nagłówek operatora + przewijane zakładki sekcji. */
export function PanelShell({ variant, active, title, subtitle, children }: PanelShellProps) {
  return (
    <main className="flex min-h-full flex-col">
      <header className="sticky top-0 z-20 bg-background/95 backdrop-blur-md">
        <div className="flex items-center gap-3 px-4 pt-4">
          <div className="flex flex-1 flex-col">
            <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Panel operatora · MOSiR</span>
            <h1 className="mk-heading text-2xl">{title}</h1>
          </div>
          <Avatar className="size-11">
            <AvatarFallback className="bg-primary font-semibold text-primary-foreground">MK</AvatarFallback>
          </Avatar>
        </div>
        {subtitle && <p className="px-4 pt-1 text-sm text-muted-foreground">{subtitle}</p>}
        <nav aria-label="Sekcje panelu" className="mk-scroll-x mt-3 flex gap-1 overflow-x-auto border-b border-border px-2">
          {TABS.map((tab) => (
            <Link
              key={tab.screen}
              href={screenHref(variant, tab.screen)}
              aria-current={tab.screen === active ? "page" : undefined}
              className={cn(
                "relative flex h-12 shrink-0 items-center px-3 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-ring",
                tab.screen === active
                  ? "text-foreground after:absolute after:inset-x-2 after:bottom-0 after:h-[3px] after:rounded-full after:bg-primary"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.label}
            </Link>
          ))}
        </nav>
      </header>
      {children}
    </main>
  );
}
