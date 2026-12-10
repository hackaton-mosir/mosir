"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { AlertTriangle, BookOpen, Bot, CheckCircle2, Download, FileCode2, History, Loader2, LockKeyhole, RotateCcw, Rocket, ScanSearch, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  PlanCheckResponseSchema,
  PlanErrorSchema,
  PlanPublishResponseSchema,
  PlanResponseSchema,
  type PlanCheckResponse,
  type PlanDictionary,
  type PlanError,
  type PlanResponse,
  type PlanSummary,
} from "@/src/contracts/api";
import { api, facilityPath, PanelApiError } from "./api";
import { useResource } from "./use-resource";
import { ErrorState, FacilityHeading, FacilityNav, LoadingState } from "./shared";
import { PlanEditor, YamlView, type PlanEditorHandle } from "./plan-editor";

const SECTION_LABELS: Record<string, string> = {
  facility: "Obiekt", resources: "Zasoby", calendar: "Kalendarz", booking: "Rezerwacje",
  pricing: "Cennik", settings: "Ustawienia", access: "Wejście i urządzenia",
};
const DAY_NAMES = ["pon.", "wt.", "śr.", "czw.", "pt.", "sob.", "niedz."];
function days(list: number[]): string {
  const sorted = [...list].sort((a, b) => a - b);
  const contiguous = sorted.every((day, i) => i === 0 || day === sorted[i - 1] + 1);
  if (sorted.length > 2 && contiguous) return `${DAY_NAMES[sorted[0] - 1]}–${DAY_NAMES[sorted.at(-1)! - 1]}`;
  return sorted.map((day) => DAY_NAMES[day - 1]).join(", ");
}
const minutes = (value: number) => value % 1440 === 0 && value ? `${value / 1440} d` : value % 60 === 0 && value ? `${value / 60} h` : `${value} min`;
const settingRef = (key?: string) => key ? <code className="rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-900">settings.{key}</code> : null;
const OWNER = { school: "Szkoła", operator: "MOSiR" } as const;
const KIND = { lock: "zamek", switch: "przełącznik", intercom: "domofon" } as Record<string, string>;

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,11rem)_1fr] gap-3 border-b py-2 text-sm last:border-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

function Section({ title, changed, children }: { title: string; changed?: boolean; children: ReactNode }) {
  return (
    <section className={`rounded-xl border p-4 transition-colors ${changed ? "border-amber-400 bg-amber-50/60" : ""}`}>
      <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
        {title}
        {changed && <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[11px] font-semibold text-amber-950">zmiana</span>}
      </h3>
      <dl>{children}</dl>
    </section>
  );
}

function Summary({ summary, changed }: { summary: PlanSummary; changed: string[] }) {
  const b = summary.booking;
  return (
    <div className="space-y-3">
      <Section title="Rezerwacje" changed={changed.includes("booking")}>
        <Row label="Rodzaje">{b.types.map((type) => type === "single" ? "jednorazowa" : "cykliczna").join(" + ")}</Row>
        <Row label="Slot">{minutes(b.slotMinutes)}, maks. {b.maxSlots} pod rząd (siatka {b.granularityMinutes} min)</Row>
        <Row label="Wyprzedzenie">co najmniej {minutes(b.leadMinutes)} przed startem</Row>
        <Row label="Horyzont">{b.horizonDays} dni{b.types.includes("recurring") && `, serie do ${b.recurring.horizonDays} dni (min. ${b.recurring.minOccurrences} terminy)`}</Row>
        <Row label="Czas na płatność">{b.holdSettingKey ? <>{settingRef(b.holdSettingKey)} (teraz {b.holdMinutes} min)</> : `${b.holdMinutes} min`}</Row>
        <Row label="Odwołanie">do {b.cancelUntilHours} h przed terminem</Row>
        <Row label="Limit">{b.maxActiveHoldsPerEmail} nieopłacone rezerwacje na e-mail</Row>
      </Section>
      <Section title="Kalendarz" changed={changed.includes("calendar")}>
        <Row label="Stały grafik szkoły">
          {summary.schoolWeekly.length ? summary.schoolWeekly.map((rule, i) => <div key={i}>{days(rule.days)} {rule.from}–{rule.to}</div>) : "brak"}
        </Row>
        <Row label="Blokady szkoły">{summary.schoolSettingKeys.length ? <span className="flex flex-wrap gap-1">{summary.schoolSettingKeys.map((key) => <span key={key}>{settingRef(key)}</span>)}</span> : "brak"}</Row>
        <Row label="Godziny dla mieszkańców">{settingRef(summary.operatorHoursSettingKey)}</Row>
        <Row label="Cennik">{settingRef(summary.pricingSettingKey)}</Row>
      </Section>
      <Section title="Wejście" changed={changed.includes("access")}>
        {summary.paths.map((path) => (
          <Row key={path.name} label={`Ścieżka ${path.name}${path.name === summary.activePath ? " ✓" : ""}`}>
            <div className="flex flex-wrap items-center gap-1">
              {path.points.map((point, i) => (
                <span key={point.name} className="flex items-center gap-1">
                  {i > 0 && <span className="text-muted-foreground">→</span>}
                  <span className="rounded-md border bg-background px-2 py-0.5">{point.name} <span className="text-xs text-muted-foreground">({point.device})</span></span>
                </span>
              ))}
            </div>
            {path.label.length > 0 && <ol className="mt-2 list-decimal space-y-0.5 pl-5 text-xs text-muted-foreground">{path.label.map((line, i) => <li key={i}>{line}</li>)}</ol>}
          </Row>
        ))}
        <Row label="Ważność kodu">od {summary.valid.beforeMinutes} min przed do {summary.valid.afterMinutes} min po terminie</Row>
        <Row label="Urządzenia">
          <ul className="space-y-0.5">
            {summary.devices.map((device) => (
              <li key={device.name}><code className="text-xs">{device.name}</code> · {KIND[device.kind] ?? device.kind} · sterownik <code className="text-xs">{device.driver}</code>{device.battery !== undefined && ` · bateria ${device.battery}%`}</li>
            ))}
          </ul>
        </Row>
      </Section>
      <Section title="Ustawienia w panelu" changed={changed.includes("settings")}>
        {summary.settings.map((setting) => (
          <Row key={setting.key} label={setting.label}>
            <span className="flex flex-wrap items-center gap-2">
              {settingRef(setting.key)}
              <span className="text-xs text-muted-foreground">{setting.type}</span>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${setting.owner === "school" ? "bg-sky-100 text-sky-900" : "bg-zinc-200 text-zinc-800"}`}>{OWNER[setting.owner]}</span>
            </span>
          </Row>
        ))}
      </Section>
    </div>
  );
}

function Dictionary({ dictionary }: { dictionary: PlanDictionary }) {
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">
        Słownik jest generowany ze schematów sekcji, które rejestrują moduły. Nowy moduł dopisuje swoją sekcję i pojawia się tutaj bez zmian w edytorze.
      </p>
      {dictionary.map((section) => (
        <details key={section.name} className="group rounded-xl border p-3 open:bg-muted/30">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <code className="text-sm font-semibold text-sky-700">{section.name}</code>
              {section.required && <span className="rounded-full bg-zinc-900 px-2 py-0.5 text-[10px] font-semibold text-white">wymagana</span>}
            </span>
            <span className="text-xs text-muted-foreground">{section.fields.length ? `${section.fields.length} pól` : ""}</span>
          </summary>
          <p className="mt-2 text-sm text-muted-foreground">{section.description}</p>
          {section.fields.length > 0 && (
            <table className="mt-2 w-full text-left text-xs">
              <tbody>
                {section.fields.map((field) => (
                  <tr key={field.name} className="border-t">
                    <td className="py-1.5 pr-3 font-mono">{field.name}{field.required && <span className="text-red-600">*</span>}</td>
                    <td className="py-1.5 text-muted-foreground">{field.type}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </details>
      ))}
    </div>
  );
}

function ErrorList({ errors, goTo }: { errors: PlanError[]; goTo: (error: PlanError) => void }) {
  return (
    <ul className="divide-y overflow-hidden rounded-xl border border-red-200 bg-red-50/60">
      {errors.map((error, i) => (
        <li key={i}>
          <button type="button" onClick={() => goTo(error)} className="flex w-full items-start gap-3 px-4 py-2.5 text-left text-sm hover:bg-red-100/60">
            <span className="shrink-0 rounded-md bg-red-600 px-1.5 py-0.5 font-mono text-xs text-white">
              {error.file ? `${error.file}:` : "L"}{error.line}:{error.column}
            </span>
            <span className="min-w-0">
              <span className="block text-red-900">{error.message}</span>
              <span className="font-mono text-[11px] text-red-700/70">{error.code}{error.file && " · w szablonie"}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

type Check = PlanCheckResponse & { yaml: string };

function PlanWorkspace({ id, data, refresh }: { id: string; data: PlanResponse; refresh: () => void }) {
  const [draft, setDraft] = useState(data.current.yaml);
  const [check, setCheck] = useState<Check | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<unknown>();
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<unknown>();
  const [tab, setTab] = useState("podglad");
  const editor = useRef<PlanEditorHandle>(null);
  const request = useRef(0);
  const dirty = draft !== data.current.yaml;
  const fresh = check?.yaml === draft ? check : null;

  async function runCheck(yaml: string) {
    const ticket = ++request.current;
    setChecking(true);
    try {
      const result = await api(`${facilityPath(id)}/plan/validate`, PlanCheckResponseSchema, { method: "POST", body: JSON.stringify({ yaml }) });
      if (ticket === request.current) { setCheck({ ...result, yaml }); setCheckError(undefined); }
    } catch (error) {
      if (ticket === request.current) setCheckError(error);
    } finally {
      if (ticket === request.current) setChecking(false);
    }
  }
  // Live check while typing; the button forces an immediate run.
  useEffect(() => {
    if (!dirty) return;
    const timer = setTimeout(() => void runCheck(draft), 650);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runCheck is stable for a given facility id.
  }, [draft, dirty]);

  async function publish() {
    setPublishing(true);
    setPublishError(undefined);
    try {
      const result = await api(`${facilityPath(id)}/plan/publish`, PlanPublishResponseSchema, {
        method: "POST", body: JSON.stringify({ yaml: draft, expectedVersion: data.current.number }),
      });
      toast.success(`Opublikowano wersję ${result.number}`, {
        description: result.changedSections.length ? `Zmienione: ${result.changedSections.map((s) => SECTION_LABELS[s] ?? s).join(", ")}` : "Bez zmian w znaczeniu planu",
      });
      setPublishOpen(false);
      refresh();
    } catch (error) {
      setPublishError(error);
      if (error instanceof PanelApiError && error.code === "plan_invalid") {
        const parsed = PlanErrorSchema.array().safeParse((error.details as { errors?: unknown } | undefined)?.errors);
        if (parsed.success) setCheck({ ok: false, errors: parsed.data, summary: null, changedSections: [], serverNow: new Date().toISOString(), yaml: draft });
      }
    } finally {
      setPublishing(false);
    }
  }

  const errors = fresh?.errors ?? [];
  const summary = fresh?.summary ?? (dirty ? null : data.summary);
  const changed = dirty ? fresh?.changedSections ?? [] : [];
  const status = !dirty ? "clean" : checking || !fresh ? "checking" : fresh.ok ? "ok" : "errors";

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="inline-flex items-center gap-1.5 rounded-full border bg-background px-3 py-1 font-medium">
              <FileCode2 className="size-4" aria-hidden /> wersja {data.current.number}
              {data.current.publishedAt && <span className="text-muted-foreground">· {new Date(data.current.publishedAt).toLocaleString("pl-PL", { timeZone: "Europe/Warsaw", dateStyle: "short", timeStyle: "short" })}</span>}
            </span>
            {data.template && (
              <button type="button" onClick={() => setTab("szablon")} className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-sky-900 hover:bg-sky-100">
                extends: <code>{data.template.name}</code>
              </button>
            )}
            <StatusPill status={status} count={errors.length} />
          </div>
          <div className="flex flex-wrap gap-2">
            {dirty && (
              <Button variant="ghost" className="h-11" onClick={() => { setDraft(data.current.yaml); setCheck(null); }}>
                <RotateCcw className="size-4" aria-hidden /> Cofnij zmiany
              </Button>
            )}
            <Button variant="outline" className="h-11" onClick={() => void runCheck(draft)} disabled={checking}>
              {checking ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ScanSearch className="size-4" aria-hidden />} Sprawdź
            </Button>
            {data.canPublish && (
              <Button className="h-11" disabled={!dirty || !fresh?.ok || checking} onClick={() => { setPublishError(undefined); setPublishOpen(true); }}>
                <Rocket className="size-4" aria-hidden /> Opublikuj
              </Button>
            )}
          </div>
        </div>
        {!data.canPublish && (
          <p className="flex items-center gap-2 rounded-lg bg-muted p-3 text-sm">
            <LockKeyhole className="size-4 shrink-0" aria-hidden />
            Plan publikuje operator MOSiR. Możesz sprawdzić zmiany i przekazać je operatorowi.
          </p>
        )}
        <PlanEditor ref={editor} value={draft} onChange={setDraft} errors={errors} label="Plan obiektu w YAML" />
        {checkError !== undefined && <ErrorState error={checkError} retry={() => void runCheck(draft)} />}
        {errors.length > 0 && (
          <div className="space-y-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-red-800"><AlertTriangle className="size-4" aria-hidden /> Błędy planu ({errors.length})</h2>
            <ErrorList errors={errors} goTo={(error) => error.file ? setTab("szablon") : editor.current?.goTo(error.line, error.column)} />
          </div>
        )}
        {dirty && fresh?.ok && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            <CheckCircle2 className="size-4" aria-hidden />
            Plan poprawny.
            {changed.length ? <>Zmieni: {changed.map((section) => <span key={section} className="rounded-full bg-amber-200 px-2 py-0.5 text-xs font-semibold text-amber-950">{SECTION_LABELS[section] ?? section}</span>)}</> : "Znaczenie planu się nie zmienia."}
          </div>
        )}
      </div>

      <Card className="min-w-0 gap-4 p-4 sm:p-5">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="w-full">
            <TabsTrigger value="podglad"><Sparkles className="size-4" aria-hidden /> Co mówi plan</TabsTrigger>
            <TabsTrigger value="szablon"><FileCode2 className="size-4" aria-hidden /> Szablon</TabsTrigger>
            <TabsTrigger value="historia"><History className="size-4" aria-hidden /> Historia</TabsTrigger>
            <TabsTrigger value="slownik"><BookOpen className="size-4" aria-hidden /> Słownik</TabsTrigger>
          </TabsList>
          <TabsContent value="podglad" className="mt-4">
            {summary ? <Summary summary={summary} changed={changed} /> : (
              <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                {status === "errors" ? "Popraw błędy, a pokażemy, jak obiekt będzie działał." : "Sprawdzamy plan…"}
              </p>
            )}
          </TabsContent>
          <TabsContent value="szablon" className="mt-4 space-y-3">
            {data.template ? (
              <>
                <p className="text-sm text-muted-foreground">
                  Plan dziedziczy po <code>{data.template.name}</code>. Mapy scalają się rekurencyjnie, a listy i wartości z planu obiektu zastępują te z szablonu.
                </p>
                <YamlView value={data.template.yaml} className="max-h-[60vh]" />
              </>
            ) : <p className="text-sm text-muted-foreground">Ten plan nie korzysta z szablonu.</p>}
          </TabsContent>
          <TabsContent value="historia" className="mt-4">
            <ol className="space-y-2">
              {data.versions.map((version) => (
                <li key={version.number} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-sm">
                  <span>
                    <span className="font-semibold">Wersja {version.number}</span>{" "}
                    <span className={`ml-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${version.status === "published" ? "bg-emerald-100 text-emerald-900" : "bg-muted text-muted-foreground"}`}>
                      {version.status === "published" ? "opublikowana" : version.status === "archived" ? "archiwalna" : "szkic"}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {version.publishedAt && new Date(version.publishedAt).toLocaleString("pl-PL", { timeZone: "Europe/Warsaw", dateStyle: "medium", timeStyle: "short" })}
                      {version.createdBy && ` · ${version.createdBy}`}
                    </span>
                  </span>
                  {version.status !== "published" && (
                    <Button variant="outline" size="sm" onClick={() => { setDraft(version.yaml); setTab("podglad"); }}>Wczytaj do edytora</Button>
                  )}
                </li>
              ))}
            </ol>
          </TabsContent>
          <TabsContent value="slownik" className="mt-4">
            <Dictionary dictionary={data.dictionary} />
          </TabsContent>
        </Tabs>
      </Card>

      <Dialog open={publishOpen} onOpenChange={setPublishOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Opublikować wersję {data.current.number + 1}?</DialogTitle>
            <DialogDescription>
              Nowa wersja zacznie obowiązywać od razu: portal, kalendarz i blokady przeliczą się w tej samej transakcji. Opłacone rezerwacje zachowują zapłaconą cenę.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-1.5">
            {changed.length ? changed.map((section) => <span key={section} className="rounded-full bg-amber-200 px-2.5 py-1 text-xs font-semibold text-amber-950">{SECTION_LABELS[section] ?? section}</span>)
              : <span className="text-sm text-muted-foreground">Zmiany nie wpływają na działanie obiektu (np. komentarze).</span>}
          </div>
          {changed.includes("access") && (
            <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              Zmiana urządzeń lub ścieżek zostanie odrzucona, jeśli obiekt ma aktywne kody na przyszłe terminy.
            </p>
          )}
          {publishError !== undefined && <ErrorState error={publishError} retry={publishError instanceof PanelApiError && publishError.code === "plan_version_conflict" ? refresh : undefined} />}
          <DialogFooter>
            <Button variant="outline" className="h-11" onClick={() => setPublishOpen(false)}>Anuluj</Button>
            <Button className="h-11" disabled={publishing} onClick={() => void publish()}>
              {publishing ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Rocket className="size-4" aria-hidden />} Opublikuj
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StatusPill({ status, count }: { status: "clean" | "checking" | "ok" | "errors"; count: number }) {
  if (status === "clean") return <span className="rounded-full bg-muted px-3 py-1 text-muted-foreground">bez zmian</span>;
  if (status === "checking") return <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1"><Loader2 className="size-3.5 animate-spin" aria-hidden /> sprawdzanie…</span>;
  if (status === "ok") return <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 font-medium text-emerald-900"><CheckCircle2 className="size-3.5" aria-hidden /> poprawny</span>;
  return <span className="inline-flex items-center gap-1.5 rounded-full bg-red-100 px-3 py-1 font-medium text-red-900"><AlertTriangle className="size-3.5" aria-hidden /> {count} {count === 1 ? "błąd" : count < 5 ? "błędy" : "błędów"}</span>;
}

function PlanDownloads() {
  return (
    <div className="flex flex-wrap gap-2">
      <Button asChild variant="outline" className="h-11">
        <a href="/api/v1/panel/plan-docs/skill" download title="Plik SKILL.md dla agenta AI (Claude Code, Codex). Zapisz jako .claude/skills/mosir-plan-dsl/SKILL.md albo wklej do rozmowy z agentem.">
          <Bot className="size-4" aria-hidden /> Pobierz skill dla agenta
        </a>
      </Button>
      <Button asChild variant="outline" className="h-11">
        <a href="/api/v1/panel/plan-docs/docs" download title="Pełna dokumentacja DSL planu ze słownikiem pól i szablonami wygenerowanymi z kodu.">
          <Download className="size-4" aria-hidden /> Pobierz pełną dokumentację
        </a>
      </Button>
    </div>
  );
}

export function PlanScreen({ id }: { id: string }) {
  const resource = useResource(`${facilityPath(id)}/plan`, PlanResponseSchema);
  return (
    <>
      <FacilityHeading id={id} title="Plan obiektu">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <p className="max-w-3xl text-muted-foreground">
            Plan w DSL opisuje, jak obiekt działa: sloty, warstwy kalendarza, urządzenia i ścieżkę wejścia. Dane zmieniane co tydzień (blokady, cennik, godziny) są w ustawieniach.
          </p>
          <PlanDownloads />
        </div>
      </FacilityHeading>
      <FacilityNav id={id} active="plan" />
      {resource.loading && <LoadingState />}
      {resource.error !== undefined && <ErrorState error={resource.error} retry={resource.refresh} />}
      {resource.data && <PlanWorkspace key={`${resource.data.facilityId}-${resource.data.current.number}`} id={id} data={resource.data} refresh={resource.refresh} />}
    </>
  );
}
