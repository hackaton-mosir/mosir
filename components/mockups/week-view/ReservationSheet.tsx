"use client";

import { useId, useState, type ReactElement } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { formatDateRange, formatPrice } from "@/lib/format";
import type { Reservation } from "@/lib/mock/types";
import { CTA_CLASS, CTA_SECONDARY_CLASS } from "../ui";

interface ReservationSheetProps {
  readonly reservation: Reservation;
  readonly trigger: ReactElement;
  readonly cancellation?: string;
  readonly onCancel: (reason: string) => void;
}

export function ReservationSheet({ reservation, trigger, cancellation, onCancel }: ReservationSheetProps) {
  const reasonId = useId();
  const [reason, setReason] = useState("");
  const paid = reservation.status === "confirmed";

  return (
    <Sheet onOpenChange={(open) => { if (!open) setReason(""); }}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent side="bottom" showCloseButton={false} className="max-h-[90%] overflow-y-auto rounded-t-[var(--radius)]">
        <SheetHeader>
          <SheetTitle className="mk-heading text-2xl">Rezerwacja {reservation.token.split("-")[0]}</SheetTitle>
          <SheetDescription>{formatDateRange(reservation.start, reservation.end)}</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4 px-4 pb-4">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
            <dt className="text-muted-foreground">Płatność</dt>
            <dd>{paid ? `Opłacono ${formatPrice(reservation.price)}` : "Oczekuje na płatność"}</dd>
            <dt className="text-muted-foreground">Zwrot</dt>
            <dd>{paid && cancellation ? `Zlecono ${formatPrice(reservation.price)}` : "Brak zwrotów"}</dd>
          </dl>
          {cancellation ? <p role="status" className="break-words">Anulowano. Powód: {cancellation}</p> : (
            <form className="flex flex-col gap-3" onSubmit={(event) => {
              event.preventDefault();
              if (reason.trim()) onCancel(reason.trim());
            }}>
              <Label htmlFor={reasonId}>Powód anulowania</Label>
              <Input id={reasonId} required value={reason} onChange={(event) => setReason(event.target.value)} className="h-11" />
              <Button type="submit" variant="destructive" className={CTA_CLASS} disabled={!reason.trim()}>
                {paid ? `Anuluj i zwróć ${formatPrice(reservation.price)}` : "Anuluj rezerwację"}
              </Button>
            </form>
          )}
          <SheetClose asChild><Button variant="outline" className={CTA_SECONDARY_CLASS}>Zamknij szczegóły</Button></SheetClose>
        </div>
      </SheetContent>
    </Sheet>
  );
}
