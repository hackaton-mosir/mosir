"use client";

import { Save, TriangleAlert, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TONE_CLASS } from "./colors";
import { TONE_LABEL, type Tone } from "./editor";
import { plural, shortDate } from "./labels";

export function Legend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
      {(["open", "after_lessons", "partial", "school", "maintenance"] as Tone[]).map((tone) => (
        <li key={tone} className="flex items-center gap-2">
          <span className={`size-3 rounded-sm ring-1 ring-black/20 ${TONE_CLASS[tone].dot}`} aria-hidden />
          {TONE_LABEL[tone]}
        </li>
      ))}
    </ul>
  );
}

/** Sticky summary of the unsaved draft: changed days, new collisions, undo and save. */
export function SaveBar({
  changed,
  conflicts,
  busy,
  onReset,
  onSave,
}: {
  changed: string[];
  conflicts: number;
  busy: boolean;
  onReset: () => void;
  onSave: () => void;
}) {
  if (!changed.length) return null;
  return (
    <div className="sticky bottom-4 z-30 flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3 shadow-lg">
      <p className="flex-1 text-sm" role="status">
        <strong>
          Zmieniono {changed.length} {plural(changed.length, "dzień", "dni", "dni")}
        </strong>
        <span className="text-muted-foreground">
          {" "}
          · {changed.slice(0, 6).map(shortDate).join(", ")}
          {changed.length > 6 ? "…" : ""}
        </span>
        {conflicts > 0 && (
          <span className="mt-1 flex items-center gap-1.5 text-(--cal-conflict)">
            <TriangleAlert className="size-4 shrink-0" aria-hidden />
            {conflicts} {plural(conflicts, "rezerwacja mieszkańca koliduje", "rezerwacje mieszkańców kolidują", "rezerwacji mieszkańców koliduje")} —
            po zapisie dostaną propozycję innego terminu albo zwrot.
          </span>
        )}
      </p>
      <Button variant="outline" className="h-11" disabled={busy} onClick={onReset}>
        <Undo2 aria-hidden /> Cofnij zmiany
      </Button>
      <Button className="h-11 px-5" disabled={busy} onClick={onSave}>
        <Save aria-hidden /> {busy ? "Zapisywanie…" : "Zapisz"}
      </Button>
    </div>
  );
}
