"use client";

import { CalendarRange } from "lucide-react";
import { useId, useState } from "react";
import type { DateRange } from "react-day-picker";
import { pl } from "react-day-picker/locale";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerFooter, DrawerHeader, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SERIES_FROM, SERIES_START_TIMES, SERIES_TO } from "@/lib/mock/series";
import { CTA_CLASS } from "../ui";

const WEEKDAYS = ["pn", "wt", "śr", "czw", "pt", "sb", "nd"] as const;
const RANGE_FORMAT = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "short", timeZone: "Europe/Warsaw" });

const INITIAL_RANGE: DateRange = { from: new Date("2026-12-15T12:00:00Z"), to: new Date("2027-01-28T12:00:00Z") };

/** Wybór dni tygodnia, godzin i zakresu dat (Calendar w Drawer). */
interface SeriesFormProps {
  readonly weekdays: string[];
  readonly onWeekdaysChange: (days: string[]) => void;
  readonly time: string;
  readonly onTimeChange: (time: string) => void;
  readonly range?: DateRange;
  readonly onRangeChange: (range: DateRange | undefined) => void;
}

export function SeriesForm({ weekdays, onWeekdaysChange, time, onTimeChange, range, onRangeChange }: SeriesFormProps) {
  const timeId = useId();
  const [draft, setDraft] = useState(range);
  const rangeLabel = range?.from && range.to ? `${RANGE_FORMAT.format(range.from)} – ${RANGE_FORMAT.format(range.to)}` : "Wybierz zakres";

  return (
    <div className="flex flex-col gap-5 px-4">
      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="mb-2 text-sm font-semibold">Dni tygodnia</legend>
        <ToggleGroup type="multiple" value={weekdays} onValueChange={onWeekdaysChange} spacing={1} className="mk-scroll-x flex w-full justify-start overflow-x-auto" aria-label="Dni tygodnia">
          {WEEKDAYS.map((d) => (
            <ToggleGroupItem key={d} value={d} className="h-12 min-w-11 flex-1 px-0 rounded-[var(--radius)] border border-border text-sm font-semibold data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">
              {d}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor={timeId} className="text-sm font-semibold">Godzina</Label>
          <Select value={time} onValueChange={onTimeChange}>
            <SelectTrigger id={timeId} className="h-12! w-full rounded-[var(--radius)] text-base">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SERIES_START_TIMES.map((t) => (
                <SelectItem key={t} value={t}>{t}–{t === "16:30" ? "18:00" : t === "18:00" ? "19:30" : "21:00"}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-sm font-semibold">Zakres dat</span>
          <Drawer onOpenChange={(open) => { if (open) setDraft(range); }}>
            <DrawerTrigger asChild>
              <Button variant="outline" className="h-12 justify-start rounded-[var(--radius)] text-base font-normal" aria-label={`Zakres dat: ${rangeLabel}`}>
                <CalendarRange className="size-5" aria-hidden /> {rangeLabel}
              </Button>
            </DrawerTrigger>
            <DrawerContent>
              <DrawerHeader className="text-left">
                <DrawerTitle className="mk-heading text-xl">Od kiedy do kiedy?</DrawerTitle>
                <DrawerDescription>Wybierz pierwszy i ostatni dzień okresu.</DrawerDescription>
              </DrawerHeader>
              <Calendar
                mode="range"
                locale={pl}
                timeZone="Europe/Warsaw"
                defaultMonth={INITIAL_RANGE.from}
                selected={draft}
                onSelect={setDraft}
                disabled={{ before: new Date(`${SERIES_FROM}T00:00:00+01:00`), after: new Date(`${SERIES_TO}T00:00:00+01:00`) }}
                className="mx-auto [--cell-size:--spacing(11)]"
              />
              <DrawerFooter>
                <DrawerClose asChild>
                  <Button className={CTA_CLASS} disabled={!draft?.from || !draft.to} onClick={() => onRangeChange(draft)}>Zastosuj zakres</Button>
                </DrawerClose>
              </DrawerFooter>
            </DrawerContent>
          </Drawer>
        </div>
      </div>
    </div>
  );
}
