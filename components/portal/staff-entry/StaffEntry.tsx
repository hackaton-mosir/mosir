import Link from "next/link";
import { IdCard } from "lucide-react";

import { cn } from "@/lib/utils";

export const STAFF_LOGIN_HREF = "/panel/logowanie";
const STAFF_LABEL = "Panel obsługi — logowanie dla szkoły, MOSiR i dyspozytora";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** Desktop header entry: outlined pill, visually separate from the resident nav. */
export function StaffLoginButton({ className }: { readonly className?: string }) {
  return (
    <Link href={STAFF_LOGIN_HREF} prefetch={false} aria-label={STAFF_LABEL} title="Panel obsługi"
      className={cn("portal-press inline-flex h-10 items-center gap-2 rounded-full border border-border px-4 text-sm font-semibold text-foreground transition-colors hover:border-foreground hover:bg-secondary", FOCUS_RING, className)}>
      <IdCard className="size-4" aria-hidden />
      Obsługa
    </Link>
  );
}

/** Phone entry: round icon button that sits on top of the home map. */
export function StaffLoginIconLink({ className }: { readonly className?: string }) {
  return (
    <Link href={STAFF_LOGIN_HREF} prefetch={false} aria-label={STAFF_LABEL} title="Panel obsługi"
      className={cn("portal-press inline-flex size-11 items-center justify-center rounded-full bg-background text-foreground shadow-sm transition-colors hover:bg-secondary", FOCUS_RING, className)}>
      <IdCard className="size-5" aria-hidden />
    </Link>
  );
}
