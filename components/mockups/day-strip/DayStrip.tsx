"use client";

import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { warsaw } from "@/lib/mock/clock";
import { formatDay } from "@/lib/format";

interface DayStripProps {
  readonly dates: readonly string[];
  readonly value: string;
  readonly onChange: (date: string) => void;
}

/** Pasek 7 dni ze strzałkami. Strzałki przesuwają wybór o dzień. */
export function DayStrip({ dates, value, onChange }: DayStripProps) {
  const index = dates.indexOf(value);
  const strip = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const row = strip.current;
    const active = row?.querySelector('[data-state="on"]');
    if (!row || !active) return;

    const container = row.getBoundingClientRect();
    const item = active.getBoundingClientRect();
    if (item.right > container.right) row.scrollLeft += item.right - container.right;
    if (item.left < container.left) row.scrollLeft -= container.left - item.left;
  }, [value]);
  const step = (delta: number) => {
    const next = dates[index + delta];
    if (next) onChange(next);
  };

  return (
    <div className="flex items-center gap-1">
      <Button variant="ghost" size="icon-lg" className="size-11 shrink-0 rounded-full" onClick={() => step(-1)} disabled={index <= 0} aria-label="Poprzedni dzień">
        <ChevronLeft className="size-5" />
      </Button>
      <ToggleGroup
        ref={strip}
        type="single"
        value={value}
        onValueChange={(v) => v && onChange(v)}
        spacing={1}
        className="mk-scroll-x flex flex-1 overflow-x-auto"
        aria-label="Dzień"
      >
        {dates.map((date) => {
          const [weekday, day] = formatDay(warsaw(date, "12:00")).split(" ");
          return (
            <ToggleGroupItem
              key={date}
              value={date}
              aria-label={formatDay(warsaw(date, "12:00"))}
              className="h-14 min-w-11 flex-1 flex-col gap-0 rounded-[var(--radius)] px-1 text-xs data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
            >
              <span className="uppercase">{weekday}</span>
              <span className="text-base font-bold">{day}</span>
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>
      <Button variant="ghost" size="icon-lg" className="size-11 shrink-0 rounded-full" onClick={() => step(1)} disabled={index >= dates.length - 1} aria-label="Następny dzień">
        <ChevronRight className="size-5" />
      </Button>
    </div>
  );
}
