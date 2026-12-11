"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, FileCode2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  PlanBlocksApplyResponseSchema,
  PlanBlocksResponseSchema,
  type PlanBlockIssue,
  type PlanBlocksApplyResponse,
  type PlanBlockState,
} from "@/src/contracts/api";
import { api, facilityPath } from "./api";
import { ErrorState } from "./shared";

type BlocklyModule = typeof import("blockly/core");
type WorkspaceSvg = import("blockly/core").WorkspaceSvg;

let blockly: Promise<BlocklyModule> | undefined;
/** Blockly touches the DOM on import, so it is loaded only in the browser and only once. */
function loadBlockly(): Promise<BlocklyModule> {
  blockly ??= Promise.all([import("blockly/core"), import("blockly/msg/pl")]).then(([B, pl]) => {
    B.setLocale(pl as unknown as Record<string, string>);
    return B;
  });
  return blockly;
}

type Gap = { line: number; column: number; message: string };

/**
 * Rules and actions of the plan as Scratch-like blocks. The server turns the plan into blocks and back,
 * so the text stays the one source of truth: every edit here rewrites the `rules` and `actions` sections.
 */
export function PlanBlocks({ facilityId, yaml, visible, readOnly = false, onApplied, onOpenText }: {
  facilityId: string;
  yaml: string;
  visible: boolean;
  /** Shows the blocks without the toolbox; nothing is written back. */
  readOnly?: boolean;
  onApplied: (result: PlanBlocksApplyResponse) => void;
  onOpenText: (line: number, column: number) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const workspace = useRef<WorkspaceSvg | null>(null);
  /** Plan text the workspace currently shows; a different `yaml` means it was edited elsewhere. */
  const synced = useRef<string | null>(null);
  const latest = useRef(yaml);
  useEffect(() => { latest.current = yaml; }, [yaml]);
  const ticket = useRef(0);
  const [gap, setGap] = useState<Gap | null>(null);
  const [loadError, setLoadError] = useState<unknown>();
  const [saving, setSaving] = useState(false);
  const [issues, setIssues] = useState<PlanBlockIssue[]>([]);

  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const saveSoonRef = useRef(() => {});

  async function save() {
    const ws = workspace.current;
    if (!ws) return;
    const B = await loadBlockly();
    const blocks = ws.getTopBlocks(true).map((b) => B.serialization.blocks.save(b, { addCoordinates: true }) as PlanBlockState);
    const mine = ++ticket.current;
    setSaving(true);
    try {
      const result = await api(`${facilityPath(facilityId)}/plan/blocks/apply`, PlanBlocksApplyResponseSchema, {
        method: "POST", body: JSON.stringify({ yaml: latest.current, workspace: { blocks: { languageVersion: 0, blocks } } }),
      });
      if (mine !== ticket.current) return;
      synced.current = result.yaml;
      setIssues(result.issues);
      showIssues(ws, result.issues);
      onApplied(result);
    } catch (error) {
      if (mine === ticket.current) setLoadError(error);
    } finally {
      if (mine === ticket.current) setSaving(false);
    }
  }


  // Every real edit (not a scroll or a selection) is written back into the plan after a short pause.
  useEffect(() => {
    saveSoonRef.current = () => {
      if (synced.current === null) return;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void save(), 450);
    };
  });
  useEffect(() => () => clearTimeout(timer.current), []);

  // (Re)open the blocks whenever the tab is shown and the text changed somewhere else.
  useEffect(() => {
    if (!visible || synced.current === yaml) return;
    let cancelled = false;
    const text = yaml;
    void (async () => {
      try {
        const [B, plan] = await Promise.all([
          loadBlockly(),
          api(`${facilityPath(facilityId)}/plan/blocks`, PlanBlocksResponseSchema, { method: "POST", body: JSON.stringify({ yaml: text }) }),
        ]);
        if (cancelled) return;
        setLoadError(undefined);
        if (!plan.ok) { setGap(plan); synced.current = null; return; }
        setGap(null);
        for (const def of plan.defs) delete B.Blocks[def.type];
        B.common.defineBlocksWithJsonArray(plan.defs);
        const ws = workspace.current ?? inject(B, host.current!, readOnly ? null : plan.toolbox, () => saveSoonRef.current());
        workspace.current = ws;
        if (!readOnly) ws.updateToolbox(plan.toolbox as never);
        B.Events.disable();
        try {
          B.serialization.workspaces.load(plan.workspace, ws, { recordUndo: false });
          // The server cannot measure blocks; stack them by their rendered height so tall rules do not overlap.
          let top = 24;
          for (const block of ws.getTopBlocks(true)) {
            const at = block.getRelativeToSurfaceXY();
            block.moveBy(24 - at.x, top - at.y);
            top += block.getHeightWidth().height + 40;
          }
        } finally { B.Events.enable(); }
        ws.clearUndo();
        synced.current = text;
        setIssues([]);
        B.svgResize(ws);
      } catch (error) {
        if (!cancelled) setLoadError(error);
      }
    })();
    return () => { cancelled = true; };
  }, [visible, yaml, facilityId, readOnly]);

  // Blockly measures its container; a hidden tab has none, so resize when it shows again.
  useEffect(() => {
    if (visible && workspace.current) void loadBlockly().then((B) => B.svgResize(workspace.current!));
  }, [visible]);

  useEffect(() => () => { workspace.current?.dispose(); workspace.current = null; }, []);

  if (gap) {
    return (
      <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950">
        <p className="flex items-start gap-2 font-semibold"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> Tego planu nie da się teraz pokazać jako bloki</p>
        <p><span className="rounded bg-amber-200 px-1.5 py-0.5 font-mono text-xs">L{gap.line}:{gap.column}</span> {gap.message}</p>
        <Button variant="outline" className="h-10" onClick={() => onOpenText(gap.line, gap.column)}>
          <FileCode2 className="size-4" aria-hidden /> Popraw w YAML
        </Button>
      </div>
    );
  }
  const errors = issues.filter((i) => i.severity === "error").length;
  return (
    <div className="space-y-2">
      {loadError !== undefined && <ErrorState error={loadError} retry={() => { synced.current = null; setLoadError(undefined); }} />}
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{readOnly ? "Podgląd reguł i akcji jako bloki (tylko do odczytu)." : "Przeciągaj bloki z lewej. Każda zmiana od razu trafia do planu (sekcje rules i actions)."}</span>
        <span className="inline-flex items-center gap-1.5">
          {saving && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
          {errors > 0 && <span className="rounded-full bg-red-100 px-2 py-0.5 font-semibold text-red-900">{errors} {errors === 1 ? "problem" : "problemy"} na blokach</span>}
        </span>
      </div>
      <div ref={host} className="h-[680px] w-full overflow-hidden rounded-xl border bg-white" aria-label="Edytor bloków planu" />
    </div>
  );
}

function inject(B: BlocklyModule, el: HTMLElement, toolbox: unknown | null, changed: () => void): WorkspaceSvg {
  const theme = B.Theme.defineTheme("mosir", {
    name: "mosir", base: B.Themes.Classic, startHats: true,
    fontStyle: { family: "inherit", weight: "600", size: 11 },
    componentStyles: { workspaceBackgroundColour: "#fafafa", toolboxBackgroundColour: "#f4f4f5", flyoutBackgroundColour: "#e4e4e7", flyoutOpacity: 0.95 },
  });
  const ws = B.inject(el, {
    ...(toolbox ? { toolbox: toolbox as never } : { readOnly: true }), theme, renderer: "zelos", trashcan: true, sounds: false,
    grid: { spacing: 24, length: 2, colour: "#e4e4e7", snap: true },
    zoom: { controls: true, wheel: false, startScale: 0.8, maxScale: 1.6, minScale: 0.4, scaleSpeed: 1.15 },
    move: { scrollbars: true, drag: true, wheel: true },
  });
  ws.addChangeListener((event) => { if (!event.isUiEvent) changed(); });
  return ws;
}

/** Problems from the server go on the blocks they are about, like Scratch's warning bubbles. */
function showIssues(ws: WorkspaceSvg, issues: PlanBlockIssue[]) {
  for (const block of ws.getAllBlocks(false)) block.setWarningText(null);
  const byBlock = new Map<string, string[]>();
  for (const issue of issues) byBlock.set(issue.blockId, [...(byBlock.get(issue.blockId) ?? []), issue.message]);
  for (const [id, messages] of byBlock) ws.getBlockById(id)?.setWarningText(messages.join("\n"));
}
