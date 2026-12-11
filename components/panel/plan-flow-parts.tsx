"use client";

import { useState, type ReactNode } from "react";
import { Bell, CalendarClock, GitFork, KeyRound, Mail, MousePointerClick, PencilLine, Timer, Webhook, Workflow, Zap } from "lucide-react";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { FlowGraph, FlowNode, FlowPaletteGroup, PlanError } from "@/src/contracts/api";

/** Shared pieces of the flow editor: node tiles in Ride state colours, the step palette and error placement. */
// ---------------------------------------------------------------- look

type Category = FlowNode["category"];
const TONE: Record<Category, string> = {
  trigger: "bg-state-hold/12 text-state-hold",
  condition: "bg-slot-school/12 text-slot-school",
  booking: "bg-slot-free/12 text-slot-free",
  device: "bg-secondary text-foreground",
  message: "bg-secondary text-foreground",
  data: "bg-secondary text-foreground",
  control: "bg-secondary text-foreground",
  integration: "bg-secondary text-foreground",
};
function FlowIcon({ node }: { node: Pick<FlowNode, "category" | "code" | "kind"> }) {
  const props = { className: "size-[18px]", "aria-hidden": true } as const;
  if (node.kind === "trigger") return node.code === "action" ? <MousePointerClick {...props} /> : <Zap {...props} />;
  if (node.kind === "wait") return <Timer {...props} />;
  if (node.kind === "set") return <PencilLine {...props} />;
  if (node.category === "condition") return <GitFork {...props} />;
  if (node.code.endsWith(".alert")) return <Bell {...props} />;
  switch (node.category) {
    case "booking": return <CalendarClock {...props} />;
    case "device": return <KeyRound {...props} />;
    case "message": return <Mail {...props} />;
    case "integration": return <Webhook {...props} />;
    default: return <Workflow {...props} />;
  }
}
export function Tile({ node, className }: { node: Pick<FlowNode, "category" | "code" | "kind">; className?: string }) {
  return <span className={cn("grid size-9 shrink-0 place-items-center rounded-[10px]", TONE[node.category], className)}><FlowIcon node={node} /></span>;
}

// ---------------------------------------------------------------- errors → nodes

export type Problem = PlanError & { severity: "error" | "warning" };
/** Each problem belongs to the smallest node whose lines contain it. */
export function problemsByNode(flows: FlowGraph[], problems: Problem[]) {
  const map = new Map<string, Problem[]>();
  for (const problem of problems) {
    let best: FlowNode | null = null;
    for (const flow of flows) for (const node of flow.nodes) {
      if (problem.line < node.lines[0] || problem.line > node.lines[1]) continue;
      if (!best || node.lines[1] - node.lines[0] < best.lines[1] - best.lines[0]) best = node;
    }
    if (best) map.set(best.id, [...(map.get(best.id) ?? []), problem]);
  }
  return map;
}

// ---------------------------------------------------------------- palette

export function Palette({ groups, onPick, children, align = "start" }: { groups: FlowPaletteGroup[]; onPick: (code: string) => void; children: ReactNode; align?: "start" | "center" | "end" }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent className="w-80 p-0" align={align}>
        <Command>
          <CommandInput placeholder="Szukaj kroku, np. brama, e-mail, zwrot…" />
          <CommandList className="max-h-80">
            <CommandEmpty>Brak takiego kroku.</CommandEmpty>
            {groups.map((group) => (
              <CommandGroup key={group.label} heading={group.label}>
                {group.items.map((item) => (
                  <CommandItem key={item.code} value={`${item.label} ${item.hint}`} onSelect={() => { setOpen(false); onPick(item.code); }}>
                    <Tile node={{ category: item.category, code: item.code, kind: item.code === "wait" ? "wait" : item.code === "set" ? "set" : "call" }} className="size-7 rounded-lg [&_svg]:size-4" />
                    <span className="min-w-0">
                      <span className="block truncate">{item.label}</span>
                      <span className="block truncate font-mono text-[11px] text-muted-foreground">{item.hint}</span>
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

