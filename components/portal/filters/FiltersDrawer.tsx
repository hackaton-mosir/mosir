"use client";

import { useId, useRef, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerFooter, DrawerHeader, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDay, formatDistance, formatPrice } from "@/lib/format";
import type { SearchFilters } from "@/lib/portal/types";
import { AMENITIES, DISCIPLINES, searchDates } from "../search/query";

const SELECT_CLASS = "h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

function FilterSelect({ label, value = "", options, onChange }: {
  label: string; value?: string; options: readonly (readonly [string, string])[]; onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)} className={SELECT_CLASS}>
        <option value="">Dowolne</option>
        {value && !options.some(([key]) => key === value) && <option value={value}>{value}</option>}
        {options.map(([key, text]) => <option value={key} key={key}>{text}</option>)}
      </select>
    </div>
  );
}

export function FiltersDrawer({ filters, weekStart, onApply }: {
  readonly filters: SearchFilters; readonly weekStart: string; readonly onApply: (filters: SearchFilters) => void;
}) {
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [draft, setDraft] = useState(filters);
  const update = (patch: Partial<SearchFilters>) => setDraft((current) => ({ ...current, ...patch }));
  const activeCount = [filters.query, filters.dateFrom, filters.timeFrom, filters.type, filters.discipline,
    filters.priceMax !== undefined, filters.distanceKm !== undefined, ...(filters.amenities ?? [])].filter(Boolean).length;

  return (
    <Drawer autoFocus onOpenChange={(open) => { if (open) setDraft(filters); }}>
      <DrawerTrigger asChild>
        <Button ref={triggerRef} variant="secondary" className="h-11 shrink-0 gap-2 rounded-full px-4">
          <SlidersHorizontal className="size-4" aria-hidden /> Filtry{activeCount > 0 ? ` (${activeCount})` : ""}
        </Button>
      </DrawerTrigger>
      <DrawerContent className="mx-auto w-full max-w-2xl" onCloseAutoFocus={(event) => {
        event.preventDefault();
        triggerRef.current?.focus();
      }}>
        <DrawerHeader className="shrink-0 text-left!">
          <DrawerTitle className="mk-heading text-xl">Znajdź wolny termin</DrawerTitle>
          <DrawerDescription>Wybierz dzień, obiekt i warunki rezerwacji.</DrawerDescription>
        </DrawerHeader>
        <div className="grid min-h-0 flex-1 grid-cols-2 gap-4 overflow-y-auto overscroll-contain px-4 pb-4">
          <div className="col-span-2 flex flex-col gap-2">
            <Label htmlFor={`${id}-query`}>Obiekt, ulica lub dyscyplina</Label>
            <Input id={`${id}-query`} value={draft.query ?? ""} maxLength={200} placeholder="np. Husarska" className="h-11" onChange={(event) => update({ query: event.target.value })} />
          </div>
          <FilterSelect label="Data od" value={draft.dateFrom} options={[
            ...searchDates(weekStart).map((date) => [date, formatDay(`${date}T12:00:00Z`)] as const), ["weekend", "Weekend"],
          ]} onChange={(dateFrom) => update({ dateFrom: dateFrom || undefined })} />
          <div className="flex min-w-0 flex-col gap-2">
            <Label htmlFor={`${id}-time`}>Godzina od</Label>
            <Input id={`${id}-time`} type="time" value={draft.timeFrom ?? ""} className="h-11 min-w-0" onChange={(event) => update({ timeFrom: event.target.value || undefined })} />
          </div>
          <FilterSelect label="Cena maks. / h" value={draft.priceMax?.toString()} options={[60, 80, 100, 120, 150].map((price) => [String(price), formatPrice(price)])} onChange={(value) => update({ priceMax: value ? Number(value) : undefined })} />
          <FilterSelect label="Odległość" value={draft.distanceKm?.toString()} options={[1, 3, 5].map((distance) => [String(distance), formatDistance(distance)])} onChange={(value) => update({ distanceKm: value ? Number(value) : undefined })} />
          <FilterSelect label="Typ obiektu" value={draft.type} options={["Orlik", "Sala", "Basen"].map((type) => [type, type])} onChange={(type) => update({ type: type || undefined })} />
          <FilterSelect label="Dyscyplina" value={draft.discipline} options={DISCIPLINES.map((discipline) => [discipline, discipline])} onChange={(discipline) => update({ discipline: discipline || undefined })} />
          <fieldset className="col-span-2 grid grid-cols-2 gap-x-3">
            <legend className="mb-1 text-sm font-semibold">Udogodnienia</legend>
            {AMENITIES.map((amenity) => (
              <Label key={amenity} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-normal">
                <Checkbox className="size-5 shrink-0" checked={draft.amenities?.includes(amenity) ?? false} onCheckedChange={(checked) => update({
                  amenities: checked === true ? [...(draft.amenities ?? []), amenity] : draft.amenities?.filter((item) => item !== amenity),
                })} />
                {amenity}
              </Label>
            ))}
          </fieldset>
        </div>
        <DrawerFooter className="shrink-0 flex-row gap-2 border-t border-border pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Button variant="ghost" className="h-14" onClick={() => setDraft({ sort: filters.sort })}>Wyczyść</Button>
          <DrawerClose asChild><Button className="h-14 flex-1 text-base font-semibold" onClick={() => onApply(draft)}>Pokaż wyniki</Button></DrawerClose>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
