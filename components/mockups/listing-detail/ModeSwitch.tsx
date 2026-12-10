import Link from "next/link";

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface ModeSwitchProps {
  readonly mode: "once" | "weekly";
  readonly onceHref: string;
  readonly weeklyHref: string;
}

/** Przełącznik Jednorazowo / Co tydzień — każda zakładka to osobny ekran makiety. */
export function ModeSwitch({ mode, onceHref, weeklyHref }: ModeSwitchProps) {
  const triggerClass =
    "h-11 flex-1 rounded-[calc(var(--radius)-4px)] text-sm font-semibold data-[state=active]:bg-background data-[state=active]:text-foreground";
  return (
    <Tabs value={mode} className="px-4">
      <TabsList className="h-13! w-full rounded-[var(--radius)] bg-secondary p-1">
        <TabsTrigger value="once" asChild className={triggerClass}>
          <Link href={onceHref}>Jednorazowo</Link>
        </TabsTrigger>
        <TabsTrigger value="weekly" asChild className={triggerClass}>
          <Link href={weeklyHref}>Co tydzień</Link>
        </TabsTrigger>
      </TabsList>
    </Tabs>
  );
}
