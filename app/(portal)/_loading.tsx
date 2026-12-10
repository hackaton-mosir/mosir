import { AppBar } from "@/components/portal/app-bar/AppBar";
import { PortalShell } from "@/components/portal/portal-shell/PortalShell";
import { Skeleton } from "@/components/ui/skeleton";

export function PortalLoading({ title, tabPage }: { title: string; tabPage?: boolean }) {
  return (
    <PortalShell tabPage={tabPage} header={<AppBar title={title} />}>
      <div role="status" className="flex flex-col gap-6">
        <span className="sr-only">Ładowanie…</span>
        <Skeleton className="h-9 w-3/4" />
        <Skeleton className="h-40 w-full rounded-xl" />
        <Skeleton className="h-14 w-full rounded-xl" />
      </div>
    </PortalShell>
  );
}
