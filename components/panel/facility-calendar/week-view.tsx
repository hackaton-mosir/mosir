"use client";

/**
 * Week with hours, opened from the year view: fixed lessons, school and
 * maintenance blocks, opening hours and resident bookings on a 06–23 axis.
 * Drag in a day to add a block, click your own block to remove it, use the
 * day header for whole-day changes.
 */

import { useRef, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, MousePointerClick, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { TONE_CLASS } from "./colors";
import {
  addDays,
  applyToDates,
  blockRange,
  cut,
  hourLabel,
  newConflicts,
  toHHMM,
  type BlockKind,
  type DayView,
  type Edit,
  type Layers,
  type Role,
  type ViewContext,
} from "./editor";
import { dayLabel, plural, rangeLabel, WEEKDAYS_SHORT } from "./labels";

const PX_PER_HOUR = 40;
const START = 6 * 60;
const END = 23 * 60;
const HEIGHT = ((END - START) / 60) * PX_PER_HOUR;
const y = (min: number) => ((Math.min(Math.max(min, START), END) - START) / 60) * PX_PER_HOUR;
const snap = (min: number) => Math.min(END, Math.max(START, Math.round(min / 15) * 15));

const WHOLE_DAY: Record<Role, { value: string; label: string; edit: Edit }[]> = {
  school: [
    { value: "maintenance", label: "Przerwa techniczna", edit: { type: "busy", kind: "maintenance" } },
    { value: "school", label: "Zajęte przez szkołę", edit: { type: "busy", kind: "school" } },
    { value: "free", label: "Dzień wolny od lekcji", edit: { type: "free" } },
    { value: "reset", label: "↺ Przywróć stały plan", edit: { type: "reset" } },
  ],
  operator: [
    { value: "maintenance", label: "Przerwa techniczna", edit: { type: "busy", kind: "maintenance" } },
    { value: "reset", label: "↺ Usuń przerwy techniczne", edit: { type: "reset" } },
  ],
};
const OWN_KIND: Record<Role, BlockKind> = { school: "school", operator: "maintenance" };

type Draw = { date: string; a: number; b: number; done: boolean };

export function WeekView({
  today,
  role,
  ctx,
  view,
  week,
  canPrev,
  canNext,
  setWeek,
  setDraft,
  onBack,
}: {
  today: string;
  role: Role | null;
  ctx: ViewContext;
  view: (date: string) => DayView;
  /** Monday of the shown week. */
  week: string;
  canPrev: boolean;
  canNext: boolean;
  setWeek: (monday: string) => void;
  setDraft: (layers: Layers) => void;
  onBack: () => void;
}) {
  const [drawing, setDrawing] = useState<Draw | null>(null);
  const [selected, setSelected] = useState<{ date: string; kind: BlockKind; id: string } | null>(null);
  const [note, setNote] = useState("");
  const columns = useRef<Record<string, HTMLDivElement | null>>({});
  const draft = ctx.layers;
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const editable = (date: string) => role !== null && date >= today;
  const minuteAt = (date: string, clientY: number) => {
    const rect = columns.current[date]!.getBoundingClientRect();
    return snap(START + ((clientY - rect.top) / PX_PER_HOUR) * 60);
  };

  const drawn = drawing?.done ? { date: drawing.date, from: Math.min(drawing.a, drawing.b), to: Math.max(drawing.a, drawing.b) } : null;
  const drawEdit: Edit | null =
    drawn && role ? { type: "busy", kind: OWN_KIND[role], from: toHHMM(drawn.from), to: toHHMM(drawn.to), ...(note.trim() ? { note: note.trim() } : {}) } : null;
  const drawApplied = drawn && drawEdit && role ? applyToDates(draft, [drawn.date], drawEdit, role) : null;
  const drawConflicts = drawApplied ? newConflicts([drawn!.date], ctx, { ...ctx, layers: drawApplied }).flatMap((c) => c.ids) : [];

  const selectedBlock = selected ? draft[selected.kind].find((b) => b.id === selected.id) : undefined;
  const selectedRange = selectedBlock ? blockRange(selectedBlock) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" className="h-11" onClick={onBack}>
            <ArrowLeft aria-hidden /> Rok szkolny
          </Button>
          <h2 className="mk-heading text-2xl">{rangeLabel(days[0], days[6])}</h2>
        </div>
        <div className="flex gap-1">
          <Button variant="outline" size="icon-lg" aria-label="Poprzedni tydzień" disabled={!canPrev} onClick={() => setWeek(addDays(week, -7))}>
            <ChevronLeft />
          </Button>
          <Button variant="outline" size="icon-lg" aria-label="Następny tydzień" disabled={!canNext} onClick={() => setWeek(addDays(week, 7))}>
            <ChevronRight />
          </Button>
        </div>
      </div>
      {role && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <MousePointerClick className="size-4 shrink-0" aria-hidden />
          Przeciągnij w pionie w kolumnie dnia, żeby zaznaczyć godziny. Kliknij swój blok, żeby go usunąć. Nagłówek dnia zmienia cały dzień.
        </p>
      )}

      <div className="overflow-x-auto rounded-xl border bg-card">
        <div className="grid min-w-[860px] grid-cols-[56px_repeat(7,1fr)]">
          <div className="border-b" />
          {days.map((date, i) => {
            const v = view(date);
            return (
              <div key={date} className={`space-y-1.5 border-b border-l p-2 ${date === today ? "bg-muted" : ""}`}>
                <p className="text-sm font-semibold">
                  {WEEKDAYS_SHORT[i]} {Number(date.slice(8))}.{date.slice(5, 7)}
                </p>
                <p className={`truncate text-xs font-medium ${TONE_CLASS[v.tone].text}`} title={v.label}>
                  {v.label}
                </p>
                {v.holiday && <p className="truncate text-[11px] text-muted-foreground italic">{v.holiday}</p>}
                {role && editable(date) && (
                  <select
                    aria-label={`Cały dzień, ${dayLabel(date)}`}
                    className="h-8 w-full rounded-md border bg-background px-1 text-xs"
                    value="pick"
                    onChange={(e) => {
                      const option = WHOLE_DAY[role].find((o) => o.value === e.target.value);
                      if (option) setDraft(applyToDates(draft, [date], option.edit, role));
                      setSelected(null);
                    }}
                  >
                    <option value="pick" disabled>
                      Cały dzień…
                    </option>
                    {WHOLE_DAY[role].map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            );
          })}

          <div className="relative" style={{ height: HEIGHT }}>
            {Array.from({ length: (END - START) / 60 }, (_, h) => (
              <span key={h} className="absolute right-2 -translate-y-1/2 text-[10px] text-muted-foreground" style={{ top: h * PX_PER_HOUR }}>
                {h ? hourLabel(START + h * 60) : ""}
              </span>
            ))}
          </div>
          {days.map((date) => {
            const v = view(date);
            const canEdit = editable(date);
            const sel = drawing?.date === date ? [drawing.a, drawing.b].sort((p, q) => p - q) : null;
            // Grey out hours outside opening hours.
            const closed: { from: number; to: number }[] = [];
            let cursor = START;
            for (const w of [...v.window].sort((p, q) => p.from - q.from)) {
              if (w.from > cursor) closed.push({ from: cursor, to: w.from });
              cursor = Math.max(cursor, w.to);
            }
            if (cursor < END) closed.push({ from: cursor, to: END });
            return (
              <div
                key={date}
                ref={(el) => {
                  columns.current[date] = el;
                }}
                className={`relative touch-none border-l select-none ${canEdit ? "cursor-row-resize" : "bg-muted/60"} ${v.tone === "open" && canEdit ? "bg-(--cal-open-column)" : ""}`}
                style={{
                  height: HEIGHT,
                  backgroundImage: `repeating-linear-gradient(to bottom, transparent 0 ${PX_PER_HOUR - 1}px, var(--border) ${PX_PER_HOUR - 1}px ${PX_PER_HOUR}px)`,
                }}
                onPointerDown={(e) => {
                  if (!canEdit || e.target !== e.currentTarget) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  const m = minuteAt(date, e.clientY);
                  setSelected(null);
                  setDrawing({ date, a: m, b: Math.min(END, m + 30), done: false });
                }}
                onPointerMove={(e) => {
                  if (drawing?.date !== date || drawing.done) return;
                  setDrawing({ ...drawing, b: minuteAt(date, e.clientY) });
                }}
                onPointerUp={() => {
                  if (drawing?.date !== date || drawing.done) return;
                  setDrawing(drawing.a === drawing.b ? null : { ...drawing, done: true });
                }}
              >
                {closed.map((c) => (
                  <span
                    key={c.from}
                    className="pointer-events-none absolute inset-x-0 bg-[repeating-linear-gradient(135deg,transparent_0_5px,oklch(0_0_0/0.05)_5px_10px)]"
                    style={{ top: y(c.from), height: y(c.to) - y(c.from) }}
                    aria-hidden
                  />
                ))}
                {v.segments.map((s, i) => {
                  const clickable = s.own && canEdit && s.blockId;
                  const style = s.kind === "lessons" ? "z-0 [background:var(--cal-lessons-bg)] text-(--cal-lessons-fg)" : `z-10 shadow-sm ${TONE_CLASS[s.kind].cell}`;
                  return (
                    <button
                      key={`${s.kind}-${s.blockId ?? i}`}
                      type="button"
                      disabled={!clickable}
                      onClick={() => {
                        setDrawing(null);
                        setSelected({ date, kind: s.kind as BlockKind, id: s.blockId! });
                      }}
                      className={`absolute inset-x-1 overflow-hidden rounded-md p-1.5 text-left text-[11px] leading-tight ${style} ${selected?.id === s.blockId && selected?.date === date ? "ring-2 ring-primary ring-offset-1" : ""} ${clickable ? "hover:brightness-110" : ""}`}
                      style={{ top: y(s.from) + 1, height: Math.max(y(s.to) - y(s.from) - 2, 14) }}
                    >
                      <span className="font-semibold">{s.kind === "lessons" ? "Lekcje (stały plan)" : s.kind === "school" ? "Szkoła" : "Serwis"}</span>
                      <span className="block opacity-80">
                        {hourLabel(s.from)}–{hourLabel(s.to)}
                      </span>
                      {s.note && <span className="block opacity-80">{s.note}</span>}
                    </button>
                  );
                })}
                {v.bookings.map((b) => {
                  const conflict = v.conflicts.includes(b.id);
                  return (
                    <span
                      key={b.id}
                      className={`pointer-events-none absolute right-1 z-20 w-[42%] rounded px-1 text-[10px] font-medium text-white ${conflict ? "bg-(--cal-conflict)" : "bg-(--cal-booked)"}`}
                      style={{ top: y(b.from) + 2, height: Math.max(y(b.to) - y(b.from) - 4, 12) }}
                    >
                      {conflict ? "⚠ " : ""}Rez. {hourLabel(b.from)}–{hourLabel(b.to)}
                    </span>
                  );
                })}
                {sel && (
                  <span
                    className="pointer-events-none absolute inset-x-1 z-30 rounded-md border-2 border-dashed border-primary bg-primary/10 p-1 text-[11px] font-semibold"
                    style={{ top: y(sel[0]), height: y(sel[1]) - y(sel[0]) }}
                  >
                    {hourLabel(sel[0])}–{hourLabel(sel[1])}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {drawn && role && drawApplied && (
        <Card className="fixed right-4 bottom-24 z-40 w-[min(26rem,calc(100vw-2rem))] gap-3 p-4 shadow-2xl ring-2 ring-primary">
          <p className="font-semibold">
            {dayLabel(drawn.date)}, {hourLabel(drawn.from)}–{hourLabel(drawn.to)}
          </p>
          {drawConflicts.length ? (
            <p className="text-sm text-(--cal-conflict)">
              Koliduje z {drawConflicts.length} {plural(drawConflicts.length, "rezerwacją", "rezerwacjami", "rezerwacjami")} mieszkańców — po zapisie dostaną propozycję innego terminu.
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">Brak kolizji z rezerwacjami.</p>
          )}
          <input
            value={note}
            maxLength={500}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Opis dla mieszkańców (opcjonalnie)"
            aria-label="Opis dla mieszkańców"
            className="h-10 w-full rounded-md border px-2 text-sm"
          />
          <div className="flex flex-wrap gap-2">
            <Button
              className="h-11"
              onClick={() => {
                setDraft(drawApplied);
                setDrawing(null);
                setNote("");
              }}
            >
              {role === "school" ? "Zajęte przez szkołę" : "Przerwa techniczna"}
            </Button>
            <Button variant="ghost" className="h-11" onClick={() => setDrawing(null)}>
              Anuluj
            </Button>
          </div>
        </Card>
      )}
      {selected && selectedBlock && selectedRange && (
        <Card className="fixed right-4 bottom-24 z-40 w-[min(26rem,calc(100vw-2rem))] gap-3 p-4 shadow-2xl">
          <p className="text-sm">
            <strong>{selected.kind === "school" ? "Zajęte przez szkołę" : "Przerwa techniczna"}</strong> ·{" "}
            {rangeLabel(selectedRange.fromDate, selectedRange.toDate)}
            {selectedRange.hours && `, ${selectedRange.hours}`}
            {selectedBlock.note_public && <span className="text-muted-foreground"> · {selectedBlock.note_public}</span>}
          </p>
          <div className="flex flex-wrap gap-2">
            {selectedRange.fromDate !== selectedRange.toDate && (
              <Button
                variant="outline"
                className="h-11"
                onClick={() => {
                  setDraft({ ...draft, [selected.kind]: cut(draft[selected.kind], `${selected.date}T00:00`, `${addDays(selected.date, 1)}T00:00`) });
                  setSelected(null);
                }}
              >
                Usuń tylko {dayLabel(selected.date)}
              </Button>
            )}
            <Button
              variant="destructive"
              className="h-11"
              onClick={() => {
                setDraft({ ...draft, [selected.kind]: draft[selected.kind].filter((b) => b.id !== selected.id) });
                setSelected(null);
              }}
            >
              <Trash2 aria-hidden /> Usuń {selectedRange.fromDate !== selectedRange.toDate ? "całość" : ""}
            </Button>
            <Button variant="ghost" className="h-11" onClick={() => setSelected(null)}>
              Zamknij
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
