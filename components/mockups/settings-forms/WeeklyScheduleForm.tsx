"use client";

import { useState } from "react";

import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { validateOperatorHours, type TimeRangeInput } from "@/lib/mock/settings";
import { cn } from "@/lib/utils";
import { FieldError } from "./FieldError";

interface DayRow extends TimeRangeInput {
  readonly key: string;
  readonly label: string;
  readonly isWeekday: boolean;
  readonly isOpen: boolean;
}

const INITIAL: readonly DayRow[] = [
  { key: "pn", label: "Poniedziałek", isWeekday: true, isOpen: true, from: "15:30", to: "22:00" },
  { key: "wt", label: "Wtorek", isWeekday: true, isOpen: true, from: "14:00", to: "22:00" },
  { key: "sr", label: "Środa", isWeekday: true, isOpen: true, from: "15:30", to: "22:00" },
  { key: "cz", label: "Czwartek", isWeekday: true, isOpen: true, from: "15:30", to: "22:00" },
  { key: "pt", label: "Piątek", isWeekday: true, isOpen: true, from: "15:30", to: "22:00" },
  { key: "sb", label: "Sobota", isWeekday: false, isOpen: true, from: "08:00", to: "20:00" },
  { key: "nd", label: "Niedziela", isWeekday: false, isOpen: false, from: "08:00", to: "20:00" },
];

/** weekly_schedule — godziny operatora per dzień, walidacja przy polu. */
export function WeeklyScheduleForm() {
  const [rows, setRows] = useState(INITIAL);
  const update = (key: string, patch: Partial<DayRow>) =>
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  return (
    <ul className="flex flex-col divide-y divide-border">
      {rows.map((row) => {
        const error = row.isOpen ? validateOperatorHours(row, row.isWeekday) : null;
        const errorId = `wh-${row.key}-error`;
        return (
          <li key={row.key} className="flex flex-col gap-2 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <Switch checked={row.isOpen} onCheckedChange={(isOpen) => update(row.key, { isOpen })} aria-label={`${row.label} otwarte`} />
              <span className={cn("flex-1 font-medium", !row.isOpen && "text-muted-foreground")}>{row.label}</span>
              {row.isOpen ? (
                <span className="flex items-center gap-1">
                  <Input aria-label={`${row.label} od`} value={row.from} onChange={(e) => update(row.key, { from: e.target.value })} aria-invalid={!!error} aria-describedby={error ? errorId : undefined} className="h-11 w-14 px-1 text-center tabular-nums" />
                  <span aria-hidden>–</span>
                  <Input aria-label={`${row.label} do`} value={row.to} onChange={(e) => update(row.key, { to: e.target.value })} aria-invalid={!!error} aria-describedby={error ? errorId : undefined} className="h-11 w-14 px-1 text-center tabular-nums" />
                </span>
              ) : (
                <span className="text-sm text-muted-foreground">Zamknięte</span>
              )}
            </div>
            {error && <FieldError id={errorId}>{error}</FieldError>}
          </li>
        );
      })}
    </ul>
  );
}
