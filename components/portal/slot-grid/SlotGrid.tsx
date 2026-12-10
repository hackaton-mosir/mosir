"use client";

import { Ban, Check, Clock, School, Wrench } from "lucide-react";

import { formatPrice, formatTime } from "@/lib/format";
import type { Slot as PortalSlot, SlotState } from "@/lib/portal/types";
import { cn } from "@/lib/utils";

/** Only display fields are required, so the existing mockup slots also fit. */
type Slot = Pick<PortalSlot, "id" | "start" | "end" | "state" | "price" | "note">;

export interface SlotGridProps {
  readonly slots: readonly Slot[];
  readonly selected: readonly string[];
  readonly onToggle: (slotId: string) => void;
}

const STATE_LABEL: Record<Exclude<SlotState, "free">, string> = {
  taken: "Zajęte",
  school: "Zajęcia szkolne",
  maintenance: "Przerwa serwisowa",
  closed: "Zamknięte",
  too_soon: "Za późno",
};

const STATE_CLASS: Record<Exclude<SlotState, "free">, string> = {
  taken: "bg-muted text-slot-taken line-through decoration-1",
  school: "bg-slot-school/10 text-slot-school",
  maintenance: "bg-muted text-muted-foreground",
  closed: "bg-muted text-muted-foreground",
  too_soon: "bg-transparent text-muted-foreground/80 border border-dashed border-border",
};

const STATE_ICON = { taken: Ban, school: School, maintenance: Wrench, closed: Ban, too_soon: Clock } as const;

/** Siatka slotów dnia — wolne z ceną, pozostałe z powodem. Zaznaczanie sąsiednich. */
export function SlotGrid({ slots, selected, onToggle }: SlotGridProps) {
  return (
    <ul className="grid grid-cols-3 gap-2" aria-label="Godziny">
      {slots.map((slot) => (
        <li key={slot.id}>
          {slot.state === "free" ? (
            <FreeSlot slot={slot} isSelected={selected.includes(slot.id)} onToggle={onToggle} />
          ) : (
            <BlockedSlot slot={slot} state={slot.state} />
          )}
        </li>
      ))}
    </ul>
  );
}

function FreeSlot({ slot, isSelected, onToggle }: { slot: Slot; isSelected: boolean; onToggle: (id: string) => void }) {
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      onClick={() => onToggle(slot.id)}
      className={cn(
        "flex h-16 w-full flex-col items-center justify-center rounded-[var(--radius)] border-2 text-sm transition-[transform,background-color] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        isSelected
          ? "border-primary bg-primary text-primary-foreground"
          : "border-slot-free bg-slot-free/10 text-foreground hover:border-slot-free",
      )}
    >
      <span className="flex items-center gap-1 text-base font-bold">
        {isSelected && <Check className="size-4" aria-hidden />}
        {formatTime(slot.start)}
      </span>
      <span className={cn("text-xs font-medium", isSelected ? "text-primary-foreground/85" : "text-slot-free")}>
        {formatPrice(slot.price)}
      </span>
    </button>
  );
}

function BlockedSlot({ slot, state }: { slot: Slot; state: Exclude<SlotState, "free"> }) {
  const Icon = STATE_ICON[state];
  // Opis blokady („jasełka”, „wymiana siatek”) mówi więcej niż sam stan.
  const reason = slot.note ?? STATE_LABEL[state];
  return (
    <div
      aria-label={`${formatTime(slot.start)} — ${STATE_LABEL[state]}${slot.note ? `: ${slot.note}` : ""}`}
      className={cn("flex h-16 w-full flex-col items-center justify-center rounded-[var(--radius)] text-sm", STATE_CLASS[state])}
    >
      <span className="text-base font-semibold">{formatTime(slot.start)}</span>
      <span className="flex max-w-full items-center gap-1 px-1 text-xs font-medium no-underline">
        <Icon className="size-3 shrink-0" aria-hidden />
        <span className="truncate first-letter:uppercase">{reason}</span>
      </span>
    </div>
  );
}
