"use client";

import { useId, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { SearchFilters } from "@/lib/portal/types";
import { FiltersDrawer } from "../filters/FiltersDrawer";
import { searchHref } from "./query";

export function SearchToolbar({ filters, weekStart }: { readonly filters: SearchFilters; readonly weekStart: string }) {
  const id = useId();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const apply = (next: SearchFilters) => startTransition(() => router.push(searchHref(next)));
  return (
    <div className="flex min-w-0 flex-col gap-2" aria-busy={pending}>
      <div className="flex min-w-0 gap-2">
        <FiltersDrawer filters={filters} weekStart={weekStart} onApply={apply} />
        <label htmlFor={id} className="sr-only">Sortowanie wyników</label>
        <select id={id} value={filters.sort ?? "nearest_free"} onChange={(event) => apply({ ...filters, sort: event.target.value as SearchFilters["sort"] })}
          className="h-11 min-w-0 flex-1 rounded-full border border-input lg:max-w-72 bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          <option value="nearest_free">Najbliżej z wolnym</option>
          <option value="cheapest">Najtaniej</option>
          <option value="earliest">Najwcześniej</option>
        </select>
      </div>
      <span role="status" className={pending ? "text-sm text-muted-foreground" : "sr-only"}>{pending ? "Aktualizujemy wyniki…" : ""}</span>
    </div>
  );
}
