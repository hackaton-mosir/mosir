import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface AppBarProps {
  readonly title?: string;
  readonly backHref?: string;
  readonly action?: ReactNode;
  /** On desktop, align with wide (lg:max-w-6xl) page content. */
  readonly wide?: boolean;
}

/** Górny pasek: powrót, tytuł, opcjonalna akcja. Przyklejony do góry ekranu. */
export function AppBar({ title, backHref, action, wide }: AppBarProps) {
  return (
    <header className="sticky top-0 z-20 bg-background/90 backdrop-blur-md lg:static lg:bg-transparent lg:backdrop-blur-none">
      <div className={cn("mx-auto flex min-h-14 w-full max-w-3xl items-center gap-1 px-2 lg:pt-4", wide && "lg:max-w-6xl lg:px-4")}>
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
      </div>
    </header>
  );
}
