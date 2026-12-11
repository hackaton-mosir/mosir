"use client";
import { useState, type FormEvent } from "react";
import { z } from "zod";
import { OnboardingResponse } from "@/src/contracts/staff";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api } from "./api";
import { useResource } from "./use-resource";
import { ErrorState, LoadingState, PageHeading } from "./shared";
import { StaffError } from "./staff";
const ok = z.object({});
export function OnboardingScreen() {
  const { data, error, refresh } = useResource("/panel/onboarding", OnboardingResponse);
  const [busy, setBusy] = useState(false), [failure, setFailure] = useState<unknown>(), [message, setMessage] = useState("");
  const [schoolId, setSchoolId] = useState(""), [templateId, setTemplateId] = useState("");
  async function mutate(path: string, method: "POST" | "PATCH", body: unknown, success: string) {
    setBusy(true); setFailure(undefined); setMessage("");
    try { await api(path, ok, { method, body: JSON.stringify(body) }); setMessage(success); refresh(); return true; }
    catch (e) { setFailure(e); return false; } finally { setBusy(false); }
  }
  async function submit(event: FormEvent<HTMLFormElement>, kind: "school" | "facility") {
    event.preventDefault(); const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    const saved = await mutate(`/panel/onboarding/${kind === "school" ? "schools" : "facilities"}`, "POST", kind === "school" ? values : { ...values, schoolId, templateId },
      kind === "school" ? "Szkoła dodana. Możesz teraz zaprosić jej administratora." : "Obiekt dodany jako nieaktywny. Administrator szkoły powinien sprawdzić plan i ustawienia przed aktywacją.");
    if (saved) form.reset();
  }
  return <><PageHeading eyebrow="Administracja MOSiR" title="Szkoły i obiekty"><p className="text-muted-foreground">Dopuść szkołę do platformy, przygotuj obiekt i zdecyduj, kiedy pojawi się w portalu.</p></PageHeading>
    {error ? <ErrorState error={error} retry={refresh} /> : !data ? <LoadingState /> : <>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Dodaj szkołę</CardTitle></CardHeader><CardContent><form className="grid gap-4" onSubmit={e => submit(e, "school")}>
          <Details prefix="school" nameLabel="Nazwa szkoły" disabled={busy} />
          <Button disabled={busy}>Dodaj szkołę</Button>
        </form></CardContent></Card>
        <Card><CardHeader><CardTitle>Dodaj obiekt z wzorca</CardTitle><p className="text-sm text-muted-foreground">Skopiujemy plan i domyślne ustawienia wybranego obiektu. Nowy obiekt pozostanie nieaktywny do czasu przeglądu przez szkołę.</p></CardHeader><CardContent><form className="grid gap-4" onSubmit={e => submit(e, "facility")}>
          <div className="grid gap-2"><Label htmlFor="new-school">Szkoła obiektu</Label><Select value={schoolId} onValueChange={setSchoolId} disabled={busy}><SelectTrigger id="new-school" className="w-full"><SelectValue placeholder="Wybierz szkołę" /></SelectTrigger><SelectContent>{data.schools.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent></Select></div>
          <div className="grid gap-2"><Label htmlFor="new-template">Wzorzec planu</Label><Select value={templateId} onValueChange={setTemplateId} disabled={busy}><SelectTrigger id="new-template" className="w-full"><SelectValue placeholder="Wybierz istniejący obiekt" /></SelectTrigger><SelectContent>{data.facilities.map(f => <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>)}</SelectContent></Select></div>
          <Details prefix="facility" nameLabel="Nazwa obiektu" disabled={busy} />
          <Button disabled={busy || !schoolId || !templateId}>Dodaj nieaktywny obiekt</Button>
        </form></CardContent></Card>
      </div>
      {message && <p role="status" className="rounded-lg border p-4">{message}</p>}{failure !== undefined && <StaffError error={failure} />}
      <Card><CardHeader><CardTitle>Szkoły na platformie</CardTitle></CardHeader><CardContent className="grid gap-6">{data.schools.map(s => <section key={s.id} className="grid gap-3"><h2 className="font-semibold">{s.name}</h2><p className="text-sm text-muted-foreground">{s.address}</p>
        {data.facilities.filter(f => f.schoolId === s.id).map(f => <div key={f.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4"><div><p className="font-medium">{f.name}</p><p className="text-sm text-muted-foreground">{f.disabledAt ? "Nieaktywny · niewidoczny w portalu" : "Aktywny · dostępny w portalu"}</p></div><Button variant="outline" disabled={busy} onClick={() => mutate(`/panel/onboarding/facilities/${f.id}`, "PATCH", { disabled: !f.disabledAt }, f.disabledAt ? "Obiekt aktywowany." : "Obiekt wyłączony. Nowe rezerwacje są zablokowane.")}>{f.disabledAt ? "Aktywuj obiekt" : "Dezaktywuj obiekt"}</Button></div>)}
        {!data.facilities.some(f => f.schoolId === s.id) && <p className="text-sm text-muted-foreground">Brak obiektów. Dodaj pierwszy obiekt z wzorca.</p>}
      </section>)}</CardContent></Card>
    </>}
  </>;
}
function Details({ prefix, nameLabel, disabled }: { prefix: string; nameLabel: string; disabled: boolean }) {
  return <><div className="grid gap-2"><Label htmlFor={`${prefix}-name`}>{nameLabel}</Label><Input id={`${prefix}-name`} name="name" maxLength={160} required disabled={disabled} /></div>
    <div className="grid gap-2"><Label htmlFor={`${prefix}-slug`}>Identyfikator (np. sp-42)</Label><Input id={`${prefix}-slug`} name="slug" pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={100} required disabled={disabled} /></div>
    <div className="grid gap-2"><Label htmlFor={`${prefix}-address`}>Adres</Label><Input id={`${prefix}-address`} name="address" maxLength={240} required disabled={disabled} /></div></>;
}
