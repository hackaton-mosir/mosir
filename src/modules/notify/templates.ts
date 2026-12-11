import { formatAmount, formatDateRange } from "@/lib/format";
import { escapeHtml, mailAction, mailCard, mailCode, mailLayout, mailNote, mailSignature, privateManageLink } from "./html";
import type { ReservationContact, Ticket } from "./providers";

type RenderedMail = { subject: string; body: string; html: string };

export type MailKind = "ticket" | "expired" | "conflicted" | "cancelled" | "refunded" | "reminder";
const copy: Record<MailKind, { subject: string; text: string; action: string }> = {
  ticket: { subject: "Twój bilet", text: "Płatność potwierdzona. Rezerwacja jest gotowa.", action: "Otwórz bilet" },
  expired: { subject: "Rezerwacja wygasła", text: "Rezerwacja wygasła. Nie musisz jej opłacać. Sprawdź dostępne terminy i wybierz nową rezerwację.", action: "Zobacz rezerwację" },
  conflicted: { subject: "Wybierz nowy termin", text: "Szkoła potrzebuje obiektu w zarezerwowanym terminie. Otwórz link, aby wybrać propozycję zmiany lub zwrot.", action: "Zobacz dostępne opcje" },
  cancelled: { subject: "Rezerwacja anulowana", text: "Rezerwacja lub wybrane terminy zostały anulowane. Szczegóły znajdziesz pod linkiem.", action: "Zobacz szczegóły" },
  refunded: { subject: "Zwrot płatności", text: "Zwrot płatności został zlecony. Szczegóły rozliczenia znajdziesz pod linkiem.", action: "Zobacz szczegóły" },
  reminder: { subject: "Przypomnienie o rezerwacji", text: "Za 2 godziny zaczyna się Twój termin. Zabierz kod dostępu.", action: "Otwórz bilet" },
};

type Occurrence = { start: string; end: string };

function formatOccurrences(occurrences: Occurrence[]): string[] {
  return occurrences.map(({ start, end }) => formatDateRange(start, end));
}

function details(lines: string[]): string {
  return lines.map(escapeHtml).join("<br>");
}

function facilityHeading(name: string): string {
  return `<h2 style="margin:0;font-size:18px;line-height:24px">${escapeHtml(name)}</h2>`;
}

export function renderMail(kind: MailKind, contact: ReservationContact, manageUrl?: string, ticket?: Ticket): RenderedMail {
  const { subject, text, action } = copy[kind];
  const dates = formatOccurrences(contact.occurrences);
  const reference = `Rezerwacja: ${contact.shortCode}`;
  const amount = `Kwota: ${formatAmount(contact.amount)}`;
  const lines = [text, "", reference, contact.facilityName, contact.address, ...dates, amount];

  const summary = mailCard(facilityHeading(contact.facilityName)
    + `<div>${escapeHtml(contact.address)}</div>`
    + `<div style="margin-top:10px">${details(dates)}</div>`
    + mailNote(reference)
    + `<strong>${escapeHtml(amount)}</strong>`);
  let ticketHtml = "";
  if (ticket) {
    const windows = ticket.windows.map(({ from, to }) => formatDateRange(from, to));
    const validity = "Kod działa wyłącznie w podanych oknach:";
    lines.push("", `PIN: ${ticket.pin}`, validity, ...windows, "Ścieżka wejścia:", ...ticket.entryPath);
    const entryPath = ticket.entryPath.length
      ? `<p style="margin:12px 0 0"><strong>Ścieżka wejścia</strong></p><ol style="margin:4px 0 0;padding-left:22px">${ticket.entryPath.map((point) => `<li>${escapeHtml(point)}</li>`).join("")}</ol>`
      : "";
    ticketHtml = mailCard(`<h2 style="margin:0 0 8px;font-size:15px;line-height:20px">PIN do wejścia</h2>`
      + mailCode(ticket.pin) + mailNote(validity) + `<div>${details(windows)}</div>` + entryPath);
  }

  if (manageUrl) lines.push("", `Zarządzaj rezerwacją: ${manageUrl}`, privateManageLink);
  lines.push("", mailSignature);
  const linkHtml = manageUrl ? mailAction(action, manageUrl) + mailNote(privateManageLink) : "";
  const html = mailLayout(`<p style="margin:0">${escapeHtml(text)}</p>` + summary + ticketHtml + linkHtml, subject);
  return { subject: `${subject} · ${contact.shortCode}`, body: lines.join("\n"), html };
}

export type ReservationLink = {
  facilityName: string;
  url: string;
  occurrences: Occurrence[];
};

/** One message, one capability per reservation (including the entire club series). */
export function renderReservationLinks(links: ReservationLink[]): RenderedMail {
  const title = "Twoje rezerwacje";
  const intro = "Oto linki do zarządzania Twoimi rezerwacjami:";
  const rotated = "Poprzednie linki do tych rezerwacji straciły ważność.";
  const privacy = "Zachowaj te linki dla siebie — dają dostęp do Twoich rezerwacji.";
  const lines = [intro, ""];
  const cards = links.map(({ facilityName, url, occurrences }) => {
    const dates = formatOccurrences(occurrences);
    lines.push(facilityName, ...dates, `Zarządzaj rezerwacją: ${url}`, "");
    return mailCard(facilityHeading(facilityName) + `<div style="margin-top:6px">${details(dates)}</div>`
      + mailAction("Zarządzaj rezerwacją", url));
  });
  lines.push(rotated, privacy, "", mailSignature);
  const html = mailLayout(`<p style="margin:0">${escapeHtml(intro)}</p>` + cards.join("") + mailNote(`${rotated} ${privacy}`), title);
  return { subject: `${title} · Sport po dzwonku`, body: lines.join("\n"), html };
}

export function renderStaffMail(kind: "staff_invite" | "staff_password_reset", url: string): RenderedMail {
  const invite = kind === "staff_invite";
  const title = invite ? "Ustaw hasło do panelu" : "Zresetuj hasło do panelu";
  const intro = invite ? "Zapraszamy do panelu Sport po dzwonku." : "Otrzymaliśmy prośbę o zmianę hasła do panelu Sport po dzwonku.";
  const validity = `Link jest jednorazowy i ważny przez ${invite ? "72 godziny" : "1 godzinę"}.`;
  const rules = "Hasło musi mieć co najmniej 12 znaków. Nie udostępniaj tego linku innym.";
  const ignored = invite ? "" : "Jeśli nie prosisz o zmianę hasła, pomiń tę wiadomość.";
  const body = [intro, "", `Ustaw hasło: ${url}`, "", validity, rules, ...(ignored ? [ignored] : []), "", mailSignature].join("\n");
  const html = mailLayout(`<p style="margin:0">${escapeHtml(intro)}</p>` + mailAction(invite ? "Ustaw hasło" : "Zresetuj hasło", url)
    + mailCard(`<strong>${escapeHtml(validity)}</strong>` + mailNote(rules)) + (ignored ? mailNote(ignored) : ""), title);
  return { subject: `${title} Sport po dzwonku`, body, html };
}
