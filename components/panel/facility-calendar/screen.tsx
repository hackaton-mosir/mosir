"use client";

/**
 * Staff calendar on /panel/obiekty/[id]/grafiki. The school director marks
 * school time and days off, the MOSiR operator marks maintenance; both see
 * the whole picture. Main view: school year; `?tydzien=<monday>` opens a week.
 * Saving writes the changed facility settings with optimistic versions; the
 * server then rebuilds the calendar and offers colliding bookings a new slot (S3).
 */

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { z } from "zod";
import {
  SettingsResponseSchema,
  UpdateSettingResponseSchema,
  WeekViewSchema,
  type SettingsResponse,
  type WeekView as WeekData,
} from "@/src/contracts/api";
import { api, facilityPath } from "../api";
import { conflictMessage, isPlanData } from "../settings-values";
import { SettingCard } from "../settings";
import { localDate } from "../calendar-values";
import { ErrorState, FacilityHeading, FacilityNav, LoadingState } from "../shared";
import { useResource } from "../use-resource";
import { calendarVars } from "./colors";
import {
  addDays,
  breakTemplates,
  changedLayers,
  eachDay,
  localBookings,
  mondayOf,
  newConflicts,
  schoolYear,
  viewDay,
  type DayView,
  type Layers,
  type Plan,
  type Role,
  type ViewContext,
} from "./editor";
import { Legend, SaveBar } from "./parts";
import { WeekView } from "./week-view";
import { YearView } from "./year-view";

const BlocksSchema = z.array(
  z.object({ id: z.string().optional(), from: z.string(), to: z.string(), note_internal: z.string().optional(), note_public: z.string().optional() }),
);
const RulesSchema = z.array(z.object({ days: z.array(z.number()), from: z.string(), to: z.string() }));
const DatesSchema = z.array(z.string());

type Model = { plan: Plan; layers: Layers; role: Role | null; keys: Record<keyof Layers, { key: string; version: number } | null> };

/** Reads the calendar layers out of the facility settings. */
function toModel(settings: SettingsResponse): Model {
  const { keys, schoolWeekly } = settings.calendar;
  const item = (key: string | null) => (key ? settings.items.find((i) => i.key === key) : undefined);
  const school = item(keys.schoolBlocks[0] ?? null);
  const maintenance = item(keys.maintenance);
  const daysOff = item(keys.schoolDaysOff);
  const ref = (i: typeof school) => (i ? { key: i.key, version: i.version } : null);
  return {
    plan: {
      schoolWeekly,
      operatorHours: RulesSchema.parse(item(keys.operatorHours)?.value ?? []),
      extraSchool: keys.schoolBlocks.slice(1).flatMap((k) => BlocksSchema.parse(item(k)?.value ?? [])),
    },
    layers: {
      daysOff: DatesSchema.parse(daysOff?.value ?? []),
      school: BlocksSchema.parse(school?.value ?? []),
      maintenance: BlocksSchema.parse(maintenance?.value ?? []),
    },
    role: school?.editable ? "school" : maintenance?.editable ? "operator" : null,
    keys: { daysOff: ref(daysOff), school: ref(school), maintenance: ref(maintenance) },
  };
}

export function FacilityCalendarScreen({ id }: { id: string }) {
  const settings = useResource(`${facilityPath(id)}/settings`, SettingsResponseSchema);
  return (
    <>
      <FacilityHeading id={id} title="Grafiki i dane obiektu">
        <p className="text-muted-foreground">Kiedy obiekt jest wolny dla mieszkańców, a kiedy zajmuje go szkoła lub serwis. Niżej dane, o które prosi plan obiektu.</p>
      </FacilityHeading>
      <FacilityNav id={id} active="grafiki" />
      {settings.error !== undefined && <ErrorState error={settings.error} retry={settings.refresh} />}
      {settings.data ? <CalendarData id={id} settings={settings.data} refreshSettings={settings.refresh} /> : !settings.error && <LoadingState />}
      {settings.data && <PlanData id={id} settings={settings.data} refresh={settings.refresh} />}
    </>
  );
}

/** Extra schedules and fields declared by the plan (extra_schedules, extra_fields). */
function PlanData({ id, settings, refresh }: { id: string; settings: SettingsResponse; refresh: () => void }) {
  const items = settings.items.filter((item) => isPlanData(item.key));
  if (!items.length) return null;
  return (
    <section aria-labelledby="plan-data" className="mt-10 max-w-4xl space-y-4">
      <div>
        <h2 id="plan-data" className="mk-heading text-2xl">Dodatkowe grafiki i pola</h2>
        <p className="text-sm text-muted-foreground">Plan obiektu korzysta z tych danych w regułach (np. dyżury ratowników, limity). Zmiana działa od razu, bez publikowania planu.</p>
      </div>
      {items.map((item) => <SettingCard key={`${id}-${item.key}-${item.version}`} item={item} id={id} refresh={refresh} />)}
    </section>
  );
}

function CalendarData({ id, settings, refreshSettings }: { id: string; settings: SettingsResponse; refreshSettings: () => void }) {
  const today = localDate(settings.serverNow);
  const year = useMemo(() => schoolYear(today), [today]);
  const bookings = useResource(`${facilityPath(id)}/reservations?from=${today}&to=${addDays(year.to, 1)}`, WeekViewSchema);
  const model = useMemo(() => {
    try {
      return toModel(settings);
    } catch {
      return new Error("Nie udało się odczytać ustawień kalendarza. Odśwież stronę.");
    }
  }, [settings]);
  if (model instanceof Error)
    return (
      <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
        {model.message}
      </p>
    );
  if (bookings.error !== undefined) return <ErrorState error={bookings.error} retry={bookings.refresh} />;
  if (!bookings.data) return <LoadingState />;
  return (
    <CalendarEditor
      // Fresh draft whenever the saved settings change.
      key={JSON.stringify(model.keys)}
      id={id}
      model={model}
      today={today}
      year={year}
      bookings={bookings.data.occurrences}
      refresh={() => {
        refreshSettings();
        bookings.refresh();
      }}
    />
  );
}

function CalendarEditor({
  id,
  model,
  today,
  year,
  bookings,
  refresh,
}: {
  id: string;
  model: Model;
  today: string;
  year: ReturnType<typeof schoolYear>;
  bookings: WeekData["occurrences"];
  refresh: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [draft, setDraft] = useState(model.layers);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>();

  const byDay = useMemo(() => localBookings(bookings), [bookings]);
  const savedCtx: ViewContext = useMemo(() => ({ plan: model.plan, layers: model.layers, bookings: byDay, role: model.role }), [model, byDay]);
  const draftCtx: ViewContext = useMemo(() => ({ ...savedCtx, layers: draft }), [savedCtx, draft]);
  const dates = useMemo(() => eachDay(year.from, year.to), [year]);
  const views = useMemo(() => new Map(dates.map((d) => [d, viewDay(d, draftCtx)])), [dates, draftCtx]);
  const view = (date: string): DayView => views.get(date) ?? viewDay(date, draftCtx);

  const dirty = changedLayers(model.layers, draft);
  const { changed, conflicts } = useMemo(() => {
    if (!dirty.length) return { changed: [], conflicts: 0 };
    const future = dates.filter((d) => d >= today);
    const saved = new Map(future.map((d) => [d, viewDay(d, savedCtx)]));
    const sig = (v: DayView) => JSON.stringify([v.dayOff, v.segments.map(({ from, to, kind, note }) => [from, to, kind, note])]);
    return {
      changed: future.filter((d) => sig(saved.get(d)!) !== sig(views.get(d)!)),
      conflicts: newConflicts(future, savedCtx, draftCtx).reduce((n, c) => n + c.ids.length, 0),
    };
  }, [dirty.length, dates, today, savedCtx, draftCtx, views]);

  useEffect(() => {
    if (!dirty.length) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty.length]);

  const weekParam = params.get("tydzien");
  const firstWeek = mondayOf(year.from);
  const lastWeek = mondayOf(year.to);
  const week = weekParam && /^\d{4}-\d{2}-\d{2}$/.test(weekParam) ? mondayOf(weekParam) : null;
  const go = (monday: string | null, replace = false) => {
    const url = monday ? `${pathname}?tydzien=${monday}` : pathname;
    if (replace) router.replace(url, { scroll: false });
    else router.push(url, { scroll: false });
  };

  async function save() {
    setSaving(true);
    setError(undefined);
    let total = 0;
    try {
      for (const layer of dirty) {
        const ref = model.keys[layer];
        if (!ref) throw new Error("Ten obiekt nie ma ustawienia dla tej zmiany.");
        const result = await api(`${facilityPath(id)}/settings/${encodeURIComponent(ref.key)}`, UpdateSettingResponseSchema, {
          method: "PUT",
          body: JSON.stringify({ value: draft[layer], expectedVersion: ref.version }),
        });
        total += result.conflicts;
      }
      toast.success(total > 0 ? `Kalendarz zapisany. ${conflictMessage(total)}.` : "Kalendarz zapisany");
      refresh();
    } catch (e) {
      setError(e);
      setSaving(false);
    }
  }

  return (
    <div style={calendarVars()} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {model.role === "school"
            ? "Jako szkoła oznaczasz zajęcia szkolne i dni bez lekcji."
            : model.role === "operator"
              ? "Jako operator MOSiR oznaczasz przerwy techniczne. Czas szkoły zmienia dyrekcja."
              : "Podgląd kalendarza."}
        </p>
        <Legend />
      </div>
      {error !== undefined && <ErrorState error={error} retry={refresh} />}
      {week ? (
        <WeekView
          key={`${week}`}
          today={today}
          role={model.role}
          ctx={draftCtx}
          view={view}
          week={week}
          canPrev={week > firstWeek}
          canNext={week < lastWeek}
          setWeek={(monday) => go(monday, true)}
          setDraft={setDraft}
          onBack={() => go(null)}
        />
      ) : (
        <YearView
          today={today}
          months={year.months}
          role={model.role}
          ctx={draftCtx}
          view={view}
          templates={breakTemplates(year).filter((t) => t.to >= today)}
          setDraft={setDraft}
          onOpenWeek={(date) => go(mondayOf(date))}
        />
      )}
      <SaveBar changed={changed} conflicts={conflicts} busy={saving} onReset={() => setDraft(model.layers)} onSave={save} />
    </div>
  );
}
