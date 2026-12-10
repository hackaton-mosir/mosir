"use client";

import { useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { WeekView } from "@/src/contracts/api";
import { formatDateRange } from "@/lib/format";
import { command, errorMessage } from "./api";

export function CancelReservation({ item, onCancelled }: {
  item: WeekView["occurrences"][number];
  onCancelled: () => void;
}) {
  const reasonId = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending || !reason.trim()) return;
    setPending(true);
    setError(undefined);
    try {
      await command(`/panel/reservations/${encodeURIComponent(item.reservationId)}/cancel`, "POST", {
        reason: reason.trim(), occurrenceIds: [item.id],
      });
      setOpen(false);
      toast.success("Termin anulowany. Zlecono pełny zwrot płatności.");
      onCancelled();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(value) => {
      if (pending) return;
      setOpen(value);
      if (value) { setReason(""); setError(undefined); }
    }}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">Anuluj termin</Button>
      </DialogTrigger>
      <DialogContent showCloseButton={!pending}>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Anuluj termin {item.reservationShortCode}</DialogTitle>
            <DialogDescription>
              {formatDateRange(item.start, item.end)}. Anulujemy tylko ten termin.
              Klient otrzyma pełny zwrot i powiadomienie, a kod dostępu do tego terminu zostanie unieważniony.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor={reasonId}>Powód anulowania</Label>
            <Textarea id={reasonId} required maxLength={1000} value={reason}
              disabled={pending} onChange={(event) => setReason(event.target.value)}
              placeholder="Np. awaria oświetlenia obiektu" />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>Wróć</Button>
            <Button type="submit" variant="destructive" disabled={pending || !reason.trim()}>
              {pending ? "Anulowanie…" : "Anuluj i zwróć płatność"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
