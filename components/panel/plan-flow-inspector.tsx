"use client";

import { useState } from "react";
import { AlertTriangle, FileCode2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { FlowEdit, FlowGraph, FlowNode, FlowParam } from "@/src/contracts/api";
import { Tile, type Problem } from "./plan-flow-parts";

// ---------------------------------------------------------------- inspector

function ParamField({ param, messages, onCommit }: { param: FlowParam; messages: string[]; onCommit: (value: string | null) => void }) {
  const [value, setValue] = useState(param.value ?? "");
  const id = `param-${param.path.join("-")}`;
  const commit = () => { if (value !== (param.value ?? "")) onCommit(value === "" ? null : value); };
  const label = (
    <Label htmlFor={id} className="mb-1.5 flex items-center justify-between gap-2">
      <span>{param.label}</span>
      {param.required && <span className="text-xs font-normal text-muted-foreground">wymagane</span>}
    </Label>
  );
  if (param.kind === "message") {
    return (
      <div>
        {label}
        <Select value={param.value ?? ""} onValueChange={(v) => onCommit(v)}>
          <SelectTrigger id={id} className="h-11 w-full"><SelectValue placeholder="Wybierz wiadomość" /></SelectTrigger>
          <SelectContent>{messages.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
        </Select>
      </div>
    );
  }
  if (param.kind === "text") {
    return (
      <div>
        {label}
        <Textarea id={id} value={value} rows={value.length > 60 ? 3 : 2} onChange={(e) => setValue(e.target.value)} onBlur={commit}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) commit(); }} className="min-h-11" />
        <p className="mt-1.5 text-xs text-muted-foreground">Możesz wstawić wartości: {"{{ booking.start | time }}"}</p>
      </div>
    );
  }
  return (
    <div>
      {label}
      <div className="relative">
        <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 rounded-md bg-slot-school/12 px-1.5 font-mono text-xs font-semibold italic text-slot-school">fx</span>
        <Input id={id} value={value} onChange={(e) => setValue(e.target.value)} onBlur={commit}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commit(); } }} className="h-11 pl-11 font-mono text-[13px]" spellCheck={false} />
      </div>
    </div>
  );
}

const WHEN_HINTS = ["booking.confirmed", "booking.ended", "2h before booking", "every day 06:30", "brama.failed"];

export function Inspector({ flow, node, issues, messages, readOnly, onEdit, onOpenText }: {
  flow: FlowGraph; node: FlowNode | null; issues: Problem[]; messages: string[]; readOnly: boolean;
  onEdit: (edit: FlowEdit) => void; onOpenText: (line: number, column?: number) => void;
}) {
  if (!node) {
    return (
      <div className="flex h-full flex-col gap-4 p-5">
        <div>
          <h3 className="mk-heading text-lg">{flow.name}</h3>
          <p className="text-sm text-muted-foreground">{flow.summary}</p>
        </div>
        <p className="rounded-xl bg-muted p-4 text-sm">
          Kliknij krok, aby zmienić jego ustawienia. Przycisk <Plus className="inline size-3.5" aria-label="plus" /> dodaje krok w tym miejscu, a pasek nad zaznaczonym krokiem dodaje następny albo go usuwa.
        </p>
        <p className="text-sm text-muted-foreground">
          Kroki wykonują się po kolei, od lewej. Błąd kroku zatrzymuje regułę i trafia do dyspozytora.
        </p>
        <Button variant="outline" className="mt-auto h-11" onClick={() => onOpenText(flow.lines[0])}><FileCode2 className="size-4" aria-hidden /> Pokaż w YAML</Button>
      </div>
    );
  }
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-3 border-b p-4">
        <Tile node={node} className="size-10" />
        <div className="min-w-0">
          <h3 className="mk-heading truncate text-lg">{node.title}</h3>
          <p className="truncate font-mono text-xs text-muted-foreground">{node.code}</p>
        </div>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-4 p-4">
          {issues.map((issue, i) => (
            <button key={i} type="button" onClick={() => onOpenText(issue.line, issue.column)}
              className={cn("flex gap-2 rounded-xl p-3 text-left text-sm", issue.severity === "error" ? "bg-state-conflict/10 text-state-conflict" : "bg-state-hold/10 text-state-hold")}>
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span><span className="font-medium">{issue.message}</span> <span className="font-mono text-xs opacity-70">L{issue.line}</span></span>
            </button>
          ))}
          {/* A disabled fieldset turns off every field and hint below in read-only mode. */}
          <fieldset disabled={readOnly} className="contents">
          {node.params.map((param) => (
            <ParamField key={`${param.path.join(".")}:${param.value ?? ""}`} param={param} messages={messages}
              onCommit={(value) => onEdit({ op: "set", path: param.path, value })} />
          ))}
          {node.kind === "trigger" && node.code === "when" && (
            <div className="flex flex-wrap gap-1.5">
              {WHEN_HINTS.map((hint) => (
                <Button key={hint} variant="secondary" size="sm" className="h-8 rounded-full font-mono text-xs" onClick={() => onEdit({ op: "set", path: [...node.path, "when"], value: hint })}>{hint}</Button>
              ))}
            </div>
          )}
          </fieldset>
          {node.kind === "call" && node.params.length === 0 && <p className="text-sm text-muted-foreground">Ten krok nie ma ustawień.</p>}
          {node.code.startsWith("customer.notify") && (
            <p className="rounded-xl bg-muted p-3 text-sm">E-mail wysyła system poczty (Resend). Treść wiadomości z planu zmienisz w sekcji <span className="font-mono">messages</span>.</p>
          )}
          {node.code.includes(".cancel") && (
            <p className="rounded-xl bg-muted p-3 text-sm">Klienci dostaną e-mail „Rezerwacja anulowana”, a zwrot pójdzie według ustawienia powyżej.</p>
          )}
        </div>
      </ScrollArea>
      <Separator />
      <button type="button" className="flex items-center gap-2 px-4 py-3 text-left text-xs text-muted-foreground hover:text-foreground" onClick={() => onOpenText(node.lines[0])}>
        <FileCode2 className="size-3.5" aria-hidden /> W YAML: linia {node.lines[0]}{node.lines[1] > node.lines[0] ? `–${node.lines[1]}` : ""}
      </button>
    </div>
  );
}

