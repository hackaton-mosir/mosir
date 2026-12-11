"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, FileCode2, ListPlus, Loader2, Minus, Plus, Scan, Trash2, Zap } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { PlanFlowResponseSchema, type FlowEdit, type FlowGraph, type FlowPaletteGroup, type PlanError, type PlanFlowResponse } from "@/src/contracts/api";
import { api, facilityPath } from "./api";
import { Inspector } from "./plan-flow-inspector";
import { Palette, problemsByNode, Tile, type Problem } from "./plan-flow-parts";
import { ErrorState } from "./shared";

/**
 * Plan logic as flows (n8n style): rules and actions on the left, the selected flow as a graph,
 * step settings on the right. Every edit goes through the server and comes back as plan text.
 */

// Grid → pixels. Nodes have a fixed size, so edges are computed without measuring the DOM.
const COL = 232, ROW = 112, W = 196, H = 72, PAD_X = 28, PAD_Y = 56, SLOT = 32;
const at = (col: number, row: number) => ({ x: PAD_X + col * COL, y: PAD_Y + row * ROW });

// ---------------------------------------------------------------- canvas

function edgePath(a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = Math.max(48, (b.x - a.x) / 2);
  return `M${a.x} ${a.y} C${a.x + dx} ${a.y}, ${b.x - dx} ${b.y}, ${b.x} ${b.y}`;
}

function Canvas({ flow, selected, problems, palette, readOnly, onSelect, onEdit, onOpenText }: {
  flow: FlowGraph; selected: string | null; problems: Map<string, Problem[]>; palette: FlowPaletteGroup[]; readOnly: boolean;
  onSelect: (id: string | null) => void; onEdit: (edit: FlowEdit) => void; onOpenText: (line: number) => void;
}) {
  // null = fit the flow to the width of the canvas (n8n "zoom to fit"); buttons set an explicit zoom.
  const [manual, setManual] = useState<number | null>(null);
  const [fit, setFit] = useState(1);
  const box = useRef<HTMLDivElement>(null);
  const nodes = new Map(flow.nodes.map((n) => [n.id, n]));
  const slots = new Map(flow.slots.map((s) => [s.id, s]));
  const cols = Math.max(...flow.nodes.map((n) => n.col), ...flow.slots.map((s) => s.col), 0) + 1;
  const rows = Math.max(...flow.nodes.map((n) => n.row), ...flow.slots.map((s) => s.row), 0) + 1;
  const width = PAD_X * 2 + (cols - 1) * COL + W, height = PAD_Y + (rows - 1) * ROW + H + 96;
  useEffect(() => {
    const el = box.current; if (!el) return;
    const update = () => setFit(Math.min(1, Math.max(0.75, +((el.clientWidth - 8) / width).toFixed(2))));
    update();
    const observer = new ResizeObserver(update); observer.observe(el);
    return () => observer.disconnect();
  }, [width]);
  const zoom = manual ?? fit;
  const step = (delta: number) => setManual(Math.min(1.5, Math.max(0.5, +(zoom + delta).toFixed(1))));
  const out = (id: string) => { const n = nodes.get(id)!; const p = at(n.col, n.row); return { x: p.x + W, y: p.y + H / 2 }; };
  const into = (id: string) => {
    const n = nodes.get(id); if (n) { const p = at(n.col, n.row); return { x: p.x, y: p.y + H / 2 }; }
    const s = slots.get(id)!; const p = at(s.col, s.row); return { x: p.x, y: p.y + H / 2 };
  };

  return (
    <div className="relative min-h-0 flex-1">
      <div ref={box} className="absolute inset-0 overflow-auto bg-[radial-gradient(var(--border)_1px,transparent_1px)] [background-size:20px_20px]" onClick={() => onSelect(null)}>
        <div className="relative" style={{ width: width * zoom, height: height * zoom }}>
          <div className="absolute left-0 top-0 origin-top-left" style={{ width, height, transform: `scale(${zoom})` }}>
            <svg className="pointer-events-none absolute inset-0 overflow-visible" width={width} height={height} aria-hidden>
              {flow.edges.map((e, i) => (
                <path key={i} d={edgePath(out(e.from), into(e.to))} fill="none" className="stroke-muted-foreground/45" strokeWidth={2} strokeDasharray={e.dashed || slots.has(e.to) ? "5 5" : undefined} />
              ))}
            </svg>
            {flow.edges.filter((e) => e.label).map((e, i) => {
              const a = out(e.from), b = into(e.to);
              return (
                <span key={`l${i}`} className="absolute z-10 max-w-36 truncate rounded-full border bg-card px-2 text-[11px] font-medium leading-5 text-muted-foreground"
                  style={{ left: a.x + 14, top: a.y + (b.y > a.y + 4 ? 8 : b.y < a.y - 4 ? -28 : -24) }}>{e.label}</span>
              );
            })}
            {flow.nodes.map((node) => {
              const p = at(node.col, node.row);
              const issues = problems.get(node.id) ?? [];
              const isError = issues.some((i) => i.severity === "error");
              const isSelected = node.id === selected;
              return (
                <div key={node.id} className="absolute" style={{ left: p.x, top: p.y, width: W }} onClick={(event) => event.stopPropagation()}>
                  {isSelected && (
                    <div className="absolute -top-12 left-1/2 z-20 flex -translate-x-1/2 gap-0.5 rounded-full border bg-card p-1 shadow-sm" role="toolbar" aria-label="Krok">
                      {!readOnly && node.list && (
                        <Palette groups={palette} onPick={(code) => onEdit({ op: "insert", list: node.list!.path, index: node.list!.index, code })}>
                          <Button size="icon" variant="ghost" className="size-8 rounded-full" aria-label="Dodaj krok po tym"><ListPlus className="size-4" aria-hidden /></Button>
                        </Palette>
                      )}
                      <Button size="icon" variant="ghost" className="size-8 rounded-full" aria-label="Pokaż w YAML" onClick={() => onOpenText(node.lines[0])}><FileCode2 className="size-4" aria-hidden /></Button>
                      {!readOnly && node.removable && (
                        <Button size="icon" variant="ghost" className="size-8 rounded-full text-state-conflict hover:text-state-conflict" aria-label="Usuń krok"
                          onClick={() => { onSelect(null); onEdit({ op: "remove", path: node.path }); }}><Trash2 className="size-4" aria-hidden /></Button>
                      )}
                    </div>
                  )}
                  <button type="button" onClick={() => onSelect(node.id)} aria-pressed={isSelected}
                    className={cn(
                      "relative grid h-[72px] w-full grid-cols-[36px_minmax(0,1fr)] items-center gap-2.5 border bg-card px-3 text-left shadow-[0_1px_0_oklch(0_0_0/0.06),0_2px_8px_oklch(0_0_0/0.05)] transition-colors hover:border-input",
                      node.kind === "trigger" ? "rounded-l-[36px] rounded-r-xl pl-3.5" : "rounded-xl",
                      isError && "border-state-conflict",
                      isSelected && (isError ? "ring-2 ring-state-conflict" : "ring-2 ring-foreground"),
                    )}>
                    {node.kind === "trigger" && (
                      <span className="absolute -left-3 top-1/2 grid size-[22px] -translate-y-1/2 place-items-center rounded-full bg-state-hold text-white ring-[3px] ring-background">
                        <Zap className="size-3" aria-hidden />
                      </span>
                    )}
                    <Tile node={node} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold leading-tight">{node.title}</span>
                      <span className="block truncate text-xs text-muted-foreground">{node.subtitle}</span>
                    </span>
                    {issues.length > 0 && (
                      <span className={cn("absolute -right-2.5 -top-2.5 grid size-[22px] place-items-center rounded-full text-white ring-[3px] ring-background", isError ? "bg-state-conflict" : "bg-state-hold")}
                        aria-label={`${issues.length} ${isError ? "błąd" : "uwaga"}`}>
                        <AlertTriangle className="size-3" aria-hidden />
                      </span>
                    )}
                    {node.kind !== "trigger" && <span className="absolute -left-[7px] top-1/2 size-3 -translate-y-1/2 rounded-full border-2 border-muted-foreground/60 bg-background" />}
                    <span className="absolute -right-[7px] top-1/2 size-3 -translate-y-1/2 rounded-full border-2 border-muted-foreground/60 bg-background" />
                  </button>
                </div>
              );
            })}
            {!readOnly && flow.slots.map((slot) => {
              const p = at(slot.col, slot.row);
              return (
                <div key={slot.id} className="absolute" style={{ left: p.x, top: p.y + (H - SLOT) / 2 }} onClick={(event) => event.stopPropagation()}>
                  <Palette groups={palette} onPick={(code) => onEdit({ op: "insert", list: slot.list, index: slot.index, code })}>
                    <Button variant="outline" size="icon" className="size-8 rounded-lg border-dashed border-input text-muted-foreground" aria-label="Dodaj krok"><Plus className="size-4" aria-hidden /></Button>
                  </Palette>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div className="pointer-events-none absolute inset-x-4 bottom-4 flex items-center">
        <div className="pointer-events-auto flex items-center rounded-full border bg-card p-1 shadow-sm" role="group" aria-label="Powiększenie">
          <Button size="icon" variant="ghost" className="size-8 rounded-full" aria-label="Pomniejsz" onClick={() => step(-0.1)}><Minus className="size-4" aria-hidden /></Button>
          <span className="w-11 text-center text-xs tabular-nums text-muted-foreground">{Math.round(zoom * 100)}%</span>
          <Button size="icon" variant="ghost" className="size-8 rounded-full" aria-label="Powiększ" onClick={() => step(0.1)}><Plus className="size-4" aria-hidden /></Button>
          <Button size="icon" variant="ghost" className="size-8 rounded-full" aria-label="Dopasuj do szerokości" onClick={() => setManual(null)}><Scan className="size-4" aria-hidden /></Button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- editor

export function PlanFlow({ facilityId, yaml, errors, warnings, readOnly = false, onChange, onOpenText }: {
  facilityId: string; yaml: string; errors: PlanError[]; warnings: PlanError[]; readOnly?: boolean;
  onChange: (yaml: string) => void; onOpenText: (line: number, column?: number) => void;
}) {
  const [flow, setFlow] = useState<PlanFlowResponse | null>(null);
  const [loadError, setLoadError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [flowId, setFlowId] = useState<string | null>(null);
  const [nodeId, setNodeId] = useState<string | null>(null);
  const ticket = useRef(0);

  async function load(body: { yaml: string; edit?: FlowEdit }) {
    const mine = ++ticket.current;
    setBusy(true);
    try {
      const result = await api(`${facilityPath(facilityId)}/plan/flow`, PlanFlowResponseSchema, { method: "POST", body: JSON.stringify(body) });
      if (mine !== ticket.current) return;
      setFlow(result); setLoadError(undefined);
      if (body.edit) onChange(result.yaml);
    } catch (error) {
      if (mine === ticket.current) setLoadError(error);
    } finally {
      if (mine === ticket.current) setBusy(false);
    }
  }
  // Text typed in the YAML view: read the graph again (skip when the text came from our own edit).
  useEffect(() => {
    if (flow?.yaml === yaml) return;
    const timer = setTimeout(() => void load({ yaml }), 250);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load is stable for a facility; re-run only on text changes.
  }, [yaml]);

  const flows = useMemo(() => (flow?.ok ? flow.flows : []), [flow]);
  const problems = useMemo(() => problemsByNode(flows, [
    ...errors.map((e) => ({ ...e, severity: "error" as const })), ...warnings.map((w) => ({ ...w, severity: "warning" as const })),
  ]), [flows, errors, warnings]);
  const current = flows.find((f) => f.id === flowId) ?? flows[0] ?? null;
  const node = current?.nodes.find((n) => n.id === nodeId) ?? null;
  const edit = (e: FlowEdit) => { if (!readOnly) void load({ yaml, edit: e }); };
  const flowIssues = (f: FlowGraph) => f.nodes.flatMap((n) => problems.get(n.id) ?? []);

  if (loadError !== undefined && !flow) return <ErrorState error={loadError} retry={() => void load({ yaml })} />;
  if (!flow) return <Card className="grid h-[640px] place-items-center text-sm text-muted-foreground"><Loader2 className="size-5 animate-spin" aria-label="Wczytywanie" /></Card>;
  if (!flow.ok) {
    return (
      <Card className="flex flex-col items-start gap-3 p-6">
        <p className="flex items-center gap-2 font-medium text-state-conflict"><AlertTriangle className="size-4" aria-hidden /> {flow.message}</p>
        <Button variant="outline" className="h-11" onClick={() => onOpenText(flow.line, flow.column)}><FileCode2 className="size-4" aria-hidden /> Przejdź do linii {flow.line}</Button>
      </Card>
    );
  }

  return (
    <Card className="grid h-[680px] grid-cols-1 gap-0 overflow-hidden p-0 lg:grid-cols-[224px_minmax(0,1fr)_320px]">
      <aside className="flex min-h-0 flex-col border-b lg:border-r lg:border-b-0" aria-label="Reguły i akcje">
        <ScrollArea className="min-h-0 flex-1">
          {(["rule", "action"] as const).map((kind) => (
            <section key={kind} className="p-3">
              <div className="flex items-center justify-between px-1 pb-2">
                <h3 className="mk-heading text-sm">{kind === "rule" ? "Reguły" : "Akcje (przyciski)"}</h3>
                {!readOnly && (
                  <Button variant="ghost" size="sm" className="h-8 gap-1 rounded-full px-2.5"
                    onClick={() => edit(kind === "rule" ? { op: "add-rule", name: `Nowa reguła ${flows.filter((f) => f.kind === "rule").length + 1}` }
                      : { op: "add-action", name: "Nowa akcja", label: "Nowa akcja" })}>
                    <Plus className="size-3.5" aria-hidden /> Nowa
                  </Button>
                )}
              </div>
              <ul className="space-y-1">
                {flows.filter((f) => f.kind === kind).map((f) => {
                  const issues = flowIssues(f);
                  const active = f.id === current?.id;
                  return (
                    <li key={f.id}>
                      <button type="button" aria-current={active} onClick={() => { setFlowId(f.id); setNodeId(null); }}
                        className={cn("grid w-full grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-xl px-2 py-2.5 text-left hover:bg-muted", active && "bg-secondary ring-1 ring-border")}>
                        <Tile node={f.nodes[0]} className="size-8 rounded-lg [&_svg]:size-4" />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold">{f.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">{f.summary}</span>
                        </span>
                        <span className={cn("size-2 rounded-full", issues.some((i) => i.severity === "error") ? "bg-state-conflict" : issues.length ? "bg-state-hold" : "bg-state-ok")}
                          title={issues.length ? `${issues.length} do poprawienia` : "Bez błędów"} />
                      </button>
                    </li>
                  );
                })}
                {!flows.some((f) => f.kind === kind) && <li className="px-2 py-2 text-xs text-muted-foreground">{kind === "rule" ? "Plan nie ma jeszcze reguł." : "Brak akcji."}</li>}
              </ul>
            </section>
          ))}
        </ScrollArea>
      </aside>

      <section className="flex min-h-0 flex-col border-b lg:border-b-0" aria-label={current ? `Przepływ: ${current.name}` : "Przepływ"}>
        {current ? (
          <>
            <div className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
              <h3 className="mk-heading min-w-0 truncate text-xl">{current.name}</h3>
              {(() => {
                const issues = flowIssues(current); const errs = issues.filter((i) => i.severity === "error").length;
                return errs ? <Badge className="rounded-full bg-state-conflict/10 text-state-conflict hover:bg-state-conflict/10"><AlertTriangle className="size-3" aria-hidden /> {errs} {errs === 1 ? "błąd" : "błędy"}</Badge>
                  : <Badge className="rounded-full bg-state-ok/10 text-state-ok hover:bg-state-ok/10">gotowa</Badge>;
              })()}
              {busy && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Zapisywanie" />}
              <div className="flex-1" />
              {!readOnly && (
              <>
              {current.kind === "rule" || current.kind === "action" ? (
                <Palette groups={flow.palette} align="end" onPick={(code) => edit({ op: "insert", list: [...current.path, "do"], index: current.nodes.filter((n) => n.list && n.list.path.join(".") === [...current.path, "do"].join(".")).length, code })}>
                  <Button variant="outline" className="h-10 rounded-full"><Plus className="size-4" aria-hidden /> Dodaj krok</Button>
                </Palette>
              ) : null}
              <Button variant="ghost" size="icon" className="size-10 rounded-full text-state-conflict hover:text-state-conflict" aria-label={`Usuń ${current.kind === "rule" ? "regułę" : "akcję"}`}
                onClick={() => { setFlowId(null); setNodeId(null); edit({ op: "remove", path: current.path }); }}><Trash2 className="size-4" aria-hidden /></Button>
              </>
              )}
            </div>
            <Canvas flow={current} selected={node?.id ?? null} problems={problems} palette={flow.palette} readOnly={readOnly}
              onSelect={setNodeId} onEdit={edit} onOpenText={(line) => onOpenText(line)} />
          </>
        ) : (
          <div className="grid flex-1 place-items-center p-8 text-center text-sm text-muted-foreground">Dodaj pierwszą regułę przyciskiem „Nowa”.</div>
        )}
      </section>

      <aside className="min-h-0 lg:border-l" aria-label="Ustawienia kroku">
        {current && <Inspector key={node?.id ?? current.id} flow={current} node={node} issues={node ? problems.get(node.id) ?? [] : []} messages={flow.messages} readOnly={readOnly} onEdit={edit} onOpenText={onOpenText} />}
      </aside>
    </Card>
  );
}
