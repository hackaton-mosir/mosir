import Link from "next/link";
import { IdCard } from "lucide-react";

import { cn } from "@/lib/utils";

export const STAFF_LOGIN_HREF = "/panel/logowanie";
const STAFF_LABEL = "Panel obsługi — logowanie dla szkoły, MOSiR i dyspozytora";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const OUTLINE_PILL = "portal-press inline-flex items-center justify-center gap-2 rounded-full border border-border font-semibold text-foreground transition-colors hover:border-foreground hover:bg-secondary";

interface StaffEntryProps {
  readonly className?: string;
}

/** Desktop header entry: outlined pill, visually separate from the resident nav. */
export function StaffLoginButton({ className }: StaffEntryProps) {
  return (
    <Link href={STAFF_LOGIN_HREF} prefetch={false} aria-label={STAFF_LABEL} title="Panel obsługi"
      className={cn(OUTLINE_PILL, "h-10 px-4 text-sm", FOCUS_RING, className)}>
      <IdCard className="size-4" aria-hidden />
      Obsługa
    </Link>
  );
}

/** Phone entry on "Moje rezerwacje": where people look for an account. */
export function StaffLoginPrompt({ className }: StaffEntryProps) {
  return (
    <section aria-labelledby="staff-entry-heading" className={cn("flex flex-col gap-3", className)}>
      <h2 id="staff-entry-heading" className="flex items-center gap-3 text-sm text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
        Pracujesz w szkole lub MOSiR?
      </h2>
      <Link href={STAFF_LOGIN_HREF} prefetch={false} className={cn(OUTLINE_PILL, "min-h-12 px-5 text-base", FOCUS_RING)}>
        <IdCard className="size-5" aria-hidden />
        Zaloguj się do panelu obsługi
      </Link>
    </section>
  );
}

/** Phone footer at the end of the home page; desktop has the header button. */
export function StaffFooter({ className }: StaffEntryProps) {
  return (
    <footer className={cn("flex items-center justify-between gap-3 border-t border-border pt-4 text-sm text-muted-foreground", className)}>
      <span>MOSiR Lublin</span>
      <Link href={STAFF_LOGIN_HREF} prefetch={false} aria-label={STAFF_LABEL}
        className={cn(OUTLINE_PILL, "min-h-11 shrink-0 px-4 text-sm", FOCUS_RING)}>
        <IdCard className="size-4" aria-hidden />
        Panel obsługi
      </Link>
    </footer>
  );
}
