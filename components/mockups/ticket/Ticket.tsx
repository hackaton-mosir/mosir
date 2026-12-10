import type { ReactNode } from "react";
import { CircleCheck } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatPrice, formatTimeRange } from "@/lib/format";
import type { Facility } from "@/lib/mock/types";
import { MockMap } from "../mock-map/MockMap";
import { PinDisplay } from "./PinDisplay";

interface TicketProps {
  readonly facility: Facility;
  readonly pin: string;
  readonly validFrom: string;
  readonly validTo: string;
  readonly price: number;
  readonly when: ReactNode;
  readonly statusLabel?: string;
}

/** Bilet: obiekt, mapa, termin(y), cena, duży PIN z oknem ważności. */
export function Ticket({ facility, pin, validFrom, validTo, price, when, statusLabel = "Opłacona" }: TicketProps) {
  return (
    <Card className="mk-surface gap-0 overflow-hidden p-0">
      <div className="h-32">
        <MockMap pins={[{ x: 50, y: 58, label: facility.name, active: true }]} title={`Mapa: ${facility.address}`} />
      </div>
      <div className="flex flex-col gap-1 px-4 pt-4">
        <Badge className="mb-1 gap-1 bg-state-ok/15 text-state-ok">
          <CircleCheck aria-hidden /> {statusLabel}
        </Badge>
        <h2 className="mk-heading text-2xl">{facility.name}</h2>
        <p className="text-sm text-muted-foreground">{facility.address}</p>
      </div>
      <div className="px-4 pt-3 text-base font-semibold">{when}</div>
      {/* Perforacja biletu */}
      <div className="relative my-4 border-t-2 border-dashed border-border" aria-hidden>
        <span className="absolute -top-3 -left-3 size-6 rounded-full bg-background" />
        <span className="absolute -top-3 -right-3 size-6 rounded-full bg-background" />
      </div>
      <div className="px-4">
        <PinDisplay pin={pin} validity={`Działa ${formatTimeRange(validFrom, validTo)}`} />
      </div>
      <p className="flex justify-between px-4 py-4 text-sm">
        <span className="text-muted-foreground">Zapłacono</span>
        <span className="font-bold">{formatPrice(price)}</span>
      </p>
    </Card>
  );
}
