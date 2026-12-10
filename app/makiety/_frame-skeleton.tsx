import { Skeleton } from "@/components/ui/skeleton";

/** Zastępnik ramki na czas strumieniowania ekranu zależnego od URL. */
export function FrameSkeleton() {
  return (
    <div className="flex flex-col items-center gap-4 sm:py-6" aria-busy="true" aria-label="Ładowanie makiety">
      <Skeleton className="h-dvh w-full rounded-none bg-neutral-200 sm:h-[844px] sm:w-[390px] sm:rounded-[44px]" />
    </div>
  );
}
