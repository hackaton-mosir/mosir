"use client";

import { useId, useState } from "react";
import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  ServiceCodeRequestSchema, ServiceCodeResponseSchema,
  type DispatchOverview, type ServiceCodeResponse,
} from "@/src/contracts/api";
import { api } from "@/components/panel/api";
import { ErrorState } from "@/components/panel/shared";
import { deviceLabel } from "@/lib/device-label";
import { formatDay, formatTime } from "@/lib/format";

type Facility = DispatchOverview["facilities"][number];

export function ServiceCodeForm({ facility, refresh, serverNow }: {
  facility: Facility; refresh: () => void; serverNow: string;
}) {
  const prefix = useId();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState("");
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [validation, setValidation] = useState("");
  const [issued, setIssued] = useState<ServiceCodeResponse>();
  const selected = facility.accessPoints.find(point => point.id === (target || facility.accessPoints[0]?.id));

  function changeOpen(value: boolean) {
    if (busy) return;
    setOpen(value);
    setIssued(undefined);
    setConfirming(false);
    setError(undefined);
    setValidation("");
    setReason("");
  }
  function confirm(event: React.FormEvent) {
    event.preventDefault();
    if (!ServiceCodeRequestSchema.safeParse({ accessPointId: selected?.id, reason }).success) {
      setValidation("Wybierz punkt dostępu i podaj powód (do 1000 znaków).");
      return;
    }
    setValidation("");
    setConfirming(true);
  }
  async function issue() {
    const parsed = ServiceCodeRequestSchema.safeParse({ accessPointId: selected?.id, reason });
    if (!parsed.success || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const result = await api(`/dispatch/facilities/${encodeURIComponent(facility.slug)}/service-codes`, ServiceCodeResponseSchema, {
        method: "POST", body: JSON.stringify(parsed.data),
      });
      setIssued(result);
      refresh();
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button type="button" variant="outline" className="h-11 w-full" disabled={!facility.accessPoints.length} onClick={() => changeOpen(true)}>
        <KeyRound className="size-4" aria-hidden />Kod serwisowy
      </Button>
      <Dialog open={open} onOpenChange={changeOpen}>
        <DialogContent showCloseButton={!busy}>
          <DialogHeader>
            <DialogTitle>{issued ? "Kod serwisowy wydany" : confirming ? "Potwierdź wydanie kodu" : "Kod serwisowy"}</DialogTitle>
            <DialogDescription>
              {issued ? "Zapisz PIN teraz. Po zamknięciu tego okna nie będzie ponownie dostępny." : "Dostęp do jednego punktu na 30 minut od wydania. Powód i operator zostaną zapisani w dzienniku."}
            </DialogDescription>
          </DialogHeader>
          {issued ? (
            <div className="space-y-3" role="status">
              <p className="text-sm">{deviceLabel(selected?.deviceName ?? "")} · {facility.name}</p>
              <p className="rounded-lg bg-muted p-4 text-center font-mono text-4xl tracking-widest" aria-label={`PIN: ${issued.pin}`}>{issued.pin}</p>
              <p className="text-sm">
                {serverNow >= issued.expiresAt ? "Kod wygasł" : "Ważny do"} <time dateTime={issued.expiresAt}>{formatDay(issued.expiresAt)}, {formatTime(issued.expiresAt)}</time>
              </p>
              <Button className="h-11 w-full" onClick={() => changeOpen(false)}>Zamknij i ukryj PIN</Button>
            </div>
          ) : confirming ? (
            <>
              <div className="space-y-2 rounded-lg bg-muted p-3 text-sm">
                <p>{facility.name} · {deviceLabel(selected?.deviceName ?? "")}</p>
                <p className="wrap-break-word">Powód: {reason.trim()}</p>
              </div>
              {!selected?.online && <p className="text-sm text-state-hold">Zamek jest offline. Kod zostanie wgrany po odzyskaniu połączenia, jeśli nadal będzie ważny. Ważność biegnie od chwili wydania.</p>}
              {error !== undefined && <ErrorState error={error} />}
              <DialogFooter>
                <Button variant="outline" disabled={busy} onClick={() => setConfirming(false)}>Wróć</Button>
                <Button className="h-11" disabled={busy} onClick={issue}>{busy ? "Wydawanie…" : "Potwierdzam, wydaj kod"}</Button>
              </DialogFooter>
            </>
          ) : (
            <form onSubmit={confirm} className="space-y-4">
              <div>
                <label htmlFor={`${prefix}-point`} className="text-sm font-medium">Punkt dostępu</label>
                <select id={`${prefix}-point`} value={selected?.id ?? ""} onChange={event => setTarget(event.target.value)} className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-3 text-sm" required>
                  {facility.accessPoints.map(point => <option key={point.id} value={point.id}>{deviceLabel(point.deviceName)}{point.online ? "" : " · offline"}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor={`${prefix}-reason`} className="text-sm font-medium">Powód wydania kodu</label>
                <Input id={`${prefix}-reason`} className="mt-1 h-11" value={reason} onChange={event => setReason(event.target.value)} placeholder="Np. wymiana baterii przez serwis" required maxLength={1000} aria-invalid={!!validation} aria-describedby={validation ? `${prefix}-error` : undefined} />
              </div>
              {validation && <p id={`${prefix}-error`} className="text-sm text-destructive">{validation}</p>}
              <Button type="submit" className="h-11 w-full">Dalej</Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
