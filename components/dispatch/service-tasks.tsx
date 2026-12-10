"use client";

import { useId, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { command } from "@/components/panel/api";
import { EmptyState, ErrorState } from "@/components/panel/shared";
import { deviceLabel } from "@/lib/device-label";
import { formatDay, formatTime } from "@/lib/format";
import type { ServiceTask, ServiceTaskStatus, ServiceTasksResponse } from "@/src/contracts/api";

const STATUS_LABELS: Record<ServiceTaskStatus, string> = {
  open: "Otwarte", in_progress: "W realizacji", done: "Zakończone", cancelled: "Anulowane",
};

function TaskCard({ task, serverNow, refresh }: { task: ServiceTask; serverNow: string; refresh: () => void }) {
  const [dialog, setDialog] = useState<"complete" | "cancel" | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const fieldId = useId();
  const minutes = Math.max(0, Math.floor((+new Date(serverNow) - +new Date(task.createdAt)) / 60000));
  const age = minutes < 60 ? `${minutes} min` : minutes < 1440 ? `${Math.floor(minutes / 60)} godz.` : `${Math.floor(minutes / 1440)} dni`;
  async function act(action: "take" | "complete" | "cancel") {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await command(`/dispatch/service-tasks/${encodeURIComponent(task.id)}/${action}`, "POST",
        action === "take" ? {} : action === "complete" ? { note: text } : { reason: text });
      setDialog(null);
      setText("");
      toast.success(action === "take" ? "Przyjęto zadanie" : action === "complete" ? "Zakończono serwis" : "Anulowano zadanie");
      refresh();
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }
  function openDialog(action: "complete" | "cancel") {
    setError(undefined);
    setText("");
    setDialog(action);
  }
  return (
    <Card className="min-w-0 gap-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Badge variant={task.status === "open" ? "default" : task.status === "cancelled" ? "outline" : "secondary"}>
          {STATUS_LABELS[task.status]}
        </Badge>
        <time dateTime={task.createdAt} title={`${formatDay(task.createdAt)}, ${formatTime(task.createdAt)}`} className="text-xs text-muted-foreground">
          Utworzono {age} temu
        </time>
      </div>
      <div className="min-w-0 space-y-1">
        <h3 className="font-semibold">{task.facilityName}</h3>
        {task.deviceName && <p className="text-sm">{deviceLabel(task.deviceName)}</p>}
        <p className="wrap-break-word text-sm text-muted-foreground">{task.description}</p>
      </div>
      {task.bring.length > 0 && <p className="wrap-break-word text-sm"><span className="font-medium">Zabierz: </span>{task.bring.join(", ")}</p>}
      {task.assignedTo && <p className="text-xs text-muted-foreground">Realizuje: {task.assigneeName ?? "Operator MOSiR"}</p>}
      {task.completionNote && <p className="wrap-break-word whitespace-pre-wrap text-sm"><span className="font-medium">Wykonano: </span>{task.completionNote}</p>}
      {task.cancellationReason && <p className="wrap-break-word whitespace-pre-wrap text-sm"><span className="font-medium">Powód anulowania: </span>{task.cancellationReason}</p>}
      {(task.status === "open" || task.status === "in_progress") && (
        <div className="flex flex-wrap gap-2">
          {task.status === "open" ? (
            <Button className="h-11 flex-1" disabled={busy} onClick={() => act("take")}>Przyjmij zadanie</Button>
          ) : (
            <Button className="h-11 flex-1" disabled={busy} onClick={() => openDialog("complete")}>Zakończ</Button>
          )}
          <Button className="h-11" variant="outline" disabled={busy} onClick={() => openDialog("cancel")}>Anuluj zadanie</Button>
        </div>
      )}
      {error !== undefined && !dialog && <ErrorState error={error} />}
      <Dialog open={dialog !== null} onOpenChange={open => { if (!open && !busy) setDialog(null); }}>
        <DialogContent showCloseButton={!busy}>
          <DialogHeader>
            <DialogTitle>{dialog === "complete" ? "Zakończ zadanie serwisowe" : "Anuluj zadanie serwisowe"}</DialogTitle>
            <DialogDescription>
              {dialog === "complete" && task.alertType === "LOW_BATTERY"
                ? "Potwierdzasz wymianę baterii. Symulator ustawi 100% i zamknie powiązany alert."
                : "Zapis zostanie dołączony do zadania. Tej operacji nie można cofnąć."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={event => { event.preventDefault(); if (dialog && text.trim()) void act(dialog); }} className="space-y-4">
            <div className="space-y-2">
              <label htmlFor={fieldId} className="text-sm font-medium">{dialog === "complete" ? "Notatka z wykonania (wymagana)" : "Powód anulowania (wymagany)"}</label>
              <Textarea id={fieldId} value={text} onChange={event => setText(event.target.value)} required maxLength={2000} disabled={busy} rows={4} />
            </div>
            {error !== undefined && <ErrorState error={error} />}
            <DialogFooter>
              <Button type="button" className="h-11" variant="outline" disabled={busy} onClick={() => setDialog(null)}>Wróć</Button>
              <Button type="submit" className="h-11" disabled={busy || !text.trim()}>{busy ? "Zapisywanie…" : dialog === "complete" ? "Potwierdź wykonanie" : "Potwierdź anulowanie"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

export function ServiceTasksSection({ data, refresh }: { data: ServiceTasksResponse; refresh: () => void }) {
  const [status, setStatus] = useState("active");
  const [facility, setFacility] = useState("");
  const prefix = useId();
  const facilities = [...new Map(data.tasks.map(task => [task.facilitySlug, task.facilityName])).entries()];
  const visible = data.tasks.filter(task => (!facility || task.facilitySlug === facility) &&
    (!status || (status === "active" ? task.status === "open" || task.status === "in_progress" : task.status === status)));
  return (
    <section id="zadania-serwisowe" className="space-y-4 border-t pt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="mk-heading text-2xl">Zadania serwisowe</h2>
        <div className="flex w-full flex-wrap gap-3 sm:w-auto">
          <div className="min-w-0 flex-1 sm:flex-auto">
            <label htmlFor={`${prefix}-status`} className="sr-only">Status zadania</label>
            <select id={`${prefix}-status`} value={status} onChange={event => setStatus(event.target.value)} className="h-11 w-full rounded-lg border bg-background px-3 text-sm">
              <option value="active">Do obsłużenia</option><option value="">Wszystkie statusy</option>
              {Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div className="min-w-0 flex-1 sm:flex-auto">
            <label htmlFor={`${prefix}-facility`} className="sr-only">Obiekt zadania</label>
            <select id={`${prefix}-facility`} value={facility} onChange={event => setFacility(event.target.value)} className="h-11 w-full rounded-lg border bg-background px-3 text-sm">
              <option value="">Wszystkie obiekty</option>
              {facilities.map(([slug, name]) => <option key={slug} value={slug}>{name}</option>)}
            </select>
          </div>
        </div>
      </div>
      {visible.length === 0 && <EmptyState>Brak zadań w wybranym widoku.</EmptyState>}
      <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
        {visible.map(task => <TaskCard key={task.id} task={task} serverNow={data.serverNow} refresh={refresh} />)}
      </div>
    </section>
  );
}
