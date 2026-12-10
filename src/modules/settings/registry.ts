import { z } from "zod";
import { addLocalDays, isLocalTime, timeToMinutes } from "@/src/core/time";
import type { SettingLimits } from "./types";

const time = z.string().refine((value) => isLocalTime(value) || value === "24:00", "Wpisz godzinę GG:MM");
const days = z.array(z.number().int().min(1).max(7)).min(1).refine((v) => new Set(v).size === v.length, "Dni muszą być unikalne");
const rangeShape = { days, from: time, to: time };
type Rule = { days: number[]; from: string; to: string };
function validateRows(rows: Rule[], ctx: z.RefinementCtx) {
  rows.forEach((row, i) => {
    if (![row.from, row.to].every((v) => isLocalTime(v) || v === "24:00")) return;
    if (timeToMinutes(row.from) >= timeToMinutes(row.to)) {
      ctx.addIssue({ code: "custom", path: [i, "to"], message: "Koniec musi być po początku" });
    }
    rows.slice(0, i).forEach((other) => {
      if (row.days.some((day) => other.days.includes(day)) && row.from < other.to && other.from < row.to) {
        ctx.addIssue({ code: "custom", path: [i], message: "Przedziały w jednym dniu nie mogą się nakładać" });
      }
    });
  });
}
export const weeklyScheduleSchema = z.array(z.object(rangeShape).strict()).superRefine(validateRows);
export const priceTableSchema = z.array(z.object({
  ...rangeShape, price_per_hour: z.number().int().nonnegative(),
}).strict()).superRefine(validateRows);

export const localDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}, "Nieprawidłowa data kalendarzowa");
const localDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).refine((value) =>
  localDateSchema.safeParse(value.slice(0, 10)).success && isLocalTime(value.slice(11)), "Nieprawidłowa lokalna data i godzina");
export const dateBlockSchema = z.object({
  id: z.string().min(1).optional(), from: localDateTime, to: localDateTime,
  note_internal: z.string().max(2000).optional(), note_public: z.string().max(500).optional(),
}).strict().refine((block) => block.from < block.to, "Koniec musi być po początku");
export const dateBlocksSchema = z.array(dateBlockSchema).superRefine((blocks, ctx) => {
  const ids = new Set<string>();
  blocks.forEach(({ id }, i) => {
    if (!id) return;
    if (ids.has(id)) ctx.addIssue({ code: "custom", path: [i, "id"], message: "Identyfikatory blokad muszą być unikalne" });
    ids.add(id);
  });
});
export const dateListSchema = z.array(localDateSchema).refine((dates) => new Set(dates).size === dates.length, "Daty muszą być unikalne");
export const numberSchema = z.number().int().safe();
export const durationSchema = z.number().int().nonnegative();

type Component = "WeeklySchedule" | "DateBlocks" | "DateList" | "PriceTable" | "Duration" | "Number";
function register<S extends z.ZodType, C extends Component>(schema: S, component: C) {
  return {
    schema, component,
    validate(value: unknown, limits: SettingLimits = {}) {
      return schema.superRefine((parsed, ctx) => {
        if (typeof parsed === "number") {
          if (limits.min !== undefined && parsed < limits.min) ctx.addIssue({ code: "custom", message: `Minimum: ${limits.min}${component === "Duration" ? " min" : ""}` });
          if (limits.max !== undefined && parsed > limits.max) ctx.addIssue({ code: "custom", message: `Maksimum: ${limits.max}${component === "Duration" ? " min" : ""}` });
        }
        if (limits.granularity !== undefined && (!Number.isInteger(limits.granularity) || limits.granularity <= 0)) {
          ctx.addIssue({ code: "custom", message: "Krok czasu musi być dodatnią liczbą całkowitą" });
          return;
        }
        if (!Array.isArray(parsed)) return;
        parsed.forEach((row, i) => {
          if (row && typeof row === "object" && "days" in row && limits.granularity) {
            for (const side of ["from", "to"] as const) {
              if ((isLocalTime(row[side]) || row[side] === "24:00") && timeToMinutes(row[side]) % limits.granularity) ctx.addIssue({ code: "custom", path: [i, side], message: `Wyrównaj do ${limits.granularity} min` });
            }
          }
          if (component === "DateBlocks" && limits.today) {
            if (!localDateSchema.safeParse(limits.today).success) {
              ctx.addIssue({ code: "custom", message: "Nieprawidłowa data zegara biznesowego" });
              return;
            }
            const lastDay = addLocalDays(limits.today, limits.maxDaysAhead ?? 365);
            if (row.to.slice(0, 10) > lastDay) ctx.addIssue({ code: "custom", path: [i, "to"], message: "Blokada wykracza poza dozwolony horyzont" });
          }
        });
      }).safeParse(value);
    },
  };
}

export const settingTypes = {
  weekly_schedule: register(weeklyScheduleSchema, "WeeklySchedule"),
  date_blocks: register(dateBlocksSchema, "DateBlocks"),
  date_list: register(dateListSchema, "DateList"),
  price_table: register(priceTableSchema, "PriceTable"),
  number: register(numberSchema, "Number"),
  duration: register(durationSchema, "Duration"),
} as const;
