"use client";

import { Plus, School, Trash2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { validateTimeRange } from "@/lib/mock/settings";
import { FieldError } from "./FieldError";

interface Block {
  readonly id: string;
  readonly date: string;
  readonly from: string;
  readonly to: string;
  readonly publicNote: string;
}

const INITIAL: readonly Block[] = [
  { id: "b1", date: "2026-12-19", from: "09:00", to: "14:00", publicNote: "Dzień otwarty szkoły" },
  { id: "b2", date: "2026-12-17", from: "18:00", to: "19:30", publicNote: "Jasełka szkolne" },
];

/** date_blocks — blokady szkoły z opisem publicznym (widzi go mieszkaniec). */
export function DateBlocksForm() {
  const [blocks, setBlocks] = useState(INITIAL);
  const update = (id: string, patch: Partial<Block>) => setBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));

  return (
    <div className="flex flex-col gap-3">
      {blocks.map((b) => {
        const error = validateTimeRange(b);
        return (
          <Card key={b.id} className="mk-surface gap-3 p-4">
            <div className="flex items-center gap-2">
              <School className="size-5 text-slot-school" aria-hidden />
              <span className="flex-1 font-semibold">Blokada szkoły</span>
              <Button variant="ghost" size="icon-lg" className="size-11" aria-label="Usuń blokadę" onClick={() => setBlocks((prev) => prev.filter((x) => x.id !== b.id))}>
                <Trash2 className="size-5" />
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Input type="date" aria-label="Data" value={b.date} onChange={(e) => update(b.id, { date: e.target.value })} className="col-span-2 h-11 min-w-0" />
              <Input aria-label="Od" value={b.from} onChange={(e) => update(b.id, { from: e.target.value })} aria-invalid={!!error} className="h-11 text-center" />
              <Input aria-label="Do" value={b.to} onChange={(e) => update(b.id, { to: e.target.value })} aria-invalid={!!error} className="h-11 text-center" />
            </div>
            {error && <FieldError id={`${b.id}-err`}>{error}</FieldError>}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${b.id}-note`}>Opis publiczny</Label>
              <Input id={`${b.id}-note`} value={b.publicNote} onChange={(e) => update(b.id, { publicNote: e.target.value })} className="h-11" />
              <span className="text-xs text-muted-foreground">Kolidujące rezerwacje dostaną ten opis i 3 propozycje terminów.</span>
            </div>
          </Card>
        );
      })}
      <Button
        variant="outline"
        className="h-12 rounded-[var(--radius)]"
        onClick={() => setBlocks((prev) => [...prev, { id: `b${prev.length + 1}-${Date.now()}`, date: "2026-12-22", from: "16:00", to: "15:00", publicNote: "" }])}
      >
        <Plus className="size-5" aria-hidden /> Dodaj blokadę
      </Button>
    </div>
  );
}
