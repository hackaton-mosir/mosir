import { CalendarClock, ChevronDown } from "lucide-react";
import { formatDateRange, formatDay, formatTimeRange } from "@/lib/format";
import type { RescheduleDay } from "@/lib/portal/reschedule";

interface RescheduleOptionsProps {
  readonly occurrenceId: string;
  readonly current: { readonly start: string; readonly end: string };
  readonly days: readonly RescheduleDay[];
  readonly action: (data: FormData) => Promise<void>;
}

const OPTION_CLASS = "portal-press inline-flex min-h-11 items-center rounded-full border border-slot-free px-4 text-sm font-semibold tabular-nums text-slot-free transition-colors hover:bg-slot-free/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** Voluntary change of a paid term: same length and price, so no extra payment or refund is involved. */
export function RescheduleOptions({ occurrenceId, current, days, action }: RescheduleOptionsProps) {
  return <details className="group rounded-xl border p-4 open:bg-muted/30">
    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 font-semibold [&::-webkit-details-marker]:hidden">
      <CalendarClock className="size-5 shrink-0" aria-hidden />
      <span className="flex-1">Zmień godzinę</span>
      <ChevronDown className="size-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
    </summary>
    <div className="flex flex-col gap-4 pt-3">
      <p className="text-sm text-muted-foreground">Teraz: {formatDateRange(current.start, current.end)}. Pokazujemy wolne terminy tej samej długości i w tej samej cenie — bez dopłat i zwrotów. Nowy PIN dostaniesz mailem.</p>
      {days.length ? <form action={action} className="flex flex-col gap-4">
        <input type="hidden" name="operation" value="rebook" />
        <input type="hidden" name="occurrenceId" value={occurrenceId} />
        {days.map((day) => <fieldset key={day.date} className="flex flex-col gap-2">
          <legend className="pb-2 text-sm font-semibold capitalize">{formatDay(day.options[0].start)}</legend>
          <div className="flex flex-wrap gap-2">
            {day.options.map((option) => <button key={option.start} type="submit" name="start" value={option.start} className={OPTION_CLASS}
              aria-label={`Przenieś na ${formatDateRange(option.start, option.end)}`}>{formatTimeRange(option.start, option.end)}</button>)}
          </div>
        </fieldset>)}
      </form> : <p className="text-sm">Brak wolnych terminów w tej samej cenie w najbliższym tygodniu. Możesz anulować rezerwację i zarezerwować inny termin.</p>}
    </div>
  </details>;
}
