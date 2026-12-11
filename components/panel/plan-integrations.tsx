"use client";

import { useState } from "react";
import { toast } from "sonner";
import { KeyRound, Loader2, Plus, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  PutSecretResponseSchema,
  SecretsResponseSchema,
  ServerTimeShape,
  WebhookTestResponseSchema,
  type PlanSummary,
  type SecretItem,
  type WebhookTestResponse,
} from "@/src/contracts/api";
import { z } from "zod";
import { api, errorMessage, facilityPath } from "./api";
import { useResource } from "./use-resource";
import { ErrorState, LoadingState } from "./shared";

const SECRET_NAME = /^[a-z][a-z0-9_]{0,63}$/;
const EmptySchema = z.object(ServerTimeShape);
const when = (iso: string) => new Date(iso).toLocaleString("pl-PL", { timeZone: "Europe/Warsaw", dateStyle: "short", timeStyle: "short" });

/**
 * Secrets the plan reads as `secrets.*` and a test send of each outgoing webhook. Values only go in:
 * the server keeps them encrypted and shows at most their last 4 characters.
 */
export function PlanIntegrations({ facilityId, yaml, webhooks, draftValid, onSecretsChanged }: {
  facilityId: string;
  yaml: string;
  webhooks: PlanSummary["webhooks"];
  /** The test sends the draft, so it needs one without errors. */
  draftValid: boolean;
  onSecretsChanged: () => void;
}) {
  const resource = useResource(`${facilityPath(facilityId)}/secrets`, SecretsResponseSchema);
  const outgoing = webhooks.filter((hook) => hook.dir === "out");
  const used = new Map<string, string[]>();
  for (const hook of outgoing) for (const name of hook.secrets) used.set(name, [...(used.get(name) ?? []), hook.name]);
  const changed = () => { resource.refresh(); onSecretsChanged(); };

  if (resource.loading && !resource.data) return <LoadingState />;
  if (!resource.data) return <ErrorState error={resource.error} retry={resource.refresh} />;
  const { items, canEdit } = resource.data;
  const stored = new Map(items.map((item) => [item.name, item]));
  const names = [...new Set([...used.keys(), ...stored.keys()])].sort();

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><KeyRound className="size-4" aria-hidden /> Sekrety</h3>
        <p className="text-xs text-muted-foreground">
          Klucze i tokeny do webhooków. W planie wstawiasz je jako <code className="rounded bg-muted px-1">{"{{ secrets.nazwa }}"}</code>, nigdy wprost.
          Wartość jest szyfrowana i po zapisaniu nie da się jej odczytać, można ją tylko podmienić.
        </p>
        {names.length === 0 && <p className="rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground">Plan nie używa sekretów.</p>}
        <ul className="space-y-2">
          {names.map((name) => (
            <SecretRow key={name} facilityId={facilityId} name={name} item={stored.get(name)} usedBy={used.get(name) ?? []} canEdit={canEdit} onChanged={changed} />
          ))}
        </ul>
        {canEdit && <NewSecret facilityId={facilityId} taken={names} onAdded={changed} />}
      </section>

      <section className="space-y-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><Send className="size-4" aria-hidden /> Webhooki wychodzące</h3>
        {outgoing.length === 0 ? <p className="rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground">Plan nie ma webhooków wychodzących.</p> : (
          <>
            <p className="text-xs text-muted-foreground">
              Test wysyła prawdziwe żądanie z planu w edytorze, z przykładową rezerwacją na jutro (Jan Testowy) i prawdziwymi sekretami. W podglądzie sekrety są zamaskowane.
            </p>
            <ul className="space-y-2">
              {outgoing.map((hook) => (
                <WebhookTest key={hook.name} facilityId={facilityId} yaml={yaml} name={hook.name} secrets={hook.secrets}
                  missing={hook.secrets.filter((name) => !stored.get(name)?.readable)} enabled={canEdit && draftValid} />
              ))}
            </ul>
            {canEdit && !draftValid && <p className="text-xs text-amber-800">Popraw błędy planu, aby wysłać test.</p>}
          </>
        )}
      </section>
    </div>
  );
}

function SecretRow({ facilityId, name, item, usedBy, canEdit, onChanged }: {
  facilityId: string; name: string; item?: SecretItem; usedBy: string[]; canEdit: boolean; onChanged: () => void;
}) {
  const [mode, setMode] = useState<"view" | "edit" | "delete">("view");
  const [busy, setBusy] = useState(false);
  const path = `${facilityPath(facilityId)}/secrets/${name}`;

  async function remove() {
    setBusy(true);
    try {
      await api(path, EmptySchema, { method: "DELETE" });
      toast.success(`Usunięto sekret ${name}`);
      setMode("view");
      onChanged();
    } catch (error) { toast.error(errorMessage(error)); } finally { setBusy(false); }
  }

  const status = !item ? { text: "brak wartości", cls: "bg-red-100 text-red-900" }
    : !item.readable ? { text: "wpisz ponownie", cls: "bg-amber-100 text-amber-950" }
      : { text: item.hint ? `ustawiony · ···${item.hint}` : "ustawiony", cls: "bg-emerald-100 text-emerald-900" };
  return (
    <li className="space-y-2 rounded-xl border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <span className="font-mono text-sm font-semibold">{name}</span>{" "}
          <span className={`ml-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${status.cls}`}>{status.text}</span>
          <span className="block text-xs text-muted-foreground">
            {usedBy.length ? `Używa: ${usedBy.join(", ")}` : "Nieużywany w planie"}
            {item && ` · zmieniony ${when(item.updatedAt)}${item.updatedBy ? `, ${item.updatedBy}` : ""}`}
          </span>
          {item && !item.readable && <span className="block text-xs text-amber-800">Wartość zaszyfrowano kluczem, którego serwer już nie ma. Wpisz ją jeszcze raz.</span>}
        </div>
        {canEdit && mode === "view" && (
          <div className="flex gap-1">
            <Button size="sm" variant="outline" onClick={() => setMode("edit")}>{item ? "Zmień" : "Ustaw"}</Button>
            {item && <Button size="sm" variant="ghost" aria-label={`Usuń sekret ${name}`} onClick={() => setMode("delete")}><Trash2 className="size-4" aria-hidden /></Button>}
          </div>
        )}
      </div>
      {mode === "edit" && <SecretValueForm path={path} name={name} onDone={(saved) => { setMode("view"); if (saved) onChanged(); }} />}
      {mode === "delete" && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-red-50 p-2 text-sm text-red-900">
          {usedBy.length ? `Webhooki ${usedBy.join(", ")} przestaną działać.` : "Usunąć wartość?"}
          <Button size="sm" variant="destructive" disabled={busy} onClick={() => void remove()}>{busy && <Loader2 className="size-4 animate-spin" aria-hidden />} Usuń</Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setMode("view")}>Anuluj</Button>
        </div>
      )}
    </li>
  );
}

function SecretValueForm({ path, name, onDone }: { path: string; name: string; onDone: (saved: boolean) => void }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await api(path, PutSecretResponseSchema, { method: "PUT", body: JSON.stringify({ value }) });
      toast.success(`Zapisano sekret ${name}`);
      onDone(true);
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  return (
    <form onSubmit={(event) => void save(event)} className="flex flex-wrap items-start gap-2">
      <div className="min-w-48 flex-1">
        <Input type="password" autoComplete="off" spellCheck={false} autoFocus value={value} onChange={(e) => { setValue(e.target.value); setError(undefined); }}
          placeholder="Wklej wartość" aria-label={`Wartość sekretu ${name}`} aria-invalid={error ? true : undefined} />
        {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
      </div>
      <Button type="submit" size="sm" className="h-9" disabled={busy || !value.trim()}>{busy && <Loader2 className="size-4 animate-spin" aria-hidden />} Zapisz</Button>
      <Button type="button" size="sm" variant="ghost" className="h-9" disabled={busy} onClick={() => onDone(false)}>Anuluj</Button>
    </form>
  );
}

function NewSecret({ facilityId, taken, onAdded }: { facilityId: string; taken: string[]; onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  if (!open) return <Button size="sm" variant="outline" onClick={() => setOpen(true)}><Plus className="size-4" aria-hidden /> Dodaj sekret</Button>;
  const valid = SECRET_NAME.test(name) && !taken.includes(name);
  return (
    <div className="space-y-2 rounded-xl border border-dashed p-3">
      <Input value={name} onChange={(e) => setName(e.target.value.trim())} placeholder="nazwa, np. czystosc_token" aria-label="Nazwa nowego sekretu" className="font-mono" autoFocus />
      {name && !valid && <p className="text-xs text-destructive">{taken.includes(name) ? "Taki sekret już jest na liście." : "Małe litery, cyfry i _, zaczyna się od litery."}</p>}
      {valid
        ? <SecretValueForm path={`${facilityPath(facilityId)}/secrets/${name}`} name={name} onDone={(saved) => { if (saved) { setName(""); setOpen(false); onAdded(); } else setOpen(false); }} />
        : <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Anuluj</Button>}
    </div>
  );
}

function WebhookTest({ facilityId, yaml, name, secrets, missing, enabled }: {
  facilityId: string; yaml: string; name: string; secrets: string[]; missing: string[]; enabled: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<WebhookTestResponse>();
  const [error, setError] = useState<unknown>();
  async function send() {
    setBusy(true); setError(undefined);
    try {
      setResult(await api(`${facilityPath(facilityId)}/webhooks/${name}/test`, WebhookTestResponseSchema, { method: "POST", body: JSON.stringify({ yaml }) }));
    } catch (e) { setResult(undefined); setError(e); } finally { setBusy(false); }
  }
  return (
    <li className="space-y-2 rounded-xl border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-mono text-sm font-semibold">{name}</span>
          <span className="block text-xs text-muted-foreground">
            {secrets.length ? `Sekrety: ${secrets.join(", ")}` : "Bez sekretów"}
            {missing.length > 0 && <span className="text-red-800"> · brakuje: {missing.join(", ")}</span>}
          </span>
        </div>
        <Button size="sm" variant="outline" disabled={!enabled || busy} onClick={() => void send()}>
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />} Wyślij testowo
        </Button>
      </div>
      {error !== undefined && <p role="alert" className="text-sm text-destructive">{errorMessage(error)}</p>}
      {result && <TestResult result={result} />}
    </li>
  );
}

function TestResult({ result }: { result: WebhookTestResponse }) {
  const fields = Object.entries(result.response?.fields ?? {});
  return (
    <div className="space-y-2 text-sm" aria-live="polite">
      {result.ok
        ? <p className="rounded-lg bg-emerald-50 p-2 text-emerald-900">Odpowiedź {result.response!.status} w {Math.round(result.response!.durationMs)} ms.</p>
        : <p className="rounded-lg bg-red-50 p-2 text-red-900">{result.error!.message}</p>}
      {result.request && (
        <pre className="max-h-48 overflow-auto rounded-lg bg-zinc-950 p-3 font-mono text-[12px] whitespace-pre-wrap text-zinc-100">
          {`${result.request.method} ${result.request.url}\n${Object.entries(result.request.headers).map(([k, v]) => `${k}: ${v}`).join("\n")}${result.request.body ? `\n\n${result.request.body}` : ""}`}
        </pre>
      )}
      {fields.length > 0 && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg border p-2 text-xs">
          {fields.map(([field, value]) => <div key={field} className="contents"><dt className="font-mono">{field}</dt><dd className="break-all">{value === null ? <em className="text-muted-foreground">brak</em> : String(value)}</dd></div>)}
        </dl>
      )}
      {result.response?.excerpt && (
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-foreground">Treść odpowiedzi</summary>
          <pre className="mt-1 max-h-48 overflow-auto rounded-lg bg-muted p-2 font-mono whitespace-pre-wrap">{result.response.excerpt}</pre>
        </details>
      )}
    </div>
  );
}
