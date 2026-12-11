"use client";
import { useState, type FormEvent } from "react";
import { z } from "zod";
import { StaffListResponse, StaffSessionResponse } from "@/src/contracts/staff";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, PanelApiError } from "./api";
import { useResource } from "./use-resource";
import { ErrorState, LoadingState, PageHeading } from "./shared";

type Assignment = { role: "operator" | "school_admin"; schoolId: string | null };
type School = { id: string; name: string };
const ok = z.object({});
export function AssignmentFields({ value, onChange, schools, disabled, prefix }: { value: Assignment; onChange: (value: Assignment) => void; schools: School[]; disabled: boolean; prefix: string }) {
  return <div className="grid gap-4 sm:grid-cols-2">
    <div className="grid gap-2"><Label htmlFor={`${prefix}-role`}>Rola</Label><Select value={value.role} disabled={disabled} onValueChange={role => onChange(role === "operator" ? { role, schoolId: null } : { role: "school_admin", schoolId: schools[0]?.id ?? null })}>
      <SelectTrigger id={`${prefix}-role`} className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="school_admin">Administrator szkoły</SelectItem><SelectItem value="operator">Operator MOSiR</SelectItem></SelectContent>
    </Select></div>
    {value.role === "school_admin" && <div className="grid gap-2"><Label htmlFor={`${prefix}-school`}>Szkoła</Label><Select value={value.schoolId ?? ""} disabled={disabled} onValueChange={schoolId => onChange({ ...value, schoolId })}>
      <SelectTrigger id={`${prefix}-school`} className="w-full"><SelectValue placeholder="Wybierz szkołę" /></SelectTrigger><SelectContent>{schools.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
    </Select></div>}
  </div>;
}
function StaffRow({ item, schools, self, onChange }: { item: z.infer<typeof StaffListResponse>["items"][number]; schools: School[]; self: boolean; onChange: () => void }) {
  const [assignment, setAssignment] = useState<Assignment>({ role: item.role, schoolId: item.schoolId });
  const [busy, setBusy] = useState(false), [error, setError] = useState<unknown>(), [message, setMessage] = useState("");
  const changed = assignment.role !== item.role || assignment.schoolId !== item.schoolId;
  async function act(path: string, method: "POST" | "PATCH", body?: unknown) {
    setBusy(true); setError(undefined); setMessage("");
    try {
      await api(path, ok, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
      if (self && changed) { window.location.replace("/panel/logowanie"); return; }
      setMessage(method === "POST" ? "Zaproszenie wysłane ponownie." : "Zapisano zmianę konta."); onChange();
    } catch (e) { setError(e); } finally { setBusy(false); }
  }
  return <Card><CardHeader><CardTitle>{item.name}</CardTitle><p className="break-all text-sm text-muted-foreground">{item.email}</p><p className="text-sm">{item.disabledAt ? "Konto wyłączone" : item.hasPassword ? "Konto aktywne" : "Oczekuje na ustawienie hasła"}{self && " · Twoje konto"}</p></CardHeader>
    <CardContent className="grid gap-4">
      <AssignmentFields value={assignment} onChange={setAssignment} schools={schools} disabled={busy} prefix={item.id} />
      <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy || !changed || (assignment.role === "school_admin" && !assignment.schoolId)} onClick={() => act(`/panel/staff/${item.id}`, "PATCH", assignment)}>Zapisz rolę i szkołę</Button>
        <Button variant="outline" disabled={busy || self} onClick={() => act(`/panel/staff/${item.id}`, "PATCH", { disabled: !item.disabledAt })}>{item.disabledAt ? "Włącz konto" : "Wyłącz konto"}</Button>
        {!item.hasPassword && !item.disabledAt && <Button variant="ghost" disabled={busy} onClick={() => act(`/panel/staff/${item.id}/resend-invite`, "POST")}>Wyślij zaproszenie ponownie</Button>}
      </div>
      {message && <p role="status" className="text-sm">{message}</p>}{error !== undefined && <StaffError error={error} />}
    </CardContent>
  </Card>;
}
export function StaffError({ error }: { error: unknown }) {
  const fields = error instanceof PanelApiError ? Object.values(error.fieldErrors).flat() : [];
  return fields.length ? <p role="alert" className="text-sm text-destructive">{fields.join(" ")}</p> : <ErrorState error={error} />;
}
export function StaffScreen() {
  const { data, error, refresh } = useResource("/panel/staff", StaffListResponse);
  const session = useResource("/panel/session", StaffSessionResponse);
  const [assignment, setAssignment] = useState<Assignment>({ role: "school_admin", schoolId: null });
  const [busy, setBusy] = useState(false), [failure, setFailure] = useState<unknown>(), [message, setMessage] = useState("");
  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget, values = new FormData(form);
    setBusy(true); setFailure(undefined); setMessage("");
    try {
      await api("/panel/staff", ok, { method: "POST", body: JSON.stringify({ email: values.get("email"), name: values.get("name"), ...assignment }) });
      form.reset(); setMessage("Zaproszenie wysłane. Link do ustawienia hasła jest ważny 72 godziny."); refresh();
    } catch (e) { setFailure(e); } finally { setBusy(false); }
  }
  return <><PageHeading eyebrow="Administracja MOSiR" title="Konta personelu"><p className="text-muted-foreground">Zapraszaj pracowników i przydzielaj dostęp do szkół. Zmiana roli, szkoły lub wyłączenie konta odwołuje jego sesje.</p></PageHeading>
    {error ? <ErrorState error={error} retry={refresh} /> : !data ? <LoadingState /> : <>
      <Card><CardHeader><CardTitle>Zaproś pracownika</CardTitle></CardHeader><CardContent><form onSubmit={invite} className="grid gap-4" aria-busy={busy}>
        <div className="grid gap-4 sm:grid-cols-2"><div className="grid gap-2"><Label htmlFor="invite-email">E-mail</Label><Input id="invite-email" name="email" type="email" maxLength={254} required disabled={busy} /></div>
          <div className="grid gap-2"><Label htmlFor="invite-name">Imię i nazwisko / nazwa</Label><Input id="invite-name" name="name" maxLength={120} required disabled={busy} /></div></div>
        <AssignmentFields value={assignment} onChange={setAssignment} schools={data.schools} disabled={busy} prefix="invite" />
        <Button className="justify-self-start" disabled={busy || (assignment.role === "school_admin" && !assignment.schoolId)}>{busy ? "Wysyłanie…" : "Wyślij zaproszenie"}</Button>
        {message && <p role="status">{message}</p>}{failure !== undefined && <StaffError error={failure} />}
      </form></CardContent></Card>
      <div className="grid gap-4 lg:grid-cols-2">{data.items.map(item => <StaffRow key={`${item.id}:${item.role}:${item.schoolId}:${item.disabledAt}`} item={item} schools={data.schools} self={session.data?.user.userId === item.id} onChange={refresh} />)}</div>
    </>}
  </>;
}
