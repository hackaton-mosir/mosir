"use client";

import { useId, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Plus, Trash2, LockKeyhole } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SettingsResponseSchema, UpdateSettingResponseSchema, type SettingItem } from "@/src/contracts/api";
import { api, facilityPath, PanelApiError, type FieldErrors } from "./api";
import { conflictMessage, draftToSetting, settingToDraft, validateDraft, type SettingsDraft } from "./settings-values";
import { useResource } from "./use-resource";
import { EmptyState, ErrorState, FacilityNav, LoadingState, PageHeading } from "./shared";

const DAYS = ["Pon", "Wt", "Śr", "Czw", "Pt", "Sob", "Niedz"];

function Field({ label, path, errors, children, prefix }: { label: string; path: string; errors: FieldErrors; children: (props: { id: string; "aria-invalid": boolean; "aria-describedby"?: string }) => ReactNode; prefix: string }) {
  const id = `${prefix}-${path}`;
  return <div className="min-w-0 space-y-1.5"><label htmlFor={id} className="text-sm font-medium">{label}</label>{children({ id, "aria-invalid": !!errors[path], "aria-describedby": errors[path] ? `${id}-error` : undefined })}{errors[path] && <p id={`${id}-error`} className="text-sm text-destructive">{errors[path].join(" ")}</p>}</div>;
}

function DraftFields({ draft, setDraft, errors, prefix }: { draft: SettingsDraft; setDraft: (value: SettingsDraft) => void; errors: FieldErrors; prefix: string }) {
  const field = (path: string, label: string, value: string, onChange: (value: string) => void, type = "text", maxLength?: number) => <Field key={path} path={path} label={label} errors={errors} prefix={prefix}>{(props) => <Input {...props} type={type} value={value} onChange={(event) => onChange(event.target.value)} className="h-11 min-w-0" maxLength={maxLength} />}</Field>;
  if (draft.kind === "duration") return <div className="max-w-xs">{field("value", "Czas (minuty)", draft.minutes, (minutes) => setDraft({ ...draft, minutes }), "number")}</div>;
  if (draft.kind === "date_list") return <div className="space-y-3">
    {draft.rows.map((date, i) => <div key={i} className="flex items-end gap-2">{field(String(i), `Data ${i + 1}`, date, (value) => setDraft({ ...draft, rows: draft.rows.map((row, index) => index === i ? value : row) }), "date")}<Remove onClick={() => setDraft({ ...draft, rows: draft.rows.filter((_, index) => i !== index) })} label={`Usuń datę ${i + 1}`} /></div>)}
    <Button type="button" variant="outline" className="h-11" onClick={() => setDraft({ ...draft, rows: [...draft.rows, ""] })}><Plus aria-hidden />Dodaj datę</Button>
  </div>;
  if (draft.kind === "date_blocks") return <div className="space-y-4">
    <p className="text-xs text-muted-foreground">Daty i godziny w strefie Europe/Warsaw. Blokada szkoły ma pierwszeństwo przed rezerwacjami.</p>
    {draft.rows.map((row, i) => {
      const update = (patch: Partial<typeof row>) => setDraft({ ...draft, rows: draft.rows.map((item, index) => index === i ? { ...item, ...patch } : item) });
      return <div key={row.id ?? i} className="space-y-3 rounded-xl border p-4">
        <div className="flex items-center justify-between"><h3 className="font-semibold">Blokada {i + 1}</h3><Remove onClick={() => setDraft({ ...draft, rows: draft.rows.filter((_, index) => index !== i) })} label={`Usuń blokadę ${i + 1}`} /></div>
        <div className="grid gap-3 sm:grid-cols-2">{field(`${i}.from`, "Od", row.from, (from) => update({ from }), "datetime-local")}{field(`${i}.to`, "Do", row.to, (to) => update({ to }), "datetime-local")}</div>
        {field(`${i}.note_public`, "Opis publiczny (dla mieszkańców)", row.note_public ?? "", (note_public) => update({ note_public }), "text", 500)}
        {field(`${i}.note_internal`, "Notatka wewnętrzna", row.note_internal ?? "", (note_internal) => update({ note_internal }), "text", 2000)}
        {errors[String(i)] && <p className="text-sm text-destructive">{errors[String(i)].join(" ")}</p>}
      </div>;
    })}
    <Button type="button" variant="outline" className="h-11" onClick={() => setDraft({ ...draft, rows: [...draft.rows, { from: "", to: "", note_public: "", note_internal: "" }] })}><Plus aria-hidden />Dodaj blokadę</Button>
  </div>;
  return <div className="space-y-4">{draft.rows.map((row, i) => {
    const update = (patch: Partial<typeof row>) => setDraft({ ...draft, rows: draft.rows.map((item, index) => index === i ? { ...item, ...patch } : item) });
    return <div key={i} className="space-y-3 rounded-xl border p-4">
      <div className="flex items-center justify-between"><h3 className="font-semibold">Przedział {i + 1}</h3><Remove onClick={() => setDraft({ ...draft, rows: draft.rows.filter((_, index) => i !== index) })} label={`Usuń przedział ${i + 1}`} /></div>
      <div role="group" aria-label={`Dni przedziału ${i + 1}`} aria-describedby={errors[`${i}.days`] ? `${prefix}-${i}-days-error` : undefined} className="flex flex-wrap gap-2">{DAYS.map((day, index) => <label key={day} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground"><input type="checkbox" checked={row.days.includes(index + 1)} onChange={(event) => update({ days: event.target.checked ? [...row.days, index + 1].sort((a, b) => a - b) : row.days.filter((d) => d !== index + 1) })} />{day}</label>)}</div>
      {errors[`${i}.days`] && <p id={`${prefix}-${i}-days-error`} className="text-sm text-destructive">{errors[`${i}.days`].join(" ")}</p>}
      <div className="grid gap-3 sm:grid-cols-3">{field(`${i}.from`, "Od (GG:MM)", row.from, (from) => update({ from }))}{field(`${i}.to`, "Do (GG:MM, także 24:00)", row.to, (to) => update({ to }))}{draft.kind === "price_table" && field(`${i}.price_per_hour`, "Cena za godzinę (zł)", row.price, (price) => update({ price }))}</div>
      {errors[String(i)] && <p className="text-sm text-destructive">{errors[String(i)].join(" ")}</p>}
    </div>;
  })}<Button type="button" variant="outline" className="h-11" onClick={() => setDraft({ ...draft, rows: [...draft.rows, { days: [], from: "08:00", to: "22:00", price: "" }] })}><Plus aria-hidden />Dodaj przedział</Button></div>;
}

function Remove({ onClick, label }: { onClick: () => void; label: string }) {
  return <Button type="button" variant="ghost" className="size-11 shrink-0" aria-label={label} onClick={onClick}><Trash2 className="size-4" aria-hidden /></Button>;
}

function SettingEditor({ item, initial, id, refresh }: { item: SettingItem; initial: SettingsDraft; id: string; refresh: () => void }) {
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState<unknown>();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [conflicted, setConflicted] = useState(false);
  const prefix = useId();
  async function save(event: React.FormEvent) {
    event.preventDefault();
    const validation = validateDraft(draft, item.limits);
    setErrors(validation); setError(undefined);
    if (Object.keys(validation).length) return;
    setBusy(true);
    try {
      const result = await api(`${facilityPath(id)}/settings/${encodeURIComponent(item.key)}`, UpdateSettingResponseSchema, { method: "PUT", body: JSON.stringify({ value: draftToSetting(draft), expectedVersion: item.version }) });
      setSaved(true);
      toast.success(result.conflicts > 0 ? conflictMessage(result.conflicts) : "Ustawienie zapisane");
      refresh();
    } catch (error) {
      setError(error);
      if (error instanceof PanelApiError) { setErrors(error.fieldErrors); setConflicted(error.code === "setting_version_conflict"); }
    } finally { setBusy(false); }
  }
  return <form onSubmit={save} className="space-y-4">
    <fieldset disabled={!item.editable || busy || saved || conflicted} className="min-w-0 space-y-3 disabled:opacity-70"><legend className="sr-only">{item.label}</legend><DraftFields draft={draft} setDraft={setDraft} errors={errors} prefix={prefix} /></fieldset>
    {errors.value && <p role="alert" className="text-sm text-destructive">{errors.value.join(" ")}</p>}
    {error !== undefined && <ErrorState error={error} retry={conflicted ? refresh : undefined} />}
    {item.editable ? <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4"><span className="text-xs text-muted-foreground">Wersja {item.version}{item.limits?.min !== undefined && ` · min. ${item.limits.min} min`}{item.limits?.max !== undefined && ` · maks. ${item.limits.max} min`}</span><Button type="submit" className="h-12 px-6" disabled={busy || saved || conflicted}>{busy ? "Zapisywanie…" : saved ? "Zapisano" : "Zapisz zmiany"}</Button></div> : <p className="flex items-center gap-2 rounded-lg bg-muted p-3 text-sm"><LockKeyhole className="size-4 shrink-0" aria-hidden />To ustawienie zmienia {item.owner === "school" ? "szkoła" : "operator MOSiR"}.</p>}
  </form>;
}

function SettingCard({ item, id, refresh }: { item: SettingItem; id: string; refresh: () => void }) {
  let initial: SettingsDraft;
  try { initial = settingToDraft(item); }
  catch { return <Card className="p-6"><h2 className="mk-heading text-xl">{item.label}</h2><p role="alert" className="text-sm text-destructive">Wartość ustawienia ma nieobsługiwany format. Odśwież dane lub skontaktuj się z operatorem.</p></Card>; }
  return <Card className="min-w-0 gap-5 p-4 sm:p-6"><div><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="mk-heading text-xl">{item.label}</h2><span className="rounded-full bg-secondary px-3 py-1 text-xs">{item.owner === "school" ? "Szkoła" : "MOSiR"}</span></div>{item.help && <p className="mt-2 text-sm text-muted-foreground">{item.help}</p>}</div><SettingEditor item={item} initial={initial} id={id} refresh={refresh} /></Card>;
}

export function SettingsScreen({ id }: { id: string }) {
  const resource = useResource(`${facilityPath(id)}/settings`, SettingsResponseSchema);
  return <>
    <PageHeading eyebrow={id} title="Ustawienia obiektu"><p className="text-muted-foreground">Szkoła zarządza swoim czasem. MOSiR ustala dostępność i ceny po lekcjach.</p></PageHeading>
    <FacilityNav id={id} active="ustawienia" />
    {resource.loading && <LoadingState />}
    {resource.error !== undefined && <ErrorState error={resource.error} retry={resource.refresh} />}
    {resource.data?.items.length === 0 && <EmptyState>Ten obiekt nie ma jeszcze ustawień.</EmptyState>}
    <div className="max-w-4xl space-y-6">{resource.data?.items.map((item) => <SettingCard key={`${id}-${item.key}-${item.version}`} item={item} id={id} refresh={resource.refresh} />)}</div>
  </>;
}
