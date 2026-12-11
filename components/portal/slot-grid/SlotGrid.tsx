"use client";

import { Ban, Check, Clock, School } from "lucide-react";

import { formatPrice, formatTime } from "@/lib/format";
import { isNearbyWorthy } from "@/lib/portal/nearby";
import type { Slot as PortalSlot, SlotState } from "@/lib/portal/types";
import { cn } from "@/lib/utils";

/** Only display fields are required, so the existing mockup slots also fit. */
type Slot = Pick<PortalSlot, "id" | "start" | "end" | "state" | "price" | "note">;

export interface SlotGridProps {
  readonly slots: readonly Slot[];
  readonly selected: readonly string[];
  readonly onToggle: (slotId: string) => void;
  /** When given, blocked slots that another facility could cover become buttons. */
  readonly onBlockedSelect?: (slotId: string) => void;
  /** The blocked slot whose nearby proposals are shown. */
  readonly probed?: string;
}

const STATE_LABEL: Record<Exclude<SlotState, "free">, string> = {
  taken: "Zajęte",
  school: "Zajęcia szkolne",
  closed: "Zamknięte",
  past: "Za późno",
  too_soon: "Za późno",
  maintenance: "Zamknięte",
};

const STATE_CLASS: Record<Exclude<SlotState, "free">, string> = {
  taken: "bg-muted text-slot-taken line-through decoration-1",
  school: "bg-slot-school/10 text-slot-school",
  closed: "bg-muted text-muted-foreground",
  maintenance: "bg-muted text-muted-foreground",
  too_soon: "bg-transparent text-muted-foreground/80 border border-dashed border-border",
  past: "bg-transparent text-muted-foreground/80 border border-dashed border-border",
};

const STATE_ICON = { taken: Ban, school: School, closed: Ban, past: Clock, too_soon: Clock, maintenance: Ban } as const;

/** Siatka slotów dnia — wolne z ceną, pozostałe z powodem. Zaznaczanie sąsiednich. */
export function SlotGrid({ slots, selected, onToggle, onBlockedSelect, probed }: SlotGridProps) {
  return (
    <ul className="grid grid-cols-3 gap-2" aria-label="Godziny">
      {slots.map((slot) => (
        <li key={slot.id}>
          {slot.state === "free" ? (
            <FreeSlot slot={slot} isSelected={selected.includes(slot.id)} onToggle={onToggle} />
          ) : (
            <BlockedSlot slot={slot} state={slot.state} isProbed={probed === slot.id}
              onSelect={onBlockedSelect && isNearbyWorthy(slot.state) ? () => onBlockedSelect(slot.id) : undefined} />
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
        "portal-press flex h-16 w-full flex-col items-center justify-center rounded-[var(--radius)] border-2 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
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

interface BlockedSlotProps {
  readonly slot: Slot;
  readonly state: Exclude<SlotState, "free">;
  readonly isProbed: boolean;
  readonly onSelect?: () => void;
}

function BlockedSlot({ slot, state, isProbed, onSelect }: BlockedSlotProps) {
  const Icon = STATE_ICON[state];
  const label = slot.note ? `${state === "maintenance" ? "Zamknięte: " : ""}${slot.note}` : STATE_LABEL[state];
  const className = cn("flex min-h-16 w-full flex-col items-center justify-center rounded-[var(--radius)] p-1 text-center text-sm", STATE_CLASS[state]);
  const content = <>
    <span className="text-base font-semibold">{formatTime(slot.start)}</span>
    <span className="flex items-center gap-1 text-xs font-medium no-underline">
      <Icon className="size-3" aria-hidden />
      {label}
    </span>
  </>;
  if (!onSelect) return <div aria-label={`${formatTime(slot.start)} — ${label}`} className={className}>{content}</div>;
  return (
    <button
      type="button"
      aria-pressed={isProbed}
      aria-label={`${formatTime(slot.start)} — ${label}, pokaż wolne obiekty w pobliżu`}
      onClick={onSelect}
      className={cn(className, "portal-press cursor-pointer transition-shadow hover:ring-1 hover:ring-slot-free/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        isProbed && "ring-2 ring-slot-free")}
    >
      {content}
    </button>
  );
}
