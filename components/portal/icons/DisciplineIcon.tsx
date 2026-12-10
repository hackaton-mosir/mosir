import { CircleDot, Disc3, Feather, Goal, Volleyball, Waves, type LucideIcon } from "lucide-react";

import type { Discipline, FacilityType } from "@/lib/portal/types";

const DISCIPLINE_ICONS: Record<Discipline, LucideIcon> = {
  "piłka nożna": Goal,
  koszykówka: CircleDot,
  siatkówka: Volleyball,
  badminton: Feather,
  pływanie: Waves,
  "tenis stołowy": Disc3,
};

const TYPE_ICONS: Record<FacilityType, LucideIcon> = {
  orlik: Goal,
  sala: Volleyball,
  basen: Waves,
};

export function DisciplineIcon({ discipline, className }: { discipline: Discipline; className?: string }) {
  const Icon = DISCIPLINE_ICONS[discipline];
  return <Icon className={className} aria-hidden />;
}

export function FacilityTypeIcon({ type, className }: { type: FacilityType; className?: string }) {
  const Icon = TYPE_ICONS[type];
  return <Icon className={className} aria-hidden />;
}
