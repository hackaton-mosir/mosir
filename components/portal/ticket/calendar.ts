export interface CalendarEvent {
  readonly id: string;
  readonly name: string;
  readonly address: string;
  readonly start: string;
  readonly end: string;
}

function calendarDate(iso: string) {
  return new Date(iso).toISOString().replaceAll(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function escapeText(value: string) {
  return value.replaceAll("\\", "\\\\").replaceAll(/\r\n|\r|\n/g, "\\n").replaceAll(/[;,]/g, "\\$&");
}

/** RFC 5545 folds at 75 UTF-8 octets without splitting a Polish character. */
function foldLine(line: string) {
  const encoder = new TextEncoder();
  let result = "";
  let length = 0;
  for (const character of line) {
    const bytes = encoder.encode(character).length;
    if (length + bytes > 75) {
      result += "\r\n ";
      length = 1;
    }
    result += character;
    length += bytes;
  }
  return result;
}

/** UTC dates preserve the reservation instant across calendar time zones. No PIN or manage token. */
export function buildCalendar(event: CalendarEvent, generatedAt: string): string {
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//MOSiR Lublin//Sport po dzwonku//PL",
    "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
    `UID:${escapeText(event.id)}@sport-po-dzwonku.mosir`,
    `DTSTAMP:${calendarDate(generatedAt)}`, `DTSTART:${calendarDate(event.start)}`,
    `DTEND:${calendarDate(event.end)}`, `SUMMARY:${escapeText(event.name)}`,
    `LOCATION:${escapeText(event.address)}`, "END:VEVENT", "END:VCALENDAR", "",
  ].map(foldLine).join("\r\n");
}
