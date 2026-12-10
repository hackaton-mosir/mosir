"use client";

import { CalendarPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CTA_SECONDARY_CLASS } from "@/components/portal/ui";
import { buildCalendar, type CalendarEvent } from "./calendar";

export function AddToCalendarButton({ event }: { readonly event: CalendarEvent }) {
  function download() {
    const contents = buildCalendar(event, new Date().toISOString());
    const url = URL.createObjectURL(new Blob([contents], { type: "text/calendar;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "sport-po-dzwonku.ics";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <Button variant="secondary" className={CTA_SECONDARY_CLASS} onClick={download}>
    <CalendarPlus className="size-5" aria-hidden /> Dodaj do kalendarza
  </Button>;
}
