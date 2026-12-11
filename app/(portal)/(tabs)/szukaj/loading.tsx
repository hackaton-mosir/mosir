import { AppBar } from "@/components/portal/app-bar/AppBar";
import { PortalShell } from "@/components/portal/portal-shell/PortalShell";
import { ResultsSkeleton } from "@/components/portal/search/ResultsSkeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function SearchLoading() {
  return (
    <PortalShell header={<AppBar title="Wyniki" backHref="/" wide />} tabPage className="lg:max-w-6xl lg:px-6">
      <h2 className="mk-heading text-[32px]">Wolne terminy</h2>
      <Skeleton className="h-12 w-full" />
      <div className="flex gap-2"><Skeleton className="h-11 w-24 rounded-full" /><Skeleton className="h-11 flex-1 rounded-full" /></div>
      <ResultsSkeleton count={4} />
    </PortalShell>
  );
}
