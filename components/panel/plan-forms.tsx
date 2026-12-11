"use client";

import { useMemo, useState } from "react";
import { isMap, isScalar, parseDocument, Scalar, type Document } from "yaml";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SECTION_LABELS } from "./plan-summary";

/** Sections edited as their own small text; rules and actions have blocks, messages have a form. */
const DATA_SECTIONS: { key: string; hint: string }[] = [
  { key: "spaces", hint: "boisko: { slot: 60m, devices: [brama] }" },
  { key: "devices", hint: "brama: { type: lock, driver: ttlock, accepts: pin }" },
  { key: "payment", hint: "przelewy24" },
  { key: "extra_schedules", hint: "liga: { label: Mecze ligi szkolnej }" },
  { key: "extra_fields", hint: "limit: { type: number, default: 2, label: Darmowe rezerwacje na tydzień }" },
  { key: "webhooks", hint: "pogoda:\n  receive: { level: number, from: datetime, to: datetime }\nsprzatanie:\n  request: POST https://api.example.pl/zlecenia\n  headers: { Authorization: \"Bearer {{ secrets.token }}\" }" },
];
const MESSAGE_NAME = /^[a-z][a-z0-9_]*$/;

const write = (doc: Document) => doc.toString({ lineWidth: 0 });
function block(doc: Document, text: string) {
  const node = doc.createNode(text) as Scalar;
  if (text.includes("\n")) node.type = Scalar.BLOCK_LITERAL;
  return node;
}

/** Messages as a form, the other data sections as short pieces of YAML. Every change rewrites the plan text. */
export function PlanForms({ yaml, onChange, readOnly = false }: { yaml: string; onChange: (yaml: string) => void; readOnly?: boolean }) {
  const doc = useMemo(() => parseDocument(yaml), [yaml]);
  if (doc.errors.length) {
    return <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">Plan ma błąd składni YAML. Popraw go w zakładce YAML, a formularze wrócą.</p>;
  }
  // A fresh copy for every edit: the memoized document stays the one that matches `yaml`.
  const edit = (change: (d: Document) => void) => { const d = parseDocument(yaml); change(d); onChange(write(d)); };
  return (
    <div className="space-y-6">
      <Messages doc={doc} edit={edit} readOnly={readOnly} />
      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Dane obiektu</h3>
        <p className="text-xs text-muted-foreground">Każda sekcja to krótki fragment planu. Zmiana trafia do planu, gdy tekst jest poprawnym YAML-em.</p>
        {DATA_SECTIONS.map(({ key, hint }) => (
          <SectionText key={key} name={key} hint={hint} doc={doc} readOnly={readOnly}
            onCommit={(value) => edit((d) => {
              const parsed = parseDocument(value);
              if (parsed.contents === null || (isScalar(parsed.contents) && parsed.contents.value === null)) d.delete(key);
              else d.set(key, parsed.contents);
            })} />
        ))}
      </section>
    </div>
  );
}

function Messages({ doc, edit, readOnly }: { doc: Document; edit: (change: (d: Document) => void) => void; readOnly: boolean }) {
  const [name, setName] = useState("");
  const section = doc.get("messages", true);
  const entries = isMap(section) ? section.items.map((pair) => {
    const key = String(isScalar(pair.key) ? pair.key.value : pair.key);
    const value = pair.value;
    if (isMap(value)) return { key, subject: String(value.get("subject") ?? ""), body: String(value.get("body") ?? "") };
    return { key, subject: "", body: String(isScalar(value) ? value.value ?? "" : "") };
  }) : [];
  const setPart = (key: string, part: "subject" | "body", text: string) => edit((d) => {
    const current = d.getIn(["messages", key], true);
    if (!isMap(current)) d.setIn(["messages", key], d.createNode({ body: block(d, isScalar(current) ? String(current.value ?? "") : "") }));
    if (part === "subject" && !text) d.deleteIn(["messages", key, "subject"]);
    else d.setIn(["messages", key, part], part === "body" ? block(d, text) : text);
  });
  const valid = MESSAGE_NAME.test(name) && !entries.some((e) => e.key === name);
  return (
    <section className="space-y-3">
      <h3 className="text-sm font-semibold">{SECTION_LABELS.messages}</h3>
      <p className="text-xs text-muted-foreground">
        W treści możesz wstawiać wartości: {"{{ booking.start | date }}"}, kod: {"{{ @code(ticket.code) }}"}, przycisk: {"{{ @button(\"Odwołaj\", booking.cancel) }}"}.
      </p>
      {entries.map((m) => (
        <div key={m.key} className="space-y-2 rounded-xl border p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-sm font-semibold">{m.key}</span>
            {!readOnly && (
              <Button variant="ghost" size="sm" onClick={() => edit((d) => { d.deleteIn(["messages", m.key]); if (isMap(d.get("messages", true)) && !(d.get("messages", true) as { items: unknown[] }).items.length) d.delete("messages"); })}>
                <Trash2 className="size-4" aria-hidden /> Usuń
              </Button>
            )}
          </div>
          <Field label="Temat" value={m.subject} readOnly={readOnly} onCommit={(v) => setPart(m.key, "subject", v)} />
          <Field label="Treść" value={m.body} readOnly={readOnly} multiline onCommit={(v) => setPart(m.key, "body", v)} />
        </div>
      ))}
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="nazwa, np. reminder" aria-label="Nazwa nowej wiadomości"
            className="h-10 rounded-lg border bg-background px-3 font-mono text-sm" />
          <Button variant="outline" className="h-10" disabled={!valid} onClick={() => { edit((d) => d.setIn(["messages", name], d.createNode({ subject: "", body: "" }))); setName(""); }}>
            <Plus className="size-4" aria-hidden /> Dodaj wiadomość
          </Button>
          {name && !valid && <span className="text-xs text-red-700">Nazwa: małe litery, cyfry i _, inna niż istniejące.</span>}
        </div>
      )}
    </section>
  );
}

/** Edits locally and hands the text over on blur, so typing is never interrupted by a rewrite. */
function Field({ label, value, onCommit, multiline = false, readOnly }: { label: string; value: string; onCommit: (v: string) => void; multiline?: boolean; readOnly: boolean }) {
  // Local text until blur; a new value from the plan replaces it.
  const [draft, setDraft] = useState({ source: value, text: value });
  const text = draft.source === value ? draft.text : value;
  const props = {
    value: text, readOnly, "aria-label": label,
    onChange: (e: { target: { value: string } }) => setDraft({ source: value, text: e.target.value }),
    onBlur: () => { if (text !== value) onCommit(text); },
    className: "w-full rounded-lg border bg-background px-3 py-2 text-sm",
  };
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {multiline ? <textarea rows={Math.min(12, Math.max(3, text.split("\n").length + 1))} {...props} className={`${props.className} font-mono`} /> : <input {...props} />}
    </label>
  );
}

function SectionText({ name, hint, doc, onCommit, readOnly }: { name: string; hint: string; doc: Document; onCommit: (text: string) => void; readOnly: boolean }) {
  const node = doc.get(name, true);
  const current = useMemo(() => {
    if (node === undefined) return "";
    const piece = parseDocument("");
    piece.contents = node as never;
    return piece.toString({ lineWidth: 0 }).trimEnd();
  }, [node]);
  const [draft, setDraft] = useState({ source: current, text: current });
  const text = draft.source === current ? draft.text : current;
  const error = useMemo(() => parseDocument(text).errors[0]?.message.split("\n")[0], [text]);
  return (
    <label className="block space-y-1 rounded-xl border p-3">
      <span className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium">{SECTION_LABELS[name] ?? name} <span className="font-mono text-xs text-muted-foreground">{name}</span></span>
        {error && <span className="text-xs text-red-700">{error}</span>}
      </span>
      <textarea value={text} readOnly={readOnly} placeholder={hint} aria-label={SECTION_LABELS[name] ?? name} spellCheck={false}
        rows={Math.min(14, Math.max(2, text.split("\n").length + 1))}
        onChange={(e) => setDraft({ source: current, text: e.target.value })}
        onBlur={() => { if (text !== current && !error) onCommit(text); }}
        className="w-full rounded-lg border bg-zinc-950 px-3 py-2 font-mono text-[13px] text-zinc-100" />
    </label>
  );
}
