import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";

interface AppBarProps {
  readonly title?: string;
  readonly backHref?: string;
  readonly action?: ReactNode;
}

/** Górny pasek: powrót, tytuł, opcjonalna akcja. Przyklejony do góry ekranu. */
export function AppBar({ title, backHref, action }: AppBarProps) {
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-1 bg-background/90 px-2 backdrop-blur-md">
      {backHref ? (
        <Button asChild variant="ghost" size="icon-lg" className="size-11 rounded-full">
          <Link href={backHref} aria-label="Wróć">
            <ChevronLeft className="size-6" />
          </Link>
        </Button>
      ) : (
        <span className="w-2" />
      )}
      {title && <h1 className="mk-heading flex-1 truncate text-lg">{title}</h1>}
      {!title && <span className="flex-1" />}
      {action}
    </header>
  );
}
