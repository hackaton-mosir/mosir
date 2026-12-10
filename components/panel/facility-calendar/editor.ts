/**
 * Facility calendar editor: pure rules behind /panel/obiekty/[id]/kalendarz.
 *
 * The calendar is three settings layered on the fixed weekly school plan:
 * school days off (date list), school blocks and maintenance blocks (date
 * blocks, facility-local "YYYY-MM-DDTHH:mm", intervals [from, to)). The
 * editor keeps a draft of those settings; every view is derived from it, so
 * the UI previews exactly what the server will rebuild after saving.
 */

import { warsawParts } from "@/lib/format";

export type Rule = { days: number[]; from: string; to: string };
export type Block = { id?: string; from: string; to: string; note_internal?: string; note_public?: string };
/** The editable settings. */
export type Layers = { daysOff: string[]; school: Block[]; maintenance: Block[] };
/** Read-only inputs: fixed weekly plan, opening hours and school blocks from other settings. */
export type Plan = { schoolWeekly: Rule[]; operatorHours: Rule[]; extraSchool: Block[] };
export type Booking = { id: string; start: string; end: string; status: string };
export type Role = "school" | "operator";
export type BlockKind = "school" | "maintenance";

// ---------- local dates & times ----------

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
/** 1 = Monday … 7 = Sunday */
export function weekday(date: string): number {
  const d = new Date(`${date}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}
export const mondayOf = (date: string) => addDays(date, 1 - weekday(date));
export function eachDay(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}
export function monthDays(month: string): string[] {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: last }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
}
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
}
/** "24:00" is the end of the day. */
export const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
export const toHHMM = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
export const hourLabel = (min: number) => toHHMM(min).replace(/^0(?=\d)/, "");
const startOf = (date: string) => `${date}T00:00`;

/** School year (Sep–Jun) shown for a given day; July and August look ahead to the next one. */
export function schoolYear(today: string): { from: string; to: string; months: string[] } {
  const y = Number(today.slice(0, 4));
  const start = Number(today.slice(5, 7)) >= 7 ? y : y - 1;
  return {
    from: `${start}-09-01`,
    to: `${start + 1}-06-30`,
    months: Array.from({ length: 10 }, (_, i) => shiftMonth(`${start}-09`, i)),
  };
}

// ---------- Polish calendar helpers ----------

function easter(year: number): string {
  // Anonymous Gregorian algorithm.
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

const holidayCache = new Map<number, Record<string, string>>();
/** Public holidays in Poland (including Christmas Eve, a public holiday since 2025). */
export function polishHolidays(year: number): Record<string, string> {
  const cached = holidayCache.get(year);
  if (cached) return cached;
  const e = easter(year);
  const holidays = {
    [`${year}-01-01`]: "Nowy Rok",
    [`${year}-01-06`]: "Trzech Króli",
    [e]: "Wielkanoc",
    [addDays(e, 1)]: "Poniedziałek Wielkanocny",
    [`${year}-05-01`]: "Święto Pracy",
    [`${year}-05-03`]: "Święto Konstytucji 3 Maja",
    [addDays(e, 49)]: "Zielone Świątki",
    [addDays(e, 60)]: "Boże Ciało",
    [`${year}-08-15`]: "Wniebowzięcie NMP",
    [`${year}-11-01`]: "Wszystkich Świętych",
    [`${year}-11-11`]: "Święto Niepodległości",
    [`${year}-12-24`]: "Wigilia",
    [`${year}-12-25`]: "Boże Narodzenie",
    [`${year}-12-26`]: "Drugi dzień świąt",
  };
  holidayCache.set(year, holidays);
  return holidays;
}

export type Template = { name: string; from: string; to: string };
/** Statutory school breaks that do not depend on the region. */
export function breakTemplates(year: { from: string }): Template[] {
  const start = Number(year.from.slice(0, 4));
  const e = easter(start + 1);
  return [
    { name: "Przerwa świąteczna", from: `${start}-12-23`, to: `${start}-12-31` },
    { name: "Przerwa wiosenna", from: addDays(e, -3), to: addDays(e, 2) },
  ];
}

// ---------- day view ----------

export type SegmentKind = "lessons" | BlockKind;
export type Segment = { from: number; to: number; kind: SegmentKind; note?: string; blockId?: string; own: boolean };
export type Tone = "open" | "after_lessons" | "partial" | "school" | "maintenance" | "closed";
export type LocalBooking = { id: string; from: number; to: number };
export type DayView = {
  date: string;
  tone: Tone;
  label: string;
  note?: string;
  holiday?: string;
  dayOff: boolean;
  segments: Segment[];
  /** Opening hours for residents (operator schedule). */
  window: { from: number; to: number }[];
  freeMinutes: number;
  bookings: LocalBooking[];
  conflicts: string[];
};

export const TONE_LABEL: Record<Tone, string> = {
  open: "Wolne cały dzień",
  after_lessons: "Wolne po lekcjach",
  partial: "Częściowo zajęte",
  school: "Szkoła — cały dzień",
  maintenance: "Przerwa techniczna",
  closed: "Zamknięte",
};

/** Part of a block that falls on a date, in minutes from midnight. */
export function clip(block: Block, date: string): { from: number; to: number } | null {
  const dayStart = startOf(date);
  const dayEnd = startOf(addDays(date, 1));
  const from = block.from > dayStart ? block.from : dayStart;
  const to = block.to < dayEnd ? block.to : dayEnd;
  if (from >= to) return null;
  return { from: toMin(from.slice(11)), to: to === dayEnd ? 1440 : toMin(to.slice(11)) };
}

const rulesOn = (rules: Rule[], date: string) =>
  rules.filter((r) => r.days.includes(weekday(date))).map((r) => ({ from: toMin(r.from), to: toMin(r.to) }));

function covered(intervals: { from: number; to: number }[], window: { from: number; to: number }) {
  const parts = intervals
    .map((i) => ({ from: Math.max(i.from, window.from), to: Math.min(i.to, window.to) }))
    .filter((i) => i.from < i.to)
    .sort((a, b) => a.from - b.from);
  let total = 0, cursor = window.from;
  for (const p of parts) {
    if (p.to <= cursor) continue;
    total += p.to - Math.max(p.from, cursor);
    cursor = p.to;
  }
  return total;
}

/** Bookings that still occupy the facility, grouped by local day (split at midnight). */
export function localBookings(bookings: Booking[]): Map<string, LocalBooking[]> {
  const out = new Map<string, LocalBooking[]>();
  for (const b of bookings) {
    if (b.status !== "active" && b.status !== "conflicted") continue;
    const s = warsawParts(b.start), e = warsawParts(b.end);
    const pad = (n: number) => String(n).padStart(2, "0");
    let date = `${s.year}-${pad(s.month)}-${pad(s.day)}`;
    const endDate = `${e.year}-${pad(e.month)}-${pad(e.day)}`;
    let from = s.hour * 60 + s.minute;
    while (date <= endDate) {
      const to = date === endDate ? e.hour * 60 + e.minute : 1440;
      if (to > from) out.set(date, [...(out.get(date) ?? []), { id: b.id, from, to }]);
      date = addDays(date, 1);
      from = 0;
    }
  }
  return out;
}

export type ViewContext = { plan: Plan; layers: Layers; bookings: Map<string, LocalBooking[]>; role: Role | null };

export function viewDay(date: string, ctx: ViewContext): DayView {
  const { plan, layers, role } = ctx;
  const dayOff = layers.daysOff.includes(date);
  const segments: Segment[] = [];
  if (!dayOff) for (const r of rulesOn(plan.schoolWeekly, date)) segments.push({ ...r, kind: "lessons", own: false });
  const add = (blocks: Block[], kind: BlockKind, own: boolean) => {
    for (const b of blocks) {
      const part = clip(b, date);
      if (part) segments.push({ ...part, kind, note: b.note_public, blockId: b.id, own });
    }
  };
  add(layers.school, "school", role === "school");
  add(plan.extraSchool, "school", false);
  add(layers.maintenance, "maintenance", role === "operator");
  segments.sort((a, b) => a.from - b.from || a.to - b.to);

  const window = rulesOn(plan.operatorHours, date);
  const open = window.reduce((n, w) => n + w.to - w.from, 0);
  const busyIn = (kinds: SegmentKind[]) =>
    window.reduce((n, w) => n + covered(segments.filter((s) => kinds.includes(s.kind)), w), 0);
  const busy = busyIn(["lessons", "school", "maintenance"]);
  const extra = segments.filter((s) => s.kind !== "lessons" && window.some((w) => s.from < w.to && w.from < s.to));
  const holiday = polishHolidays(Number(date.slice(0, 4)))[date];

  let tone: Tone;
  let label: string;
  if (!open) {
    tone = "closed";
    label = TONE_LABEL.closed;
  } else if (busy >= open) {
    tone = busyIn(["maintenance"]) >= busyIn(["school", "lessons"]) ? "maintenance" : "school";
    label = TONE_LABEL[tone];
  } else if (extra.length) {
    tone = "partial";
    label = extra
      .map((s) => `${s.kind === "maintenance" ? "Serwis" : "Szkoła"} ${hourLabel(s.from)}–${hourLabel(s.to)}`)
      .join(", ");
  } else if (segments.some((s) => s.kind === "lessons")) {
    tone = "after_lessons";
    const lessons = segments.filter((s) => s.kind === "lessons");
    label = `Lekcje ${hourLabel(lessons[0].from)}–${hourLabel(lessons.at(-1)!.to)}`;
  } else {
    tone = "open";
    label = dayOff ? "Dzień wolny od lekcji" : weekday(date) >= 6 ? "Weekend" : "Bez lekcji";
  }
  const bookings = ctx.bookings.get(date) ?? [];
  return {
    date,
    tone,
    label,
    note: segments.find((s) => s.note)?.note,
    holiday,
    dayOff,
    segments,
    window,
    freeMinutes: open - busy,
    bookings,
    conflicts: bookings.filter((b) => segments.some((s) => b.from < s.to && s.from < b.to)).map((b) => b.id),
  };
}

// ---------- editing ----------

let tmp = 0;
/** Client ids for new blocks; the server replaces ids it does not know. */
const tmpId = () => `new-${Date.now().toString(36)}-${++tmp}`;

/** Removes [from, to) from blocks, splitting any block that straddles the cut. */
export function cut(blocks: Block[], from: string, to: string): Block[] {
  return blocks.flatMap((b) => {
    if (b.to <= from || to <= b.from) return [b];
    const pieces: Block[] = [];
    if (b.from < from) pieces.push({ ...b, to: from });
    if (to < b.to) pieces.push({ ...b, id: pieces.length ? tmpId() : b.id, from: to });
    return pieces;
  });
}

const wholeDays = (b: Block) => b.from.endsWith("T00:00") && b.to.endsWith("T00:00");
/** Joins touching whole-day blocks with the same notes, so a range is stored as one block. */
export function mergeWholeDays(blocks: Block[]): Block[] {
  const sorted = [...blocks].sort((a, b) => a.from.localeCompare(b.from));
  const out: Block[] = [];
  for (const b of sorted) {
    const last = out.at(-1);
    if (last && wholeDays(last) && wholeDays(b) && last.to === b.from &&
      last.note_public === b.note_public && last.note_internal === b.note_internal) {
      out[out.length - 1] = { ...last, to: b.to };
    } else out.push(b);
  }
  return out;
}

export type Edit =
  | { type: "free"; note?: string }
  | { type: "busy"; kind: BlockKind; from?: string; to?: string; note?: string }
  | { type: "reset" };

/** Which edits a role may make: the school owns days off and school blocks, the operator maintenance. */
export const canApply = (role: Role, edit: Edit) =>
  edit.type === "reset" || (edit.type === "free" ? role === "school" : (edit.kind === "school") === (role === "school"));

/** Applies one edit to each date; the role only ever touches its own layers. */
export function applyToDates(layers: Layers, dates: string[], edit: Edit, role: Role): Layers {
  if (!canApply(role, edit)) throw new Error("Ta rola nie może wprowadzić tej zmiany");
  let { daysOff, school, maintenance } = layers;
  for (const date of dates) {
    const dayStart = startOf(date), dayEnd = startOf(addDays(date, 1));
    if (edit.type === "busy" && edit.from && edit.to) {
      const from = `${date}T${edit.from}`;
      const to = edit.to === "24:00" ? dayEnd : `${date}T${edit.to}`;
      const block: Block = { id: tmpId(), from, to, ...(edit.note ? { note_public: edit.note } : {}) };
      if (edit.kind === "school") school = [...cut(school, from, to), block];
      else maintenance = [...cut(maintenance, from, to), block];
      continue;
    }
    // Whole-day edits replace everything the role owns on that date.
    if (role === "school") {
      daysOff = daysOff.filter((d) => d !== date);
      school = cut(school, dayStart, dayEnd);
    } else maintenance = cut(maintenance, dayStart, dayEnd);
    if (edit.type === "free") daysOff = [...daysOff, date];
    if (edit.type === "busy") {
      const block: Block = { id: tmpId(), from: dayStart, to: dayEnd, ...(edit.note ? { note_public: edit.note } : {}) };
      if (edit.kind === "school") school = [...school, block];
      else maintenance = [...maintenance, block];
    }
  }
  return { daysOff: [...new Set(daysOff)].sort(), school: mergeWholeDays(school), maintenance: mergeWholeDays(maintenance) };
}

export function removeBlock(layers: Layers, kind: BlockKind, id: string): Layers {
  return { ...layers, [kind]: layers[kind].filter((b) => b.id !== id) };
}

export function removeDaysOff(layers: Layers, from: string, to: string): Layers {
  return { ...layers, daysOff: layers.daysOff.filter((d) => d < from || d > to) };
}

// ---------- listing, diff, conflicts ----------

export type ExceptionRow =
  | { type: "dayOff"; from: string; to: string }
  | { type: "block"; kind: BlockKind; block: Block };

/** Upcoming exceptions from the weekly plan; consecutive days off are grouped. */
export function listExceptions(layers: Layers, today: string): ExceptionRow[] {
  const rows: (ExceptionRow & { sort: string })[] = [];
  let run: { from: string; to: string } | null = null;
  for (const d of [...layers.daysOff].sort().filter((d) => d >= today)) {
    if (run && addDays(run.to, 1) === d) run.to = d;
    else {
      if (run) rows.push({ type: "dayOff", ...run, sort: run.from });
      run = { from: d, to: d };
    }
  }
  if (run) rows.push({ type: "dayOff", ...run, sort: run.from });
  for (const kind of ["school", "maintenance"] as const) {
    for (const block of layers[kind]) if (block.to > startOf(today)) rows.push({ type: "block", kind, block, sort: block.from });
  }
  rows.sort((a, b) => a.sort.localeCompare(b.sort));
  return rows.map((row) => {
    const { sort, ...rest } = row;
    void sort;
    return rest as ExceptionRow;
  });
}

/** Display range for a block: "17 grudnia, 17:00–20:00" style pieces, end inclusive for whole days. */
export function blockRange(block: Block): { fromDate: string; toDate: string; hours: string | null } {
  const fromDate = block.from.slice(0, 10);
  if (wholeDays(block)) return { fromDate, toDate: addDays(block.to.slice(0, 10), -1), hours: null };
  const toDate = block.to.slice(0, 10);
  return { fromDate, toDate, hours: `${hourLabel(toMin(block.from.slice(11)))}–${hourLabel(toMin(block.to.slice(11)))}` };
}

const norm = (layers: Layers) => ({
  daysOff: JSON.stringify([...layers.daysOff].sort()),
  school: JSON.stringify([...layers.school].sort((a, b) => a.from.localeCompare(b.from))),
  maintenance: JSON.stringify([...layers.maintenance].sort((a, b) => a.from.localeCompare(b.from))),
});
export type LayerKey = keyof Layers;
export function changedLayers(saved: Layers, draft: Layers): LayerKey[] {
  const a = norm(saved), b = norm(draft);
  return (["daysOff", "school", "maintenance"] as const).filter((k) => a[k] !== b[k]);
}

/** Days whose derived view differs between the saved and draft calendars. */
export function changedDays(dates: string[], saved: ViewContext, draft: ViewContext): string[] {
  const sig = (v: DayView) => JSON.stringify([v.dayOff, v.segments.map(({ from, to, kind, note }) => [from, to, kind, note])]);
  return dates.filter((d) => sig(viewDay(d, saved)) !== sig(viewDay(d, draft)));
}

/** Bookings the draft would newly collide with (they get a rebooking offer after saving). */
export function newConflicts(dates: string[], saved: ViewContext, draft: ViewContext): { date: string; ids: string[] }[] {
  return dates
    .map((date) => {
      const before = new Set(viewDay(date, saved).conflicts);
      return { date, ids: viewDay(date, draft).conflicts.filter((id) => !before.has(id)) };
    })
    .filter((c) => c.ids.length);
}
