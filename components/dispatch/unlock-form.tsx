"use client";

import { useId, useState } from "react";
import { UnlockKeyhole } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  UnlockRequestSchema,
  type DispatchOverview,
} from "@/src/contracts/api";
import { command } from "@/components/panel/api";
import { ErrorState } from "@/components/panel/shared";
import { deviceLabel } from "@/lib/device-label";

type Facility = DispatchOverview["facilities"][number];

export function UnlockForm({
  devices,
  refresh,
}: {
  devices: Facility["devices"];
  refresh: () => void;
}) {
  const locks = devices.filter((device) => device.locked !== undefined);
  const [target, setTarget] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [validation, setValidation] = useState("");
  const [confirming, setConfirming] = useState(false);
  const prefix = useId();
  const selected = locks.find(
    (device) => device.id === (target || locks[0]?.id),
  );
  function requestUnlock(event: React.FormEvent) {
    event.preventDefault();
    const parsed = UnlockRequestSchema.safeParse({ reason });
    if (!parsed.success) {
      setValidation("Podaj powód zdalnego otwarcia.");
      return;
    }
    if (!selected?.online) return;
    setValidation("");
    setError(undefined);
    setConfirming(true);
  }
  async function unlock() {
    const parsed = UnlockRequestSchema.safeParse({ reason });
    if (!selected?.online || !parsed.success || busy) return;
    setBusy(true);
    setError(undefined);
    setValidation("");
    try {
      await command(
        `/dispatch/devices/${encodeURIComponent(selected.id)}/unlock`,
        "POST",
        parsed.data,
      );
      setConfirming(false);
      setReason("");
      toast.success("Zamek otwarty. Powód zapisano w dzienniku.");
      refresh();
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }
  if (!locks.length)
    return (
      <p className="text-xs text-muted-foreground">
        Brak zamka do zdalnego otwarcia.
      </p>
    );
  return (
    <>
      <form onSubmit={requestUnlock} className="space-y-3 border-t pt-4">
        <fieldset disabled={busy} className="min-w-0 space-y-3">
          <legend className="sr-only">Zdalne otwarcie</legend>
          <div>
            <label htmlFor={`${prefix}-device`} className="text-xs font-medium">
              Zamek
            </label>
            <select
              id={`${prefix}-device`}
              value={selected?.id ?? ""}
              onChange={(event) => setTarget(event.target.value)}
              className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-3 text-sm"
            >
              {locks.map((device) => (
                <option key={device.id} value={device.id}>
                  {deviceLabel(device.name)}
                  {device.online ? "" : " · offline"}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`${prefix}-reason`} className="text-xs font-medium">
              Powód zdalnego otwarcia
            </label>
            <Input
              id={`${prefix}-reason`}
              className="mt-1 h-11"
              placeholder="Np. pomoc osobie przy wejściu"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              aria-invalid={!!validation}
              aria-describedby={validation ? `${prefix}-error` : undefined}
              required
              maxLength={1000}
            />
            {validation && (
              <p
                id={`${prefix}-error`}
                className="mt-1 text-sm text-destructive"
              >
                {validation}
              </p>
            )}
          </div>
          <Button
            type="submit"
            variant="outline"
            className="h-11 w-full"
            disabled={busy || !selected?.online}
          >
            <UnlockKeyhole className="size-4" aria-hidden />
            {busy ? "Otwieranie…" : "Otwórz zdalnie"}
          </Button>
          {!selected?.online && (
            <p className="text-xs text-state-hold">
              Zdalne otwarcie wymaga połączenia z zamkiem.
            </p>
          )}
        </fieldset>
        {error !== undefined && !confirming && <ErrorState error={error} />}
      </form>
      <Dialog
        open={confirming}
        onOpenChange={(open) => {
          if (!busy) setConfirming(open);
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Potwierdź zdalne otwarcie</DialogTitle>
            <DialogDescription>
              Zamek „{selected?.name}” zostanie otwarty. Operacja i jej powód
              trafią do dziennika zdarzeń.
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-lg bg-muted p-3">
            <p className="text-xs text-muted-foreground">Powód</p>
            <p className="mt-1 wrap-break-word text-sm">{reason.trim()}</p>
          </div>
          {!selected?.online && (
            <p role="alert" className="text-sm text-destructive">
              Zamek stracił połączenie. Poczekaj na przywrócenie łączności.
            </p>
          )}
          {error !== undefined && <ErrorState error={error} />}
          <DialogFooter>
            <Button
              type="button"
              className="h-11"
              variant="outline"
              disabled={busy}
              onClick={() => setConfirming(false)}
            >
              Anuluj
            </Button>
            <Button
              type="button"
              className="h-11"
              disabled={busy || !selected?.online}
              onClick={unlock}
            >
              {busy ? "Otwieranie…" : "Potwierdzam, otwórz"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
