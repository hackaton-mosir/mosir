"use client";

import { Loader2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { formatTime } from "@/lib/format";
import { NearbyAlternatives } from "./NearbyAlternatives";
import type { NearbyProbe } from "./useNearbyProbe";

export interface NearbyProbePanelProps {
  readonly probe: NearbyProbe;
  readonly onClose: () => void;
}

/** Result of tapping a blocked slot: nearby facilities free at that hour, or a clear "none". */
export function NearbyProbePanel({ probe, onClose }: NearbyProbePanelProps) {
  if (probe.status === "idle") return null;
  const hour = formatTime(probe.start);
  return (
    <div role="region" aria-label={`Wolne obiekty w pobliżu o ${hour}`} aria-live="polite"
      className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3 shadow-sm motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm">
          <span className="font-semibold">Tutaj o {hour} nie zarezerwujesz.</span>{" "}
          <span className="text-muted-foreground">Sprawdzamy podobne obiekty w pobliżu.</span>
        </p>
        <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Zamknij propozycje" className="-m-1 shrink-0">
          <X className="size-4" aria-hidden />
        </Button>
      </div>
      {probe.status === "loading" && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden />Szukamy wolnych obiektów…</p>
      )}
      {probe.status === "error" && <p className="text-sm text-state-conflict">Nie udało się sprawdzić obiektów w pobliżu. Spróbuj ponownie.</p>}
      {probe.status === "done" && (probe.alternatives.length > 0
        ? <NearbyAlternatives alternatives={probe.alternatives} heading={`Wolne o ${hour} w pobliżu`} />
        : <p className="rounded-lg bg-muted p-3 text-sm">W pobliżu też nie ma wolnego obiektu o tej godzinie. Wybierz inną godzinę.</p>)}
    </div>
  );
}
