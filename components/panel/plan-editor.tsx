"use client";

import { forwardRef, useImperativeHandle, useMemo, useRef, type ReactNode } from "react";
import type { PlanError } from "@/src/contracts/api";

const LINE = 22;
const PAD = 12;

/** Minimal YAML tokenizer for display only; the server parser stays the source of truth. */
function highlight(line: string): ReactNode[] {
  const out: ReactNode[] = [];
  const comment = line.match(/^(\s*)(#.*)$/);
  if (comment) return [comment[1], <span key="c" className="text-zinc-500 italic">{comment[2]}</span>];
  const key = line.match(/^(\s*(?:-\s+)?)([\w-]+)(:)(?=\s|$)/);
  let rest = line;
  if (key) {
    out.push(key[1]);
    out.push(<span key="k" className={key[1].length === 0 ? "font-semibold text-sky-300" : "text-sky-300"}>{key[2]}</span>);
    out.push(<span key="p" className="text-zinc-500">{key[3]}</span>);
    rest = line.slice(key[0].length);
  }
  const pattern = /(#.*$)|("(?:[^"\\]|\\.)*"|'[^']*')|(settings\.[\w-]+)|(\b\d+(?:m|h|d)?\b)|(\b(?:true|false|null|sim|lock|switch|intercom|single|recurring|school|operator|pin)\b)|([\w-]+(?=:\s))/g;
  let last = 0;
  let index = 0;
  for (const match of rest.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > last) out.push(rest.slice(last, start));
    const [text, isComment, isString, isRef, isNumber, isKeyword, isInlineKey] = match;
    const cls = isComment ? "text-zinc-500 italic" : isString ? "text-emerald-300" : isRef ? "text-amber-300 underline decoration-amber-300/40 underline-offset-2"
      : isNumber ? "text-violet-300" : isKeyword ? "text-pink-300" : isInlineKey ? "text-sky-300" : "";
    out.push(<span key={index++} className={cls}>{text}</span>);
    last = start + text.length;
  }
  if (last < rest.length) out.push(rest.slice(last));
  return out;
}

export function YamlView({ value, className = "" }: { value: string; className?: string }) {
  const lines = value.split("\n");
  return (
    <div className={`overflow-auto rounded-xl border border-zinc-800 bg-zinc-950 font-mono text-[13px] text-zinc-100 ${className}`}>
      <div className="flex min-w-max">
        <div aria-hidden className="sticky left-0 select-none bg-zinc-900 py-3 text-right text-zinc-600">
          {lines.map((_, i) => <div key={i} className="px-3" style={{ height: LINE, lineHeight: `${LINE}px` }}>{i + 1}</div>)}
        </div>
        <pre className="m-0 px-4 py-3 whitespace-pre" style={{ lineHeight: `${LINE}px` }}>
          {lines.map((line, i) => <div key={i} style={{ height: LINE }}>{highlight(line)}{"\n"}</div>)}
        </pre>
      </div>
    </div>
  );
}

export type PlanEditorHandle = { goTo: (line: number, column?: number) => void };

export const PlanEditor = forwardRef<PlanEditorHandle, {
  value: string;
  onChange: (value: string) => void;
  errors: PlanError[];
  readOnly?: boolean;
  label: string;
}>(function PlanEditor({ value, onChange, errors, readOnly = false, label }, ref) {
  const textarea = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const lines = value.split("\n");
  const errorLines = useMemo(() => {
    const map = new Map<number, string>();
    for (const error of errors) if (!error.file && !map.has(error.line)) map.set(error.line, error.message);
    return map;
  }, [errors]);
  useImperativeHandle(ref, () => ({
    goTo(line, column = 1) {
      const area = textarea.current;
      if (!area) return;
      const offset = lines.slice(0, line - 1).reduce((sum, text) => sum + text.length + 1, 0) + column - 1;
      area.focus({ preventScroll: true });
      area.setSelectionRange(offset, offset + Math.max(1, (lines[line - 1]?.length ?? 1) - column + 1));
      scroller.current?.scrollTo({ top: Math.max(0, (line - 4) * LINE), behavior: "smooth" });
    },
  }), [lines]);
  function onKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Tab" || readOnly) return;
    event.preventDefault();
    const area = event.currentTarget;
    const { selectionStart: start, selectionEnd: end } = area;
    const next = `${value.slice(0, start)}  ${value.slice(end)}`;
    onChange(next);
    requestAnimationFrame(() => area.setSelectionRange(start + 2, start + 2));
  }
  return (
    <div ref={scroller} className="relative max-h-[68vh] min-h-[420px] overflow-auto rounded-xl border border-zinc-800 bg-zinc-950 font-mono text-[13px] text-zinc-100 shadow-inner">
      <div className="flex min-w-max">
        <div aria-hidden className="sticky left-0 z-20 select-none border-r border-zinc-800 bg-zinc-900 text-right text-zinc-600" style={{ paddingTop: PAD, paddingBottom: PAD }}>
          {lines.map((_, i) => (
            <div key={i} title={errorLines.get(i + 1)} className={`flex items-center justify-end gap-1.5 px-3 ${errorLines.has(i + 1) ? "bg-red-500/25 font-semibold text-red-200" : ""}`} style={{ height: LINE }}>
              {errorLines.has(i + 1) && <span className="size-1.5 rounded-full bg-red-400" />}
              {i + 1}
            </div>
          ))}
        </div>
        <div className="relative min-w-[64ch] flex-1">
          {[...errorLines.keys()].map((line) => (
            <div key={line} aria-hidden className="absolute inset-x-0 border-y border-red-500/30 bg-red-500/15" style={{ top: PAD + (line - 1) * LINE, height: LINE }} />
          ))}
          <pre aria-hidden className="pointer-events-none relative m-0 px-4 whitespace-pre" style={{ lineHeight: `${LINE}px`, paddingTop: PAD, paddingBottom: PAD }}>
            {lines.map((line, i) => <div key={i} style={{ height: LINE }}>{highlight(line)}{"\n"}</div>)}
          </pre>
          <textarea
            ref={textarea}
            aria-label={label}
            value={value}
            readOnly={readOnly}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={onKeyDown}
            wrap="off"
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            className="absolute inset-0 block h-full w-full resize-none overflow-hidden bg-transparent px-4 whitespace-pre text-transparent caret-amber-300 outline-none selection:bg-sky-500/40 selection:text-transparent"
            style={{ lineHeight: `${LINE}px`, paddingTop: PAD, paddingBottom: PAD, fontFamily: "inherit", fontSize: "inherit" }}
          />
        </div>
      </div>
    </div>
  );
});
