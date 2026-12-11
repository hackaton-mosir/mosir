"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, BookOpen, Bot, CheckCircle2, Download, FileCode2, History, KeyRound, Loader2, LockKeyhole, RotateCcw, Rocket, ScanSearch, Sparkles, Workflow } from "lucide-react";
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
  type PlanError,
  type PlanResponse,
} from "@/src/contracts/api";
import { api, facilityPath, PanelApiError } from "./api";
import { useResource } from "./use-resource";
import { ErrorState, FacilityHeading, FacilityNav, LoadingState } from "./shared";
import { PlanEditor, type PlanEditorHandle } from "./plan-editor";
import { PlanForms } from "./plan-forms";
import { PlanFlow } from "./plan-flow";
import { PlanIntegrations } from "./plan-integrations";
import { cn } from "@/lib/utils";

import { Dictionary, SECTION_LABELS, Summary } from "./plan-summary";

function ErrorList({ errors, goTo }: { errors: PlanError[]; goTo: (error: PlanError) => void }) {
  return (
    <ul className="divide-y overflow-hidden rounded-xl border border-red-200 bg-red-50/60">
      {errors.map((error, i) => (
        <li key={i}>
          <button type="button" onClick={() => goTo(error)} className="flex w-full items-start gap-3 px-4 py-2.5 text-left text-sm hover:bg-red-100/60">
            <span className="shrink-0 rounded-md bg-red-600 px-1.5 py-0.5 font-mono text-xs text-white">
              L{error.line}:{error.column}
            </span>
            <span className="min-w-0">
              <span className="block text-red-900">{error.message}</span>
              <span className="font-mono text-[11px] text-red-700/70">{error.code === "warning" ? "uwaga" : "błąd"}</span>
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
  const [checkingYaml, setCheckingYaml] = useState<string | null>(null);
  const [failedCheck, setFailedCheck] = useState<{ yaml: string; error: unknown }>();
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<unknown>();
  const [tab, setTab] = useState("podglad");
  const [selectedMode, setMode] = useState<"przeplyw" | "dane" | "yaml">(data.legacyFormat ? "yaml" : "przeplyw");
  /** Errors and gaps point into the text, so going to one opens the YAML view. */
  function openText(line: number, column?: number) {
    setMode("yaml");
    requestAnimationFrame(() => editor.current?.goTo(line, column ?? 1));
  }
  const editor = useRef<PlanEditorHandle>(null);
  const request = useRef(0);
  const dirty = draft !== data.current.yaml;
  const viewingLegacy = data.legacyFormat && !dirty;
  const emptyDraft = draft.trim() === "";
  const canCheck = data.canPublish && !viewingLegacy && !emptyDraft;
  const mode = viewingLegacy ? "yaml" : selectedMode;
  const fresh = canCheck && check?.yaml === draft ? check : null;
  const checking = canCheck && checkingYaml === draft;
  const checkError = canCheck && failedCheck?.yaml === draft ? failedCheck.error : undefined;

  async function runCheck(yaml: string) {
    if (!canCheck) return;
    const ticket = ++request.current;
    setCheckingYaml(yaml);
    try {
      const result = await api(`${facilityPath(id)}/plan/validate`, PlanCheckResponseSchema, { method: "POST", body: JSON.stringify({ yaml }) });
      if (ticket === request.current) { setCheck({ ...result, yaml }); setFailedCheck(undefined); }
    } catch (error) {
      if (ticket === request.current) setFailedCheck({ yaml, error });
    } finally {
      if (ticket === request.current) setCheckingYaml(null);
    }
  }
  // Unpublished edits live only in this tab; leaving asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  // Show warnings on open for current DSL plans and debounce checks while editing.
  useEffect(() => {
    if (!canCheck) return;
    const timer = setTimeout(() => void runCheck(draft), dirty ? 650 : 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the workspace is keyed by facility and version.
  }, [draft, dirty, canCheck]);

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
        if (parsed.success) setCheck({ ok: false, errors: parsed.data, warnings: [], summary: null, changedSections: [], serverNow: new Date().toISOString(), yaml: draft });
      }
    } finally {
      setPublishing(false);
    }
  }

  const errors = fresh?.errors ?? [];
  const warnings = fresh?.warnings ?? [];
  const summary = fresh?.summary ?? (dirty ? null : data.summary);
  const changed = dirty ? fresh?.changedSections ?? [] : [];
  const status = !dirty ? "clean" : checking || !fresh ? "checking" : fresh.ok ? "ok" : "errors";

  return (
    <div className={cn("grid gap-6", mode === "yaml" && "xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]")}>
      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="inline-flex items-center gap-1.5 rounded-full border bg-background px-3 py-1 font-medium">
              <FileCode2 className="size-4" aria-hidden /> wersja {data.current.number}
              {data.current.publishedAt && <span className="text-muted-foreground">· {new Date(data.current.publishedAt).toLocaleString("pl-PL", { timeZone: "Europe/Warsaw", dateStyle: "short", timeStyle: "short" })}</span>}
            </span>
            {!emptyDraft && <StatusPill status={status} count={errors.length} />}
          </div>
          <div className="flex flex-wrap gap-2">
            {dirty && (
              <Button variant="ghost" className="h-11" onClick={() => { setDraft(data.current.yaml); setCheck(null); }}>
                <RotateCcw className="size-4" aria-hidden /> Cofnij zmiany
              </Button>
            )}
            <Button variant="outline" className="h-11" onClick={() => void runCheck(draft)} disabled={checking || !canCheck}>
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
            Plan ustala i publikuje szkoła. Podgląd tylko do odczytu.
          </p>
        )}
        {viewingLegacy && (
          <p className="flex items-center gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
            <AlertTriangle className="size-4 shrink-0" aria-hidden />
            {data.canPublish
              ? "Ten plan zapisano w starszym formacie. Aby przejść na aktualny DSL, wklej nowy plan w edytorze YAML, sprawdź go i opublikuj."
              : "Ten plan zapisano w starszym formacie. Jego treść jest dostępna w widoku YAML."}
          </p>
        )}
        <Tabs value={mode} onValueChange={(value) => setMode(value as typeof selectedMode)}>
          <TabsList aria-label="Sposób edycji planu">
            <TabsTrigger value="przeplyw" disabled={viewingLegacy}><Workflow className="size-4" aria-hidden /> Przepływ</TabsTrigger>
            <TabsTrigger value="dane" disabled={viewingLegacy}>Wiadomości i dane</TabsTrigger>
            <TabsTrigger value="yaml"><FileCode2 className="size-4" aria-hidden /> YAML</TabsTrigger>
          </TabsList>
        </Tabs>
        {mode === "przeplyw" && <PlanFlow facilityId={id} yaml={draft} errors={errors} warnings={warnings} readOnly={!data.canPublish} onChange={setDraft} onOpenText={openText} />}
        {mode === "dane" && <PlanForms yaml={draft} onChange={setDraft} readOnly={!data.canPublish} />}
        {/* The text editor stays mounted, so jumping to an error line works from the other views. */}
        <div className={mode === "yaml" ? "" : "hidden"}>
          <PlanEditor ref={editor} value={draft} onChange={setDraft} errors={errors} warnings={warnings} readOnly={!data.canPublish} label="Plan obiektu w YAML" />
        </div>
        {emptyDraft && (
          <p role="status" className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">
            Plan jest pusty. Dodaj sekcję spaces z co najmniej jedną przestrzenią.
          </p>
        )}
        {checkError !== undefined && <ErrorState error={checkError} retry={() => void runCheck(draft)} />}
        {errors.length > 0 && (
          <div className="space-y-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-red-800"><AlertTriangle className="size-4" aria-hidden /> Błędy planu ({errors.length})</h2>
            <ErrorList errors={errors} goTo={(error) => openText(error.line, error.column)} />
          </div>
        )}
        {warnings.length > 0 && (
          <div className="space-y-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-amber-800"><AlertTriangle className="size-4" aria-hidden /> Uwagi ({warnings.length})</h2>
            <ul className="space-y-1">
              {warnings.map((warning, i) => (
                <li key={i}>
                  <button type="button" onClick={() => openText(warning.line, warning.column)} className="w-full rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-left text-sm text-amber-950 hover:bg-amber-100">
                    <span className="font-mono text-xs">L{warning.line}</span> {warning.message}
                  </button>
                </li>
              ))}
            </ul>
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
            <TabsTrigger value="integracje"><KeyRound className="size-4" aria-hidden /> Integracje</TabsTrigger>
            <TabsTrigger value="historia"><History className="size-4" aria-hidden /> Historia</TabsTrigger>
            <TabsTrigger value="slownik"><BookOpen className="size-4" aria-hidden /> Słownik</TabsTrigger>
          </TabsList>
          <TabsContent value="podglad" className="mt-4">
            {summary ? <Summary summary={summary} changed={changed} /> : !emptyDraft && (
              <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                {status === "errors" ? "Popraw błędy, a pokażemy, jak obiekt będzie działał." : "Sprawdzamy plan…"}
              </p>
            )}
          </TabsContent>
          <TabsContent value="integracje" className="mt-4">
            <PlanIntegrations facilityId={data.facilityId} yaml={draft} webhooks={(summary ?? data.summary).webhooks}
              draftValid={!viewingLegacy && !emptyDraft && (!dirty || !!fresh?.ok)} onSecretsChanged={() => void runCheck(draft)} />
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
                  {data.canPublish && version.status !== "published" && (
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
          {changed.includes("devices") && (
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
            Plan w DSL opisuje, jak obiekt działa: co się wynajmuje, urządzenia, wejście, reguły, akcje i wiadomości. Nazwa, godziny, cennik i grafiki są w CMS-ie (zakładki Ustawienia oraz Grafiki i dane).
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
