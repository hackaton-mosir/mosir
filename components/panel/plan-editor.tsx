"use client";

import { forwardRef, useImperativeHandle, useMemo, useRef, type ReactNode } from "react";
import type { PlanError } from "@/src/contracts/api";

const LINE = 22;
const PAD = 12;

/** `{{ … }}` / `{% … %}` inside a value, with `secrets.x` marked apart: what the template engine will read. */
function templates(text: string, base: string, key: number): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0; let index = 0;
  for (const match of text.matchAll(/\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}|\{\{[\s\S]*$/g)) {
    const start = match.index ?? 0;
    if (start > last) out.push(<span key={`${key}-${index++}`} className={base}>{text.slice(last, start)}</span>);
    const parts = match[0].split(/(secrets\.[a-z0-9_]*)/);
    out.push(<span key={`${key}-${index++}`} className="text-amber-200">{parts.map((part, i) => i % 2
      ? <span key={i} className="rounded-sm bg-rose-500/20 text-rose-300">{part}</span> : part)}</span>);
    last = start + match[0].length;
  }
  if (last < text.length) out.push(<span key={`${key}-${index++}`} className={base}>{text.slice(last)}</span>);
  return out;
}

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
    if (isString && text.includes("{")) out.push(...templates(text, cls, index++));
    else out.push(<span key={index++} className={cls}>{text}</span>);
    last = start + text.length;
  }
  // Unquoted text (block scalars, plain values) can hold placeholders too.
  if (last < rest.length) {
    const tail = rest.slice(last);
    out.push(...(tail.includes("{") ? templates(tail, "", index++) : [tail]));
  }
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
  warnings?: PlanError[];
  readOnly?: boolean;
  label: string;
}>(function PlanEditor({ value, onChange, errors, warnings = [], readOnly = false, label }, ref) {
  const textarea = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const lines = value.split("\n");
  const errorLines = useMemo(() => {
    const map = new Map<number, string>();
    for (const error of errors) if (!map.has(error.line)) map.set(error.line, error.message);
    return map;
  }, [errors]);
  const warningLines = useMemo(() => {
    const map = new Map<number, string>();
    for (const warning of warnings) if (!errorLines.has(warning.line) && !map.has(warning.line)) map.set(warning.line, warning.message);
    return map;
  }, [warnings, errorLines]);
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
  /** Replaces the selection through the browser, so Ctrl+Z still undoes it; falls back to a plain edit. */
  function insert(area: HTMLTextAreaElement, text: string, from = area.selectionStart, to = area.selectionEnd) {
    area.setSelectionRange(from, to);
    if (document.execCommand?.("insertText", false, text)) return;
    onChange(`${value.slice(0, from)}${text}${value.slice(to)}`);
    requestAnimationFrame(() => area.setSelectionRange(from + text.length, from + text.length));
  }
  function onKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (readOnly || event.nativeEvent.isComposing) return;
    const area = event.currentTarget;
    const { selectionStart: start, selectionEnd: end } = area;
    const lineStart = value.lastIndexOf("\n", start - 1) + 1;
    if (event.key === "Tab" && event.shiftKey) {
      // Outdent the current line by up to two spaces.
      event.preventDefault();
      const remove = /^ {1,2}/.exec(value.slice(lineStart))?.[0].length ?? 0;
      if (!remove) return;
      insert(area, "", lineStart, lineStart + remove);
      const caret = Math.max(lineStart, start - remove);
      requestAnimationFrame(() => area.setSelectionRange(caret, caret));
    } else if (event.key === "Tab") {
      event.preventDefault();
      insert(area, "  ");
    } else if (event.key === "Enter" && start === end && !event.metaKey && !event.ctrlKey) {
      // Keep the indentation; one level deeper after `key:` and inside a list item.
      event.preventDefault();
      const line = value.slice(lineStart, start);
      const indent = /^\s*/.exec(line)![0];
      const deeper = /:\s*(\||>)?[-+]?\s*$/.test(line) ? "  " : /^\s*-\s+\S/.test(line) && !line.includes(":") ? "" : /^\s*-\s+[^:]+:\s/.test(line) ? "  " : "";
      insert(area, `\n${indent}${deeper}`);
    }
  }
  return (
    <div ref={scroller} className="relative max-h-[68vh] min-h-[420px] overflow-auto rounded-xl border border-zinc-800 bg-zinc-950 font-mono text-[13px] text-zinc-100 shadow-inner">
      <div className="flex min-w-max">
        <div aria-hidden className="sticky left-0 z-20 select-none border-r border-zinc-800 bg-zinc-900 text-right text-zinc-600" style={{ paddingTop: PAD, paddingBottom: PAD }}>
          {lines.map((_, i) => (
            <div key={i} title={errorLines.get(i + 1) ?? warningLines.get(i + 1)} className={`flex items-center justify-end gap-1.5 px-3 ${errorLines.has(i + 1) ? "bg-red-500/25 font-semibold text-red-200" : warningLines.has(i + 1) ? "bg-amber-500/15 text-amber-200" : ""}`} style={{ height: LINE }}>
              {errorLines.has(i + 1) && <span className="size-1.5 rounded-full bg-red-400" />}
              {warningLines.has(i + 1) && <span className="size-1.5 rounded-full bg-amber-400" />}
              {i + 1}
            </div>
          ))}
        </div>
        <div className="relative min-w-[64ch] flex-1">
          {[...errorLines.keys()].map((line) => (
            <div key={line} aria-hidden className="absolute inset-x-0 border-y border-red-500/30 bg-red-500/15" style={{ top: PAD + (line - 1) * LINE, height: LINE }} />
          ))}
          {[...warningLines.keys()].map((line) => (
            <div key={`w${line}`} aria-hidden className="absolute inset-x-0 bg-amber-500/10" style={{ top: PAD + (line - 1) * LINE, height: LINE }} />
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
