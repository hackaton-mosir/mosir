"use client";

import { SlidersHorizontal } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerFooter, DrawerHeader, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatDay } from "@/lib/format";
import { warsaw } from "@/lib/mock/clock";
import { AMENITIES, DISCIPLINES, SEARCH_DATES, SEARCH_TYPES, findListings, type SearchFilters } from "@/lib/mock/search";

function FilterSelect({ label, value, options, onChange }: { label: string; value: string; options: readonly (readonly [string, string])[]; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value || "wszystkie"} onValueChange={(next) => onChange(next === "wszystkie" ? "" : next)}>
        <SelectTrigger id={id} className="h-11! w-full"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="wszystkie">Dowolne</SelectItem>
          {options.map(([key, text]) => <SelectItem value={key} key={key}>{text}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

interface FiltersDrawerProps {
  readonly filters: SearchFilters;
  readonly onApply: (filters: SearchFilters) => void;
}

export function FiltersDrawer({ filters, onApply }: FiltersDrawerProps) {
  const timeId = useId();
  const [draft, setDraft] = useState(filters);
  const update = (patch: Partial<SearchFilters>) => setDraft((current) => ({ ...current, ...patch }));
  const resultCount = findListings(draft, "najblizej").length;

  return (
    <Drawer onOpenChange={(open) => { if (open) setDraft(filters); }}>
      <DrawerTrigger asChild>
        <Button variant="secondary" className="h-11 gap-2 rounded-full px-4">
          <SlidersHorizontal className="size-4" aria-hidden /> Filtry
        </Button>
      </DrawerTrigger>
      <DrawerContent className="max-h-[88%]">
        <DrawerHeader className="text-left">
          <DrawerTitle className="mk-heading text-xl">Filtry</DrawerTitle>
          <DrawerDescription>Wybierz datę i warunki rezerwacji.</DrawerDescription>
        </DrawerHeader>
        <div className="grid min-h-0 flex-1 grid-cols-2 gap-4 overflow-y-auto px-4 pb-4">
          <FilterSelect label="Data" value={draft.date} options={[
            ...SEARCH_DATES.map((date) => [date, formatDay(warsaw(date, "12:00"))] as const), ["weekend", "Weekend"],
          ]} onChange={(date) => update({ date })} />
          <div className="flex flex-col gap-2">
            <Label htmlFor={timeId}>Godzina od</Label>
            <Input id={timeId} type="time" value={draft.time} className="h-11" onChange={(event) => update({ time: event.target.value })} />
          </div>
          <FilterSelect label="Cena maks. / h" value={draft.price} options={["80", "100", "120", "150"].map((price) => [price, `${price} zł`])} onChange={(price) => update({ price })} />
          <FilterSelect label="Odległość" value={draft.distance} options={["1", "3", "5"].map((distance) => [distance, `${distance} km`])} onChange={(distance) => update({ distance })} />
          <FilterSelect label="Typ obiektu" value={draft.type} options={SEARCH_TYPES.map((type) => [type, type])} onChange={(type) => update({ type })} />
          <FilterSelect label="Dyscyplina" value={draft.discipline} options={DISCIPLINES.map((discipline) => [discipline, discipline])} onChange={(discipline) => update({ discipline })} />
          <fieldset className="col-span-2 grid grid-cols-2 gap-x-2">
            <legend className="mb-1 text-sm font-semibold">Udogodnienia</legend>
            {AMENITIES.map((amenity) => (
              <Label key={amenity} className="flex min-h-11 items-center gap-2 text-sm font-normal">
                <Checkbox checked={draft.amenities.includes(amenity)} onCheckedChange={(checked) => update({
                  amenities: checked ? [...draft.amenities, amenity] : draft.amenities.filter((item) => item !== amenity),
                })} className="size-5" />
                {amenity}
              </Label>
            ))}
          </fieldset>
        </div>
        <DrawerFooter className="flex-row gap-2 border-t border-border">
          <Button variant="ghost" className="h-12" onClick={() => update({ date: "", time: "", price: "", distance: "", type: "", discipline: "", amenities: [] })}>Wyczyść</Button>
          <DrawerClose asChild><Button className="h-12 flex-1" onClick={() => onApply(draft)}>Pokaż wyniki ({resultCount})</Button></DrawerClose>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
