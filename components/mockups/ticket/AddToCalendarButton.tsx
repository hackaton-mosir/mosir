"use client";

import { CalendarPlus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { CTA_SECONDARY_CLASS } from "../ui";

function calendarDate(iso: string) {
  return new Date(iso).toISOString().replaceAll(/[-:]/g, "").replace(".000", "");
}

function escapeText(value: string) {
  return value.replaceAll("\\", "\\\\").replaceAll(/[;,]/g, "\\$&").replaceAll(/\r?\n/g, "\\n");
}

interface CalendarProps {
  readonly name: string;
  readonly address: string;
  readonly times: readonly { readonly start: string; readonly end: string }[];
}

export function AddToCalendarButton({ name, address, times }: CalendarProps) {
  function download() {
    const stamp = calendarDate(new Date().toISOString());
    const events = times.flatMap(({ start, end }) => [
      "BEGIN:VEVENT", `UID:${calendarDate(start)}-${name.replaceAll(/[^a-z0-9]/gi, "")}@makiety.mosir`,
      `DTSTAMP:${stamp}`, `DTSTART:${calendarDate(start)}`, `DTEND:${calendarDate(end)}`,
      `SUMMARY:${escapeText(name)}`, `LOCATION:${escapeText(address)}`, "END:VEVENT",
    ]);
    const contents = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//MOSiR Lublin//Sport po dzwonku//PL", ...events, "END:VCALENDAR", ""].join("\r\n");
    const url = URL.createObjectURL(new Blob([contents], { type: "text/calendar;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "sport-po-dzwonku.ics";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <Button variant="secondary" className={CTA_SECONDARY_CLASS} onClick={download} disabled={!times.length}>
      <CalendarPlus className="size-5" aria-hidden /> Dodaj do kalendarza
    </Button>
  );
}
