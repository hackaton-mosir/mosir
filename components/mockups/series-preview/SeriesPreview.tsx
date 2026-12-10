import { Ban, Check, School } from "lucide-react";

import { formatDay, formatPrice, formatTimeRange } from "@/lib/format";
import type { SeriesOccurrence } from "@/lib/mock/types";
import { cn } from "@/lib/utils";

/** Lista terminów serii: wolne z ceną, zajęte z powodem. */
export function SeriesPreview({ occurrences }: { occurrences: readonly SeriesOccurrence[] }) {
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-[var(--radius)] border border-border bg-card">
      {occurrences.map((o) => {
        const isFree = o.state === "free";
        const Icon = isFree ? Check : o.state === "school" ? School : Ban;
        return (
          <li key={o.start} className={cn("flex min-h-14 items-center gap-3 px-4 py-2", !isFree && "bg-muted/60")}>
            <Icon
              className={cn("size-5 shrink-0", isFree ? "text-slot-free" : o.state === "school" ? "text-slot-school" : "text-slot-taken")}
              aria-hidden
            />
            <span className="flex flex-1 flex-col">
              <span className={cn("font-semibold", !isFree && "text-muted-foreground line-through")}>
                {formatDay(o.start)}, {formatTimeRange(o.start, o.end)}
              </span>
              {o.reason && <span className="text-xs font-medium text-muted-foreground">{o.reason}</span>}
            </span>
            <span className={cn("text-sm font-bold", isFree ? "text-foreground" : "text-muted-foreground")}>
              {isFree ? formatPrice(o.price) : "—"}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
