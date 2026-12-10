"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { IncidentManageSchema, type IncidentManage } from "@/src/contracts/api/incidents";
import { formatDateRange } from "@/lib/format";
import { useResource } from "@/components/panel/use-resource";
import { ErrorState, LoadingState } from "@/components/panel/shared";
import { PanelApiError } from "@/components/panel/api";

function ConditionForm({ token, occurrence, refresh }: {
  token: string; occurrence: IncidentManage["occurrences"][number]; refresh: () => void;
}) {
  const [damage, setDamage] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [message, setMessage] = useState("");
  const base = `/api/v1/manage/${encodeURIComponent(token)}`;
  async function submit(operation: "check-in" | "damage", form?: HTMLFormElement) {
    setBusy(true); setError(undefined); setMessage("");
    try {
      const response = await fetch(`${base}/occurrences/${occurrence.id}/${operation}`, {
        method: "POST", credentials: "same-origin", ...(form ? { body: new FormData(form) } : {}),
      });
      if (!response.ok) {
        const body = await response.json();
        throw new PanelApiError(body.error, body.message, response.status, body.details);
      }
      setMessage(operation === "damage" ? "Szkoda została zgłoszona dyspozytorowi." : "Dziękujemy za potwierdzenie stanu obiektu.");
      if (form) { form.reset(); setDamage(false); }
      refresh();
    } catch (error) { setError(error); }
    finally { setBusy(false); }
  }
  return <article className="min-w-0 space-y-3 rounded-xl border p-4">
    <h3 className="font-semibold">{formatDateRange(occurrence.start, occurrence.end)}</h3>
    {occurrence.checkedInAt && <p className="text-sm text-state-ok">Stan obiektu potwierdzony.</p>}
    {occurrence.inWindow && <>
      <div className="flex flex-col gap-2">
        {!occurrence.checkedInAt && <Button className="min-h-12 whitespace-normal" disabled={busy} onClick={() => submit("check-in")}>Potwierdzam stan obiektu</Button>}
        <Button className="min-h-12" variant="outline" disabled={busy} aria-expanded={damage} onClick={() => setDamage(!damage)}>Zgłaszam szkodę</Button>
      </div>
      {damage && <form className="space-y-3" onSubmit={event => { event.preventDefault(); void submit("damage", event.currentTarget); }}>
        <div className="space-y-2">
          <Label htmlFor={`description-${occurrence.id}`}>Co jest uszkodzone?</Label>
          <Textarea id={`description-${occurrence.id}`} name="description" placeholder="Np. rozdarta siatka w bramce" required maxLength={1000} disabled={busy} />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`photo-${occurrence.id}`}>Zdjęcie szkody</Label>
          <Input className="min-h-12 max-w-full" id={`photo-${occurrence.id}`} name="photo" type="file" accept="image/*" capture="environment" required disabled={busy} />
          <p className="text-xs text-muted-foreground">JPEG, PNG lub WebP, do 3 MB. Zrób zdjęcie lub wybierz plik.</p>
        </div>
        <Button className="min-h-12 w-full" type="submit" disabled={busy}>{busy ? "Wysyłanie…" : "Wyślij zgłoszenie ze zdjęciem"}</Button>
      </form>}
    </>}
    {error !== undefined && <ErrorState error={error} />}
    {message && <p role="status" className="text-sm text-state-ok">{message}</p>}
    {occurrence.reports.map(report => <div key={report.id} className="space-y-2 border-t pt-3">
      <p className="text-sm font-semibold">Twoje zgłoszenie</p>
      <p className="whitespace-pre-wrap break-words text-sm">{report.description}</p>
      <a href={`${base}/incidents/${report.id}/photo`} target="_blank" rel="noreferrer" className="inline-block rounded border p-1" aria-label="Powiększ zdjęcie zgłoszonej szkody">
        {/* The protected route must receive the capability directly, without the image optimizer. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${base}/incidents/${report.id}/photo`} width={112} height={84} className="h-21 w-28 rounded object-cover" alt="Zdjęcie zgłoszonej szkody" />
      </a>
    </div>)}
  </article>;
}
export function ConditionCheckIn({ token }: { token: string }) {
  const resource = useResource(`/manage/${encodeURIComponent(token)}/incidents`, IncidentManageSchema, 15_000);
  const occurrences = resource.data?.occurrences.filter(item => item.inWindow || item.checkedInAt || item.reports.length);
  return <section aria-label="Stan obiektu" className="min-w-0 space-y-3">
    <h2 className="mk-heading text-2xl">Stan obiektu</h2>
    {resource.loading && <LoadingState />}
    {resource.error !== undefined && <ErrorState error={resource.error} retry={resource.refresh} />}
    {occurrences?.length === 0 && <p className="text-sm text-muted-foreground">Potwierdzenie stanu i zgłoszenie szkody będą dostępne od 10 minut przed początkiem do 5 minut po końcu Twojego terminu.</p>}
    {occurrences?.map(item => <ConditionForm key={item.id} token={token} occurrence={item} refresh={resource.refresh} />)}
  </section>;
}
