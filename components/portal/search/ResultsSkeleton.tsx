import { Skeleton } from "@/components/ui/skeleton";

export function ResultsSkeleton({ count = 3 }: { readonly count?: number }) {
  return (
    <div role="status" aria-label="Wczytywanie wolnych terminów" className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5">
      <span className="sr-only">Wczytujemy wolne terminy…</span>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="overflow-hidden rounded-xl border border-border" aria-hidden>
          <Skeleton className="aspect-[390/120] w-full rounded-none" />
          <div className="flex flex-col gap-2 p-4">
            <Skeleton className="h-10 w-4/5" />
            <Skeleton className="h-5 w-3/5" />
            <Skeleton className="h-5 w-1/2" />
            <div className="mt-1 grid grid-cols-3 gap-2">
              <Skeleton className="h-11" /><Skeleton className="h-11" /><Skeleton className="h-11" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
