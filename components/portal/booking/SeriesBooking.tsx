"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatAmount, formatDateRange } from "@/lib/format";
import { createReservationAction, previewSeriesAction } from "@/lib/portal/actions";
import type { Listing } from "@/lib/portal/types";
import type { SeriesPreviewRequest, SeriesPreviewResponse } from "@/src/contracts/api/facilities";
const DAYS = ["pn", "wt", "śr", "czw", "pt", "sb", "nd"];
const REASONS = { free: "Wolny", taken: "Zajęty", school: "Szkoła", maintenance: "Zamknięte", closed: "Nieczynne", too_soon: "Za późno" };
export function SeriesBooking({ listing, idempotencyKey }: { readonly listing: Listing; readonly idempotencyKey: string }) {
  const router = useRouter();
  const [request, setRequest] = useState<SeriesPreviewRequest>({ weekdays: [2, 4], timeFrom: "18:00", slots: 1, dateFrom: listing.today, dateTo: new Date(Date.parse(`${listing.today}T12:00:00Z`) + 44 * 86_400_000).toISOString().slice(0, 10) });
  const [preview, setPreview] = useState<SeriesPreviewResponse | null>(null);
  const [error, setError] = useState("");
  const [pending, transition] = useTransition();
  function update(patch: Partial<SeriesPreviewRequest>) { setRequest({ ...request, ...patch }); setPreview(null); setError(""); }
  async function loadPreview() {
    const result = await previewSeriesAction(listing.slug, request);
    if ("error" in result) { setError(result.message); setPreview(null); } else setPreview(result);
  }
  return <section aria-labelledby="series-title" className="flex flex-col gap-4">
    <h2 id="series-title" className="mk-heading text-xl">Rezerwacja co tydzień</h2>
    <form className="flex flex-col gap-4" onSubmit={event => {
      event.preventDefault(); const data = new FormData(event.currentTarget);
      transition(async () => {
        setError("");
        if (!preview) { await loadPreview(); return; }
        const result = await createReservationAction({ slug: listing.slug, start: preview.occurrences[0]?.start ?? "", slots: request.slots,
          email: String(data.get("email") ?? ""), consent: data.get("consent") === "on", idempotencyKey,
          series: { ...request, expectedStarts: preview.occurrences.filter(o => o.state === "free").map(o => o.start) } });
        if ("error" in result) { setError(result.message); if (result.error === "series_changed") await loadPreview(); }
        else router.push(result.paymentUrl);
      });
    }}>
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <fieldset disabled={pending} className="flex flex-col gap-4">
        <legend className="mb-2 text-sm font-semibold">Dni tygodnia</legend>
        <div className="flex flex-wrap gap-2">{DAYS.map((day, i) => <Button key={day} type="button" variant={request.weekdays.includes(i + 1) ? "default" : "outline"} aria-pressed={request.weekdays.includes(i + 1)} className="min-h-11 min-w-11" onClick={() => update({ weekdays: request.weekdays.includes(i + 1) ? request.weekdays.filter(d => d !== i + 1) : [...request.weekdays, i + 1].sort() })}>{day}</Button>)}</div>
        <label className="flex flex-col gap-2">Godzina<Input type="time" required value={request.timeFrom} onChange={e => update({ timeFrom: e.target.value })} className="h-12" /></label>
        <label className="flex flex-col gap-2">Czas gry<select value={request.slots} onChange={e => update({ slots: Number(e.target.value) })} className="h-12 rounded-lg border border-input px-3">{Array.from({ length: listing.facility.maxSlots }, (_, i) => <option key={i} value={i + 1}>{(i + 1) * listing.facility.slotMinutes} min</option>)}</select></label>
        <label className="flex min-w-0 flex-col gap-2">Od<Input type="date" min={listing.today} required value={request.dateFrom} onChange={e => update({ dateFrom: e.target.value })} className="h-12 min-w-0" /></label>
        <label className="flex min-w-0 flex-col gap-2">Do<Input type="date" min={request.dateFrom} required value={request.dateTo} onChange={e => update({ dateTo: e.target.value })} className="h-12 min-w-0" /></label>
        <Button type="button" variant="outline" className="min-h-12" onClick={() => transition(loadPreview)}>Sprawdź terminy</Button>
        {preview && <>
          <ul className="flex flex-col divide-y">{preview.occurrences.map(o => <li key={o.start} className="py-3 text-sm"><p className="font-semibold">{formatDateRange(o.start, o.end)}</p><p className={o.state === "free" ? "text-slot-free" : "text-muted-foreground"}>{REASONS[o.state]}{o.note ? `: ${o.note}` : ""}{o.state === "free" ? ` · ${formatAmount(o.amount ?? 0)}` : ""}</p></li>)}</ul>
          <p className="font-semibold">{preview.freeCount} wolnych terminów · razem {formatAmount(preview.totalAmount)}</p>
          <p className="text-sm text-muted-foreground">Rezerwujesz tylko wolne terminy. Pomijamy dni z podanym powodem.</p>
          <label className="flex flex-col gap-2">E-mail<Input type="email" name="email" autoComplete="email" required className="h-12" /></label>
          <label className="flex min-h-11 items-center gap-3"><input type="checkbox" name="consent" required className="size-6 shrink-0" />Akceptuję regulamin obiektu i zasady anulowania.</label>
          <Button type="submit" disabled={!preview.freeCount} className="min-h-14">Rezerwuj i zapłać · {formatAmount(preview.totalAmount)}</Button>
        </>}
      </fieldset>
      {pending && <p role="status">Sprawdzamy terminy…</p>}
      {error && <p role="alert" className="text-state-conflict">{error}</p>}
    </form>
  </section>;
}
