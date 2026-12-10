import Form from "next/form";
import { CalendarDays, MapPin, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDay } from "@/lib/format";
import { CTA_CLASS } from "../ui";
import { searchDates } from "./query";

const SELECT_CLASS = "h-11 w-full min-w-0 rounded-md bg-transparent pr-2 text-base font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export function SearchPanel({ weekStart }: { readonly weekStart: string }) {
  return (
    <Form action="/szukaj" className="flex min-w-0 flex-col gap-3">
      <div className="divide-y divide-border overflow-hidden rounded-xl bg-secondary px-4">
        <div className="flex items-center gap-3 py-2">
          <Search className="size-5 shrink-0" aria-hidden />
          <div className="min-w-0 flex-1">
            <Label htmlFor="home-query" className="text-xs text-muted-foreground">Szukaj</Label>
            <Input id="home-query" name="q" placeholder="Obiekt, ulica lub dyscyplina" maxLength={200} className="h-11 min-w-0 border-0 bg-transparent! px-0 text-base font-semibold shadow-none" />
          </div>
        </div>
        <div className="flex items-center gap-3 py-2">
          <MapPin className="size-5 shrink-0" aria-hidden />
          <div className="min-w-0 flex-1">
            <Label htmlFor="home-distance" className="text-xs text-muted-foreground">Gdzie</Label>
            <select id="home-distance" name="distance_km" defaultValue="" className={SELECT_CLASS}>
              <option value="">Lublin · cała okolica</option>
              <option value="1">W pobliżu · do 1 km</option>
              <option value="3">W pobliżu · do 3 km</option>
              <option value="5">W pobliżu · do 5 km</option>
            </select>
          </div>
        </div>
        <div className="flex items-center gap-3 py-2">
          <CalendarDays className="size-5 shrink-0" aria-hidden />
          <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_6.5rem] gap-2">
            <div className="min-w-0">
              <Label htmlFor="home-date" className="text-xs text-muted-foreground">Od kiedy</Label>
              <select id="home-date" name="date_from" defaultValue={weekStart} className={SELECT_CLASS}>
                {searchDates(weekStart).map((date) => <option key={date} value={date}>{formatDay(`${date}T12:00:00Z`)}</option>)}
                <option value="weekend">Weekend</option>
              </select>
            </div>
            <div className="min-w-0">
              <Label htmlFor="home-time" className="text-xs text-muted-foreground">Godzina od</Label>
              <Input id="home-time" name="time_from" type="time" defaultValue="17:00" className="h-11 w-full min-w-0 border-0 bg-transparent! px-0 text-base font-semibold shadow-none" />
            </div>
          </div>
        </div>
      </div>
      <Button type="submit" className={`${CTA_CLASS} gap-2 px-2 text-[15px] sm:text-base`}>
        <Search className="size-5 shrink-0" aria-hidden /> Szukaj wolnych terminów
      </Button>
    </Form>
  );
}
