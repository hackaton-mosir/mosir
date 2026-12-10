"use client";

/**
 * Main view: the school year as ten small months. Click a first and a last day
 * to select a range, describe it in the side form (or pick a statutory break),
 * double-click a day to open its week with hours.
 */

import { useState } from "react";
import { CalendarRange, Clock, Trash2, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { TONE_CLASS } from "./colors";
import {
  applyToDates,
  blockRange,
  eachDay,
  hourLabel,
  listExceptions,
  monthDays,
  newConflicts,
  removeBlock,
  removeDaysOff,
  weekday,
  type DayView,
  type Edit,
  type Layers,
  type Role,
  type Template,
  type ViewContext,
} from "./editor";
import { dayLabel, monthLabel, plural, rangeLabel, WEEKDAYS_SHORT } from "./labels";

type Choice = "school" | "free" | "maintenance" | "reset";
const CHOICES: Record<Role, { key: Choice; label: string }[]> = {
  school: [
    { key: "school", label: "Zajęte przez szkołę" },
    { key: "free", label: "Dzień wolny od lekcji" },
    { key: "reset", label: "Przywróć stały plan" },
  ],
  operator: [
    { key: "maintenance", label: "Przerwa techniczna" },
    { key: "reset", label: "Usuń przerwy techniczne" },
  ],
};

export function YearView({
  today,
  months,
  role,
  ctx,
  view,
  templates,
  setDraft,
  onOpenWeek,
}: {
  today: string;
  months: string[];
  role: Role | null;
  ctx: ViewContext;
  view: (date: string) => DayView;
  templates: Template[];
  setDraft: (layers: Layers) => void;
  onOpenWeek: (date: string) => void;
}) {
  const [anchor, setAnchor] = useState<string | null>(null);
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [choice, setChoice] = useState<Choice>(role === "operator" ? "maintenance" : "school");
  const [whole, setWhole] = useState(true);
  const [hours, setHours] = useState({ from: "15:00", to: "18:00" });
  const [weekdaysOnly, setWeekdaysOnly] = useState(true);
  const [note, setNote] = useState("");
  const draft = ctx.layers;

  const click = (date: string) => {
    if (!role || date < today) return;
    if (!anchor) {
      setAnchor(date);
      setRange({ from: date, to: date });
    } else {
      const [from, to] = [anchor, date].sort();
      setRange({ from, to });
      setAnchor(null);
    }
  };
  const clear = () => {
    setRange(null);
    setAnchor(null);
  };
  const preview = anchor && hover ? [anchor, hover].sort() : null;
  const inSelection = (d: string) =>
    preview ? d >= preview[0] && d <= preview[1] : range ? d >= range.from && d <= range.to : false;

  const skipWeekends = weekdaysOnly && (choice === "school" || choice === "free");
  const dates = range ? eachDay(range.from, range.to).filter((d) => d >= today && (!skipWeekends || weekday(d) <= 5)) : [];
  const edit: Edit =
    choice === "reset"
      ? { type: "reset" }
      : choice === "free"
        ? { type: "free" }
        : { type: "busy", kind: choice, ...(whole ? {} : hours), ...(note.trim() ? { note: note.trim() } : {}) };
  const hoursValid = whole || choice === "free" || choice === "reset" || hours.from < hours.to;
  const applied = role && dates.length && hoursValid ? applyToDates(draft, dates, edit, role) : null;
  const collisions = applied ? newConflicts(dates, ctx, { ...ctx, layers: applied }) : [];
  const collisionLabels = collisions.flatMap(({ date, ids }) =>
    ids.map((id) => {
      const booking = view(date).bookings.find((b) => b.id === id);
      return `${dayLabel(date)} ${booking ? hourLabel(booking.from) : ""}`;
    }),
  );

  const rows = listExceptions(draft, today);
  const ownsRow = (row: (typeof rows)[number]) =>
    role === "school" ? row.type === "dayOff" || row.kind === "school" : role === "operator" && row.type === "block" && row.kind === "maintenance";

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
      <div className="min-w-0 space-y-4">
        <p className="text-sm text-muted-foreground">
          {role
            ? "Kliknij pierwszy dzień, potem ostatni — zaznaczysz zakres. Kliknij dwukrotnie dzień, żeby zobaczyć jego tydzień z godzinami."
            : "Kliknij dwukrotnie dzień, żeby zobaczyć jego tydzień z godzinami."}
        </p>
        <div className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
          {months.map((month) => {
            const days = monthDays(month);
            return (
              <section key={month} aria-label={monthLabel(month)}>
                <h3 className="mb-1 text-sm font-semibold capitalize">{monthLabel(month)}</h3>
                <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] text-muted-foreground">
                  {WEEKDAYS_SHORT.map((d) => (
                    <span key={d} aria-hidden>
                      {d[0]}
                    </span>
                  ))}
                  {Array.from({ length: weekday(days[0]) - 1 }, (_, i) => (
                    <span key={i} />
                  ))}
                  {days.map((date) => {
                    const v = view(date);
                    const past = date < today;
                    const summary = `${dayLabel(date)}: ${v.label}${v.holiday ? ` · ${v.holiday}` : ""}${v.note ? ` · ${v.note}` : ""}${v.bookings.length ? ` · ${v.bookings.length} ${plural(v.bookings.length, "rezerwacja", "rezerwacje", "rezerwacji")}` : ""}`;
                    return (
                      <button
                        key={date}
                        type="button"
                        onClick={() => click(date)}
                        onDoubleClick={() => {
                          clear();
                          onOpenWeek(date);
                        }}
                        onMouseEnter={() => setHover(date)}
                        title={summary}
                        aria-label={summary}
                        aria-pressed={inSelection(date)}
                        className={`relative aspect-square rounded-[3px] text-[10px] leading-none font-medium ring-1 ring-black/10 ring-inset ${TONE_CLASS[v.tone].cell} ${past ? "opacity-35" : "hover:ring-2 hover:ring-primary"} ${inSelection(date) ? "ring-2 ring-primary ring-offset-1" : ""} ${date === today ? "font-black underline" : ""} ${v.holiday ? "italic" : ""}`}
                      >
                        {Number(date.slice(8))}
                        {v.bookings.length > 0 && !past && (
                          <span
                            className={`absolute right-0.5 bottom-0.5 size-1 rounded-full ${v.conflicts.length ? "bg-(--cal-conflict)" : "bg-(--cal-booked)"}`}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>

        <Card className="gap-3 p-4">
          <h3 className="font-semibold">Wyjątki od stałego planu ({rows.length})</h3>
          {rows.length === 0 && <p className="text-sm text-muted-foreground">Brak zaplanowanych wyjątków.</p>}
          <ul className="divide-y text-sm">
            {rows.map((row) => {
              const r = row.type === "dayOff" ? { fromDate: row.from, toDate: row.to, hours: null } : blockRange(row.block);
              const label =
                row.type === "dayOff" ? "Dzień wolny od lekcji" : row.kind === "school" ? "Zajęte przez szkołę" : "Przerwa techniczna";
              const tone = row.type === "dayOff" ? "open" : row.kind;
              const key = row.type === "dayOff" ? `off-${row.from}` : `${row.kind}-${row.block.id ?? row.block.from}`;
              return (
                <li key={key} className="flex items-center gap-3 py-2">
                  <span className={`size-3 shrink-0 rounded-sm ring-1 ring-black/20 ${TONE_CLASS[tone].dot}`} aria-hidden />
                  <button
                    type="button"
                    onClick={() => onOpenWeek(r.fromDate)}
                    className="w-44 shrink-0 text-left font-medium underline-offset-4 hover:underline"
                  >
                    {rangeLabel(r.fromDate, r.toDate)}
                  </button>
                  <span className="flex-1">
                    {label}
                    {r.hours && ` ${r.hours}`}
                    {row.type === "block" && row.block.note_public && (
                      <span className="text-muted-foreground"> · {row.block.note_public}</span>
                    )}
                  </span>
                  {ownsRow(row) && (
                    <Button
                      variant="ghost"
                      size="icon-lg"
                      aria-label={`Usuń: ${label}, ${rangeLabel(r.fromDate, r.toDate)}`}
                      onClick={() =>
                        setDraft(
                          row.type === "dayOff"
                            ? removeDaysOff(draft, row.from, row.to)
                            : removeBlock(draft, row.kind, row.block.id!),
                        )
                      }
                    >
                      <Trash2 />
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      {role && (
        <Card className="h-fit gap-4 p-4 xl:sticky xl:top-4">
          <h2 className="flex items-center gap-2 font-semibold">
            <CalendarRange className="size-4" aria-hidden /> Zaznaczenie
          </h2>
          {range ? (
            <div className="flex items-center justify-between rounded-lg bg-muted p-3 text-sm">
              <span>
                <strong>{rangeLabel(range.from, range.to)}</strong>
                <span className="block text-muted-foreground">
                  {anchor ? "Wybierz dzień końcowy" : `${dates.length} ${plural(dates.length, "dzień", "dni", "dni")} do zmiany`}
                </span>
              </span>
              <Button variant="ghost" size="icon-lg" aria-label="Wyczyść zaznaczenie" onClick={clear}>
                <X />
              </Button>
            </div>
          ) : (
            <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
              Kliknij dzień w kalendarzu{role === "school" && templates.length ? " albo wybierz przerwę" : ""}.
            </p>
          )}
          {range && !anchor && (
            <Button variant="outline" className="h-11" onClick={() => onOpenWeek(range.from)}>
              <Clock aria-hidden /> Ustaw godziny w widoku tygodnia
            </Button>
          )}

          {role === "school" && templates.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Przerwy w nauce</p>
              <div className="flex flex-wrap gap-2">
                {templates.map((t) => (
                  <button
                    key={t.name}
                    type="button"
                    onClick={() => {
                      setRange({ from: t.from < today ? today : t.from, to: t.to });
                      setAnchor(null);
                      setChoice("free");
                    }}
                    className="rounded-full border px-3 py-1.5 text-xs font-medium hover:bg-muted"
                  >
                    {t.name} <span className="text-muted-foreground">({rangeLabel(t.from, t.to)})</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <fieldset className="space-y-2">
            <legend className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Co się dzieje</legend>
            {CHOICES[role].map((c) => (
              <label
                key={c.key}
                className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm ${choice === c.key ? "border-primary ring-1 ring-primary" : ""}`}
              >
                <input type="radio" name="calendar-choice" checked={choice === c.key} onChange={() => setChoice(c.key)} />
                {c.label}
              </label>
            ))}
          </fieldset>

          {(choice === "school" || choice === "maintenance") && (
            <div className="space-y-2 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={whole} onChange={(e) => setWhole(e.target.checked)} /> Cały dzień
              </label>
              {!whole && (
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    Od
                    <input type="time" step={900} value={hours.from} onChange={(e) => setHours({ ...hours, from: e.target.value })} className="h-10 w-full rounded-md border px-2" />
                  </label>
                  <label className="space-y-1">
                    Do
                    <input type="time" step={900} value={hours.to} onChange={(e) => setHours({ ...hours, to: e.target.value })} className="h-10 w-full rounded-md border px-2" />
                  </label>
                </div>
              )}
              {!hoursValid && <p className="text-destructive">Koniec musi być po początku.</p>}
              <label className="block space-y-1">
                Opis widoczny dla mieszkańców
                <input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="np. Zawody szkolne" className="h-10 w-full rounded-md border px-2" />
              </label>
            </div>
          )}
          {(choice === "school" || choice === "free") && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={weekdaysOnly} onChange={(e) => setWeekdaysOnly(e.target.checked)} /> Tylko dni robocze (pn–pt)
            </label>
          )}

          {collisionLabels.length > 0 && (
            <div className="space-y-1 rounded-lg border border-(--cal-conflict)/30 bg-(--cal-conflict)/5 p-3 text-sm">
              <p className="flex items-center gap-2 font-semibold text-(--cal-conflict)">
                <TriangleAlert className="size-4" aria-hidden /> {collisionLabels.length}{" "}
                {plural(collisionLabels.length, "rezerwacja do przeniesienia", "rezerwacje do przeniesienia", "rezerwacji do przeniesienia")}
              </p>
              <p className="text-xs text-muted-foreground">
                {collisionLabels.slice(0, 5).join(" · ")}
                {collisionLabels.length > 5 && " …"}
              </p>
            </div>
          )}

          <Button
            className="h-12"
            disabled={!applied}
            onClick={() => {
              if (!applied) return;
              setDraft(applied);
              clear();
            }}
          >
            {dates.length ? `Zastosuj do ${dates.length} ${plural(dates.length, "dnia", "dni", "dni")}` : "Zastosuj"}
          </Button>
          <p className="text-xs text-muted-foreground">Zmiany trafią do obiektu dopiero po kliknięciu „Zapisz” na dole ekranu.</p>
        </Card>
      )}
    </div>
  );
}
