"use client";

import type { ReactNode } from "react";
import type { PlanDictionary, PlanSummary } from "@/src/contracts/api";

export const SECTION_LABELS: Record<string, string> = {
  spaces: "Przestrzeń i rezerwacje", devices: "Urządzenia i wejście", payment: "Płatność", extra_schedules: "Dodatkowe grafiki",
  extra_fields: "Dodatkowe pola", webhooks: "Webhooki", actions: "Akcje", rules: "Reguły", messages: "Wiadomości",
};
const WHO = { customer: "klient (link)", admin: "administrator (przycisk)", staff: "obsługa (przycisk)" } as const;
const DAY_NAMES = ["pon.", "wt.", "śr.", "czw.", "pt.", "sob.", "niedz."];
function days(list: number[]): string {
  const sorted = [...list].sort((a, b) => a - b);
  const contiguous = sorted.every((day, i) => i === 0 || day === sorted[i - 1] + 1);
  if (sorted.length > 2 && contiguous) return `${DAY_NAMES[sorted[0] - 1]}–${DAY_NAMES[sorted.at(-1)! - 1]}`;
  return sorted.map((day) => DAY_NAMES[day - 1]).join(", ");
}
const minutes = (value: number) => value % 1440 === 0 && value ? `${value / 1440} d` : value % 60 === 0 && value ? `${value / 60} h` : `${value} min`;
const settingRef = (key?: string) => key ? <code className="rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-900">settings.{key}</code> : null;
const OWNER = { school: "Szkoła", operator: "Szkoła (dane MOSiR)" } as const;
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

export function Summary({ summary, changed }: { summary: PlanSummary; changed: string[] }) {
  const b = summary.booking;
  return (
    <div className="space-y-3">
      <Section title="Rezerwacje" changed={changed.includes("spaces")}>
        <Row label="Rodzaje">{b.types.map((type) => type === "single" ? "jednorazowa" : "cykliczna").join(" + ")}</Row>
        <Row label="Slot">{minutes(b.slotMinutes)}, maks. {b.maxSlots} pod rząd (siatka {b.granularityMinutes} min)</Row>
        <Row label="Wyprzedzenie">co najmniej {minutes(b.leadMinutes)} przed startem</Row>
        <Row label="Horyzont">{b.horizonDays} dni{b.types.includes("recurring") && `, serie do ${b.recurring.horizonDays} dni (min. ${b.recurring.minOccurrences} terminy)`}</Row>
        <Row label="Czas na płatność">{b.holdSettingKey ? <>{settingRef(b.holdSettingKey)} (teraz {b.holdMinutes} min)</> : `${b.holdMinutes} min`}</Row>
        <Row label="Odwołanie">do {b.cancelUntilHours} h przed terminem</Row>
        <Row label="Limit">{b.maxActiveHoldsPerEmail} nieopłacone rezerwacje na e-mail</Row>
      </Section>
      <Section title="Kalendarz (dane z CMS-u)" changed={changed.includes("extra_schedules")}>
        <Row label="Stały grafik szkoły">
          {summary.schoolWeekly.length ? summary.schoolWeekly.map((rule, i) => <div key={i}>{days(rule.days)} {rule.from}–{rule.to}</div>) : "brak"}
        </Row>
        <Row label="Blokady szkoły">{summary.schoolSettingKeys.length ? <span className="flex flex-wrap gap-1">{summary.schoolSettingKeys.map((key) => <span key={key}>{settingRef(key)}</span>)}</span> : "brak"}</Row>
        <Row label="Godziny dla mieszkańców">{settingRef(summary.operatorHoursSettingKey)}</Row>
        <Row label="Cennik">{settingRef(summary.pricingSettingKey)}</Row>
      </Section>
      <Section title="Wejście" changed={changed.includes("devices")}>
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
      <Section title="Automatyzacje" changed={["rules", "actions", "webhooks", "messages"].some((key) => changed.includes(key))}>
        <Row label="Reguły">
          {summary.rules.length ? <ul className="space-y-0.5">{summary.rules.map((rule, i) => <li key={i}>{rule.name} <code className="text-xs text-muted-foreground">{rule.when}</code></li>)}</ul> : "brak"}
        </Row>
        <Row label="Akcje">
          {summary.actions.length ? <ul className="space-y-0.5">{summary.actions.map((action) => <li key={action.name}>{action.label} <span className="text-xs text-muted-foreground">· {WHO[action.who]}</span></li>)}</ul> : "brak"}
        </Row>
        <Row label="Webhooki">
          {summary.webhooks.length ? summary.webhooks.map((hook) => `${hook.name} (${hook.dir === "in" ? "przychodzący" : "wychodzący"})`).join(", ") : "brak"}
        </Row>
        <Row label="Własne wiadomości">{summary.messages.length ? summary.messages.join(", ") : "domyślne"}</Row>
      </Section>
      <Section title="Dane w CMS-ie" changed={changed.includes("extra_fields") || changed.includes("extra_schedules")}>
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

export function Dictionary({ dictionary }: { dictionary: PlanDictionary }) {
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">
        Słownik jest generowany z katalogu walidatora (rodzaje urządzeń, sterowniki, metody, zdarzenia), więc zawsze zgadza się z tym, co sprawdza edytor.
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
