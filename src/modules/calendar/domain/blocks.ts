import {
  addLocalDays, eachLocalDay, localToInstant, overlaps, weekdayOf,
  type Instant, type LocalDate,
} from "@/src/core/time";
import type { WeeklySchedule } from "./slots";

/** from/to are facility-local datetimes, exactly YYYY-MM-DDTHH:mm, without offset. */
export type DateBlock = {
  id: string; from: string; to: string; note_internal?: string; note_public?: string;
};
export type DesiredBlock = {
  sourceKey: string; start: Instant; end: Instant;
  kind: "school" | "maintenance"; publicNote: string | null;
};
export type BuildBlocksInput = {
  dateFrom: LocalDate; dateTo: LocalDate; zone: string;
  schoolSchedule: WeeklySchedule;
  schoolFreeDays: LocalDate[];
  schoolBlocks: DateBlock[];
  maintenanceBlocks: DateBlock[];
};

function fromLocal(value: string, zone: string): Instant {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
    throw new RangeError("Date blocks require local YYYY-MM-DDTHH:mm");
  }
  return localToInstant(value.slice(0, 10), value.slice(11), zone);
}

/** Date range is inclusive. Explicit blocks retain their full interval when intersecting it. */
export function buildBlocks(input: BuildBlocksInput): DesiredBlock[] {
  if (input.dateFrom > input.dateTo) return [];
  const desired: DesiredBlock[] = [];
  const free = new Set(input.schoolFreeDays);
  for (const date of eachLocalDay(input.dateFrom, input.dateTo)) {
    if (free.has(date)) continue;
    for (const row of input.schoolSchedule) {
      if (!row.days.includes(weekdayOf(date))) continue;
      const days = [...new Set(row.days)].sort((a, b) => a - b).join(",");
      desired.push({
        sourceKey: `weekly:${days}:${row.from}-${row.to}`,
        start: localToInstant(date, row.from, input.zone),
        end: localToInstant(date, row.to, input.zone),
        kind: "school", publicNote: null,
      });
    }
  }
  const rangeStart = localToInstant(input.dateFrom, "00:00", input.zone);
  const rangeEnd = localToInstant(addLocalDays(input.dateTo, 1), "00:00", input.zone);
  for (const [kind, blocks] of [
    ["school", input.schoolBlocks], ["maintenance", input.maintenanceBlocks],
  ] as const) {
    for (const block of blocks) {
      const start = fromLocal(block.from, input.zone);
      const end = fromLocal(block.to, input.zone);
      if (start >= end) throw new RangeError("Block must have a positive duration");
      if (!overlaps(start, end, rangeStart, rangeEnd)) continue;
      desired.push({ sourceKey: `block:${block.id}`, start, end, kind, publicNote: block.note_public ?? null });
    }
  }
  return [...new Map(desired.map((block) => [key(block), block])).values()]
    .sort((a, b) => a.start.getTime() - b.start.getTime() || a.sourceKey.localeCompare(b.sourceKey));
}

function key(block: Pick<DesiredBlock, "sourceKey" | "start" | "end">): string {
  return JSON.stringify([block.sourceKey, block.start.getTime(), block.end.getTime()]);
}

/** Caller scopes existing rows to its recompute range; historical rows are never supplied. */
export function diffBlocks<T extends Pick<DesiredBlock, "sourceKey" | "start" | "end">>(
  desired: readonly DesiredBlock[], existing: readonly T[],
): { toInsert: DesiredBlock[]; toDelete: T[] } {
  const desiredKeys = new Set(desired.map(key));
  const existingKeys = new Set(existing.map(key));
  return {
    toInsert: desired.filter((block) => !existingKeys.has(key(block))),
    toDelete: existing.filter((block) => !desiredKeys.has(key(block))),
  };
}
