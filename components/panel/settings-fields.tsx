"use client";

import { PIN_LENGTH, PIN_LENGTH_SETTING, pinCombinations } from "@/src/contracts/access";
import type { SettingItem } from "@/src/contracts/api";
import type { ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { FieldErrors } from "./api";
import type { SettingsDraft } from "./settings-values";

const DAYS = ["Pon", "Wt", "Śr", "Czw", "Pt", "Sob", "Niedz"];

function Field({
  label,
  path,
  errors,
  children,
  prefix,
}: {
  label: string;
  path: string;
  errors: FieldErrors;
  children: (props: {
    id: string;
    "aria-invalid": boolean;
    "aria-describedby"?: string;
  }) => ReactNode;
  prefix: string;
}) {
  const id = `${prefix}-${path}`;
  return (
    <div className="min-w-0 space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children({
        id,
        "aria-invalid": !!errors[path],
        "aria-describedby": errors[path] ? `${id}-error` : undefined,
      })}
      {errors[path] && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {errors[path].join(" ")}
        </p>
      )}
    </div>
  );
}

export function DraftFields({
  draft,
  setDraft,
  errors,
  prefix,
  item,
}: {
  item: SettingItem;
  draft: SettingsDraft;
  setDraft: (value: SettingsDraft) => void;
  errors: FieldErrors;
  prefix: string;
}) {
  const field = (
    path: string,
    label: string,
    value: string,
    onChange: (value: string) => void,
    type = "text",
    maxLength?: number,
  ) => (
    <Field key={path} path={path} label={label} errors={errors} prefix={prefix}>
      {(props) => (
        <Input
          {...props}
          type={type}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-11 min-w-0"
          maxLength={maxLength}
        />
      )}
    </Field>
  );
  if (draft.kind === "number") {
    const length = Number(draft.value);
    const isPinLength = item.key === PIN_LENGTH_SETTING;
    return (
      <div className="space-y-2">
        <Field path="value" label={item.label} errors={errors} prefix={prefix}>
          {(props) => <Input {...props} type="number" step={1} min={item.limits?.min} max={item.limits?.max}
            value={draft.value} onChange={(event) => setDraft({ ...draft, value: event.target.value })}
            className="h-11 max-w-xs" />}
        </Field>
        {isPinLength && Number.isInteger(length) && length >= PIN_LENGTH.min && length <= PIN_LENGTH.max && (
          <p className="text-sm text-muted-foreground">
            {pinCombinations(length).toLocaleString("pl-PL")} kombinacji. Po 5 odrzuconych próbach w 10 minut operator otrzymuje alert.
            Zmiana dotyczy nowych rezerwacji; wydane kody zachowują długość.
          </p>
        )}
      </div>
    );
  }
  if (draft.kind === "duration")
    return (
      <div className="max-w-xs">
        {field(
          "value",
          "Czas (minuty)",
          draft.minutes,
          (minutes) => setDraft({ ...draft, minutes }),
          "number",
        )}
      </div>
    );
  if (draft.kind === "date_list")
    return (
      <div className="space-y-3">
        {draft.rows.map((date, i) => (
          <div key={i} className="flex items-end gap-2">
            {field(
              String(i),
              `Data ${i + 1}`,
              date,
              (value) =>
                setDraft({
                  ...draft,
                  rows: draft.rows.map((row, index) =>
                    index === i ? value : row,
                  ),
                }),
              "date",
            )}
            <Remove
              onClick={() =>
                setDraft({
                  ...draft,
                  rows: draft.rows.filter((_, index) => i !== index),
                })
              }
              label={`Usuń datę ${i + 1}`}
            />
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          className="h-11"
          onClick={() => setDraft({ ...draft, rows: [...draft.rows, ""] })}
        >
          <Plus aria-hidden />
          Dodaj datę
        </Button>
      </div>
    );
  if (draft.kind === "date_blocks")
    return (
      <div className="space-y-4">
        <p className="text-xs text-muted-foreground">
          Daty i godziny w strefie Europe/Warsaw. Blokada szkoły ma
          pierwszeństwo przed rezerwacjami.
        </p>
        {draft.rows.map((row, i) => {
          const update = (patch: Partial<typeof row>) =>
            setDraft({
              ...draft,
              rows: draft.rows.map((item, index) =>
                index === i ? { ...item, ...patch } : item,
              ),
            });
          return (
            <div key={row.id ?? i} className="space-y-3 rounded-xl border p-4">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold">Blokada {i + 1}</h3>
                <Remove
                  onClick={() =>
                    setDraft({
                      ...draft,
                      rows: draft.rows.filter((_, index) => index !== i),
                    })
                  }
                  label={`Usuń blokadę ${i + 1}`}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {field(
                  `${i}.from`,
                  "Od",
                  row.from,
                  (from) => update({ from }),
                  "datetime-local",
                )}
                {field(
                  `${i}.to`,
                  "Do",
                  row.to,
                  (to) => update({ to }),
                  "datetime-local",
                )}
              </div>
              {field(
                `${i}.note_public`,
                "Opis publiczny (dla mieszkańców)",
                row.note_public ?? "",
                (note_public) => update({ note_public }),
                "text",
                500,
              )}
              {field(
                `${i}.note_internal`,
                "Notatka wewnętrzna",
                row.note_internal ?? "",
                (note_internal) => update({ note_internal }),
                "text",
                2000,
              )}
              {errors[String(i)] && (
                <p className="text-sm text-destructive">
                  {errors[String(i)].join(" ")}
                </p>
              )}
            </div>
          );
        })}
        <Button
          type="button"
          variant="outline"
          className="h-11"
          onClick={() =>
            setDraft({
              ...draft,
              rows: [
                ...draft.rows,
                { from: "", to: "", note_public: "", note_internal: "" },
              ],
            })
          }
        >
          <Plus aria-hidden />
          Dodaj blokadę
        </Button>
      </div>
    );
  return (
    <div className="space-y-4">
      {draft.rows.map((row, i) => {
        const update = (patch: Partial<typeof row>) =>
          setDraft({
            ...draft,
            rows: draft.rows.map((item, index) =>
              index === i ? { ...item, ...patch } : item,
            ),
          });
        return (
          <div key={i} className="space-y-3 rounded-xl border p-4">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Przedział {i + 1}</h3>
              <Remove
                onClick={() =>
                  setDraft({
                    ...draft,
                    rows: draft.rows.filter((_, index) => i !== index),
                  })
                }
                label={`Usuń przedział ${i + 1}`}
              />
            </div>
            <div
              role="group"
              aria-label={`Dni przedziału ${i + 1}`}
              aria-describedby={
                errors[`${i}.days`] ? `${prefix}-${i}-days-error` : undefined
              }
              className="flex flex-wrap gap-2"
            >
              {DAYS.map((day, index) => (
                <label
                  key={day}
                  className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground"
                >
                  <input
                    type="checkbox"
                    checked={row.days.includes(index + 1)}
                    onChange={(event) =>
                      update({
                        days: event.target.checked
                          ? [...row.days, index + 1].sort((a, b) => a - b)
                          : row.days.filter((d) => d !== index + 1),
                      })
                    }
                  />
                  {day}
                </label>
              ))}
            </div>
            {errors[`${i}.days`] && (
              <p
                id={`${prefix}-${i}-days-error`}
                className="text-sm text-destructive"
              >
                {errors[`${i}.days`].join(" ")}
              </p>
            )}
            <div className="grid gap-3 sm:grid-cols-3">
              {field(`${i}.from`, "Od (GG:MM)", row.from, (from) =>
                update({ from }),
              )}
              {field(`${i}.to`, "Do (GG:MM, także 24:00)", row.to, (to) =>
                update({ to }),
              )}
              {draft.kind === "price_table" &&
                field(
                  `${i}.price_per_hour`,
                  "Cena za godzinę (zł)",
                  row.price,
                  (price) => update({ price }),
                )}
            </div>
            {errors[String(i)] && (
              <p className="text-sm text-destructive">
                {errors[String(i)].join(" ")}
              </p>
            )}
          </div>
        );
      })}
      <Button
        type="button"
        variant="outline"
        className="h-11"
        onClick={() =>
          setDraft({
            ...draft,
            rows: [
              ...draft.rows,
              { days: [], from: "08:00", to: "22:00", price: "" },
            ],
          })
        }
      >
        <Plus aria-hidden />
        Dodaj przedział
      </Button>
    </div>
  );
}

function Remove({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <Button
      type="button"
      variant="ghost"
      className="size-11 shrink-0"
      aria-label={label}
      onClick={onClick}
    >
      <Trash2 className="size-4" aria-hidden />
    </Button>
  );
}
