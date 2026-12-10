import { z } from "zod";
import type { SettingItem } from "@/src/contracts/api";

/** Settings declared by the facility plan (extra_schedules, extra_fields) live in "Grafiki i dane". */
export const isPlanData = (key: string) => key.startsWith("grafik_") || key.startsWith("pole_");

const days = z
  .array(z.number().int().min(1).max(7))
  .min(1, "Wybierz co najmniej jeden dzień.");
const time = z
  .string()
  .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$|^24:00$/, "Wpisz godzinę GG:MM.");
const scheduleRow = z.object({ days, from: time, to: time });
const schedule = z.array(scheduleRow);
const prices = z.array(
  scheduleRow.extend({ price_per_hour: z.number().int().nonnegative() }),
);
const block = z.object({
  id: z.string().optional(),
  from: z.string(),
  to: z.string(),
  note_internal: z.string().optional(),
  note_public: z.string().optional(),
});

type ScheduleRow = z.infer<typeof scheduleRow>;
export type ScheduleDraft = ScheduleRow & { price: string };
export type BlockDraft = z.infer<typeof block>;
export type SettingsDraft =
  | { kind: "weekly_schedule" | "price_table"; rows: ScheduleDraft[] }
  | { kind: "date_blocks"; rows: BlockDraft[] }
  | { kind: "date_list"; rows: string[] }
  | { kind: "duration"; minutes: string }
  | { kind: "number"; value: string };

export function settingToDraft(
  item: Pick<SettingItem, "type" | "value">,
): SettingsDraft {
  switch (item.type) {
    case "weekly_schedule":
      return {
        kind: item.type,
        rows: schedule.parse(item.value).map((row) => ({ ...row, price: "" })),
      };
    case "price_table":
      return {
        kind: item.type,
        rows: prices.parse(item.value).map(({ price_per_hour, ...row }) => ({
          ...row,
          price: (price_per_hour / 100).toFixed(2),
        })),
      };
    case "date_blocks":
      return { kind: item.type, rows: z.array(block).parse(item.value) };
    case "date_list":
      return { kind: item.type, rows: z.array(z.string()).parse(item.value) };
    case "number":
      return { kind: item.type, value: String(z.number().parse(item.value)) };
    case "duration":
      return { kind: item.type, minutes: String(z.number().parse(item.value)) };
  }
}

/** Parse decimal text without floating point rounding or accepting exponent syntax. */
export function plnToGrosze(input: string): number {
  const value = input.trim().replace(",", ".");
  if (!/^\d+(?:\.\d{1,2})?$/.test(value))
    throw new Error(
      "Wpisz kwotę w złotych, najwyżej dwa miejsca po przecinku.",
    );
  const [whole, fraction = ""] = value.split(".");
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(amount)) throw new Error("Kwota jest zbyt duża.");
  return amount;
}

export function draftToSetting(draft: SettingsDraft): unknown {
  switch (draft.kind) {
    case "weekly_schedule":
      return draft.rows.map(({ days, from, to }) => ({ days, from, to }));
    case "price_table":
      return draft.rows.map(({ days, from, to, price }) => ({
        days,
        from,
        to,
        price_per_hour: plnToGrosze(price),
      }));
    // Omit the id for new blocks: the server assigns stable source ids.
    case "date_blocks":
      return draft.rows.map(({ id, ...row }) => ({
        ...(id ? { id } : {}),
        ...row,
      }));
    case "date_list":
      return draft.rows;
    case "number":
      return /^\d+$/.test(draft.value) ? Number(draft.value) : NaN;
    case "duration":
      return /^\d+$/.test(draft.minutes) ? Number(draft.minutes) : NaN;
  }
}

/** Validation paths match API details (value.0.from → 0.from). */
export function validateDraft(
  draft: SettingsDraft,
  limits?: SettingItem["limits"],
): Record<string, string[]> {
  const errors: Record<string, string[]> = {};
  const add = (path: string, message: string) => {
    errors[path] = [...(errors[path] ?? []), message];
  };
  if (draft.kind === "number") {
    const n = Number(draft.value);
    if (!/^\d+$/.test(draft.value) || !Number.isSafeInteger(n))
      add("value", "Wpisz liczbę całkowitą.");
    else if (limits?.min !== undefined && n < limits.min)
      add("value", `Minimum: ${limits.min}.`);
    else if (limits?.max !== undefined && n > limits.max)
      add("value", `Maksimum: ${limits.max}.`);
  } else if (draft.kind === "duration") {
    const n = Number(draft.minutes);
    if (!/^\d+$/.test(draft.minutes) || !Number.isSafeInteger(n))
      add("value", "Wpisz liczbę całkowitą minut.");
    else if (limits?.min !== undefined && n < limits.min)
      add("value", `Minimum: ${limits.min} min.`);
    else if (limits?.max !== undefined && n > limits.max)
      add("value", `Maksimum: ${limits.max} min.`);
  } else if (draft.kind === "date_list") {
    draft.rows.forEach((date, i) => {
      if (!z.iso.date().safeParse(date).success)
        add(String(i), "Wpisz poprawną datę.");
    });
    if (new Set(draft.rows).size !== draft.rows.length)
      add("value", "Daty nie mogą się powtarzać.");
  } else if (draft.kind === "date_blocks") {
    draft.rows.forEach((row, i) => {
      for (const field of ["from", "to"] as const)
        if (
          !z.iso.datetime({ local: true, precision: -1 }).safeParse(row[field])
            .success ||
          row[field].endsWith("Z") ||
          /[+-]\d\d:\d\d$/.test(row[field])
        )
          add(`${i}.${field}`, "Wpisz lokalną datę i godzinę.");
      if (row.from >= row.to) add(`${i}.to`, "Koniec musi być po początku.");
    });
  } else {
    draft.rows.forEach((row, i) => {
      const parsed = scheduleRow.safeParse(row);
      if (!parsed.success)
        parsed.error.issues.forEach((issue) =>
          add(`${i}.${issue.path.join(".")}`, issue.message),
        );
      if (row.from >= row.to) add(`${i}.to`, "Koniec musi być po początku.");
      if (draft.kind === "price_table") {
        try {
          plnToGrosze(row.price);
        } catch (error) {
          add(`${i}.price_per_hour`, (error as Error).message);
        }
      }
    });
  }
  return errors;
}

export function conflictMessage(count: number): string {
  if (count === 1) return "1 rezerwacja dostała propozycję zmiany";
  if ([2, 3, 4].includes(count % 10) && ![12, 13, 14].includes(count % 100))
    return `${count} rezerwacje dostały propozycję zmiany`;
  return `${count} rezerwacji dostało propozycję zmiany`;
}
