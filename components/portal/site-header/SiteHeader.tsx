"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";
import { countExploreClick } from "@/components/portal/pink-theme";
import { StaffLoginButton } from "@/components/portal/staff-entry/StaffEntry";

const ITEMS = [
  { href: "/", label: "Odkrywaj" },
  { href: "/szukaj", label: "Szukaj" },
  { href: "/mapa", label: "Mapa" },
  { href: "/moje-rezerwacje", label: "Moje rezerwacje" },
] as const;

/** Desktop-only (lg+) top navigation; phones keep the bottom tab bar. */
export function SiteHeader() {
  return <Suspense fallback={<HeaderBar pathname="" />}><CurrentHeader /></Suspense>;
}

function CurrentHeader() {
  return <HeaderBar pathname={usePathname()} />;
}

function HeaderBar({ pathname }: { readonly pathname: string }) {
  return (
    <header className="sticky top-0 z-40 hidden h-(--portal-header-height) shrink-0 border-b border-border bg-background/95 backdrop-blur-md lg:block">
      <div className="mx-auto flex h-full w-full max-w-6xl items-center justify-between gap-8 px-6">
        <Link href="/" className="flex items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
          <span className="flex size-9 items-center justify-center rounded-full bg-primary text-primary-foreground" aria-hidden>
            <BellMark />
          </span>
          <span className="flex flex-col leading-tight">
            <span className="mk-heading text-lg">Sport po dzwonku</span>
            <span className="text-xs text-muted-foreground">MOSiR Lublin · szkolne obiekty po lekcjach</span>
          </span>
        </Link>
        <nav aria-label="Nawigacja główna (desktop)">
          <ul className="flex items-center gap-1">
            {ITEMS.map(({ href, label }) => {
              const active = pathname === href || (href === "/moje-rezerwacje" && pathname.startsWith("/r/")) || (href === "/szukaj" && pathname.startsWith("/o/"));
              return (
                <li key={href}>
                  <Link href={href} aria-current={active ? "page" : undefined}
                    onNavigate={href === "/" ? countExploreClick : undefined}
                    className={cn("inline-flex h-10 items-center rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                      active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary hover:text-foreground")}>
                    {label}
                  </Link>
                </li>
              );
            })}
            <li aria-hidden className="mx-2 h-6 w-px bg-border" />
            <li><StaffLoginButton /></li>
          </ul>
        </nav>
      </div>
    </header>
  );
}

function BellMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15Z" />
      <path d="M10 20a2 2 0 0 0 4 0" />
    </svg>
  );
}
