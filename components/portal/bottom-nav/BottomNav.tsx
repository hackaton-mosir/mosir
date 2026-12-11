"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Compass, Map as MapIcon, Search, Ticket } from "lucide-react";

import { cn } from "@/lib/utils";
import { countExploreClick } from "@/components/portal/pink-theme";

const ITEMS = [
  { href: "/", label: "Odkrywaj", Icon: Compass },
  { href: "/szukaj", label: "Szukaj", Icon: Search },
  { href: "/mapa", label: "Mapa", Icon: MapIcon },
  { href: "/moje-rezerwacje", label: "Rezerwacje", Icon: Ticket },
] as const;

/** In normal flow: reserves its full height, including the safe area. */
export function BottomNav() {
  return <Suspense fallback={<NavLinks pathname="" />}><CurrentNav /></Suspense>;
}

function CurrentNav() {
  return <NavLinks pathname={usePathname()} />;
}

function NavLinks({ pathname }: { pathname: string }) {
  return (
    <nav aria-label="Nawigacja główna" className="sticky bottom-0 z-20 mt-auto h-(--portal-nav-height) shrink-0 lg:hidden border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md">
      <div className="mx-auto grid w-full max-w-3xl grid-cols-4">
        {ITEMS.map(({ href, label, Icon }) => {
          const active = pathname === href || (href === "/moje-rezerwacje" && pathname.startsWith("/r/"));
          return (
            <Link key={href} href={href} aria-current={active ? "page" : undefined}
              onNavigate={href === "/" ? countExploreClick : undefined}
              className={cn("flex h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-ring", active ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
              <Icon className={cn("size-6", active && "stroke-[2.5]")} aria-hidden />
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
