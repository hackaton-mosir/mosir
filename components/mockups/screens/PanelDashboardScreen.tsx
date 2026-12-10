import Link from "next/link";
import { CircleAlert, CircleCheck, Info, OctagonX, TriangleAlert, ChevronRight } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { bookingHref } from "@/lib/mock/booking";
import { formatTime } from "@/lib/format";
import { EVENTS, READINESS } from "@/lib/mock/events";
import { getFacility } from "@/lib/mock/facilities";
import { LOCKS } from "@/lib/mock/locks";
import type { EventSeverity } from "@/lib/mock/types";
import { cn } from "@/lib/utils";
import { PanelShell } from "../panel/PanelShell";
import { screenHref, type ScreenProps } from "../variant";

const SEVERITY = {
  info: { Icon: Info, className: "text-muted-foreground" },
  success: { Icon: CircleCheck, className: "text-state-ok" },
  warning: { Icon: TriangleAlert, className: "text-state-hold" },
  error: { Icon: OctagonX, className: "text-state-conflict" },
} as const satisfies Record<EventSeverity, unknown>;

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <Card className="mk-surface gap-1 p-4">
      <span className={cn("mk-heading text-3xl", tone)}>{value}</span>
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
    </Card>
  );
}

export function PanelDashboardScreen({ variant }: ScreenProps) {
  const offline = LOCKS.filter((l) => !l.online).length;
  return (
    <PanelShell variant={variant} active="panel-pulpit" title="Dzień dobry, Marta" subtitle="Wtorek 15 gru · 17:40">
      <div className="grid grid-cols-3 gap-2 px-4 pt-4">
        <Stat label="rezerwacje dziś" value="7" />
        <Stat label="jutro" value="11" />
        <Stat label="zamki offline" value={String(offline)} tone={offline ? "text-state-conflict" : undefined} />
      </div>

      <section aria-labelledby="gotowosc" className="flex flex-col gap-2 px-4 pt-7">
        <h2 id="gotowosc" className="mk-heading text-xl">Gotowość obiektów</h2>
        <ul className="flex flex-col gap-2">
          {READINESS.map((r) => (
            <li key={r.facilityId}>
              <Card className="mk-surface gap-2 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{getFacility(r.facilityId).name}</span>
                  <Badge className={r.ready ? "bg-state-ok/15 text-state-ok" : "bg-state-hold/15 text-state-hold"}>
                    {r.ready ? "Gotowy" : `${r.missing.length} braki`}
                  </Badge>
                </div>
                {r.missing.map((m) => (
                  <Link key={m} href={m.includes("cennik")
                    ? `${screenHref(variant, "panel-ustawienia")}#cennik-${variant}`
                    : m.includes("zamek")
                      ? screenHref(variant, "symulator")
                      : `${bookingHref(screenHref(variant, "ogloszenie"), r.facilityId)}#regulamin`} className="flex min-h-11 items-center gap-2 text-sm hover:underline">
                    <CircleAlert className="size-4 shrink-0 text-state-hold" aria-hidden /> <span className="flex-1">{m}</span>
                    <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                  </Link>
                ))}
              </Card>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="zdarzenia" className="flex flex-col gap-2 px-4 pt-7 pb-8">
        <h2 id="zdarzenia" className="mk-heading text-xl">Ostatnie zdarzenia</h2>
        <ol className="divide-y divide-border">
          {EVENTS.map((e) => {
            const { Icon, className } = SEVERITY[e.severity];
            return (
              <li key={e.id} className="flex items-start gap-3 py-3">
                <Icon className={cn("mt-0.5 size-5 shrink-0", className)} aria-hidden />
                <span className="flex-1 text-sm">{e.text}</span>
                <time className="text-xs text-muted-foreground tabular-nums" dateTime={e.at}>{formatTime(e.at)}</time>
              </li>
            );
          })}
        </ol>
      </section>
    </PanelShell>
  );
}
