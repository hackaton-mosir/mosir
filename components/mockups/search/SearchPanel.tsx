"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDays, MapPin, Search } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { SEARCH_DATES } from "@/lib/mock/search";
import { SEARCH_SUGGESTIONS } from "@/lib/mock/listings";
import { cn } from "@/lib/utils";
import { CTA_CLASS } from "../ui";

interface SearchPanelProps {
  readonly resultsHref: string;
  readonly className?: string;
}

/** „Gdzie / Od kiedy” jako duże wiersze; podpowiedzi w Command w dolnym arkuszu. */
export function SearchPanel({ resultsHref, className }: SearchPanelProps) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const [query, setQuery] = useState("");
  const suggestionQueries = ["typ=Orlik", "typ=Sala&sport=siatk%C3%B3wka&data=weekend", "typ=Basen&godzina=19%3A00", "q=Czech%C3%B3w&km=1"];

  const search = (value: string) => {
    setOpen(false);
    router.push(value.trim() ? `${resultsHref}?q=${encodeURIComponent(value.trim())}` : resultsHref);
  };

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="overflow-hidden rounded-[var(--radius)] bg-secondary text-secondary-foreground">
        <SearchRow icon={<Search className="size-5" aria-hidden />} label="Szukaj" value={query || "Obiekt, ulica lub dyscyplina"} onClick={() => setOpen(true)} />
        <div className="mx-4 h-px bg-border" />
        <SearchRow icon={<MapPin className="size-5" aria-hidden />} label="Gdzie" value="W pobliżu · Czechów" onClick={() => setOpen(true)} />
        <div className="mx-4 h-px bg-border" />
        <SearchRow icon={<CalendarDays className="size-5" aria-hidden />} label="Od kiedy" value="Dziś, od 18:00" onClick={() => router.push(`${resultsHref}?data=${SEARCH_DATES[0]}`)} />
      </div>
      <Button asChild className={CTA_CLASS}>
        <Link href={query.trim() ? `${resultsHref}?q=${encodeURIComponent(query.trim())}` : resultsHref}>
          <Search className="size-5" aria-hidden /> Szukaj wolnych terminów
        </Link>
      </Button>
      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerContent>
          <DrawerHeader className="text-left">
            <DrawerTitle className="mk-heading text-xl">Czego szukasz?</DrawerTitle>
            <DrawerDescription>Obiekt, dyscyplina, dzielnica albo pora.</DrawerDescription>
          </DrawerHeader>
          <Command className="bg-transparent px-2 pb-6">
            <CommandInput value={query} onValueChange={setQuery} placeholder="np. orlik dziś wieczorem" aria-label="Szukaj" />
            <CommandList>
              <CommandEmpty>Brak podpowiedzi — spróbuj „sala” albo „basen”.</CommandEmpty>
              <CommandGroup heading="Podpowiedzi">
                {SEARCH_SUGGESTIONS.map((s, index) => (
                  <CommandItem key={s} value={s} className="min-h-11" onSelect={() => { setOpen(false); router.push(`${resultsHref}?${suggestionQueries[index]}`); }}>
                    <Search className="size-4" aria-hidden /> {s}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
          <Button className="mx-4 mb-4 h-11" onClick={() => search(query)}>Szukaj</Button>
        </DrawerContent>
      </Drawer>
    </div>
  );
}

function SearchRow({ icon, label, value, onClick }: { icon: React.ReactNode; label: string; value: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
    >
      {icon}
      <span className="flex flex-col">
        <span className="text-xs text-muted-foreground">{label}</span>
        <span className="text-base font-semibold">{value}</span>
      </span>
    </button>
  );
}
