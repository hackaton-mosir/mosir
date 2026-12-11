import { formatAmount, formatDateRange } from "@/lib/format";
import type { ReservationContact, Ticket } from "./providers";

export type MailKind = "ticket" | "expired" | "conflicted" | "cancelled" | "refunded" | "reminder";
const copy: Record<MailKind, { subject: string; text: string }> = {
  ticket: { subject: "Twój bilet", text: "Płatność potwierdzona. Rezerwacja jest gotowa." },
  expired: { subject: "Rezerwacja wygasła", text: "Rezerwacja wygasła. Nie musisz jej opłacać. Sprawdź dostępne terminy i wybierz nową rezerwację." },
  conflicted: { subject: "Wybierz nowy termin", text: "Szkoła potrzebuje obiektu w zarezerwowanym terminie. Otwórz link, aby wybrać propozycję zmiany lub zwrot." },
  cancelled: { subject: "Rezerwacja anulowana", text: "Rezerwacja lub wybrane terminy zostały anulowane. Szczegóły znajdziesz pod linkiem." },
  refunded: { subject: "Zwrot płatności", text: "Zwrot płatności został zlecony. Szczegóły rozliczenia znajdziesz pod linkiem." },
  reminder: { subject: "Przypomnienie o rezerwacji", text: "Za 2 godziny zaczyna się Twój termin. Zabierz kod dostępu." },
};
export function renderMail(kind: MailKind, contact: ReservationContact, manageUrl?: string, ticket?: Ticket): { subject: string; body: string } {
  const { subject, text } = copy[kind];
  const lines = [text, "", `Rezerwacja: ${contact.shortCode}`, contact.facilityName, contact.address,
    ...contact.occurrences.map((item) => formatDateRange(item.start, item.end)), `Kwota: ${formatAmount(contact.amount)}`];
  if (ticket) lines.push("", `PIN: ${ticket.pin}`, "Kod działa wyłącznie w podanych oknach:",
    ...ticket.windows.map((window) => formatDateRange(window.from, window.to)), "Ścieżka wejścia:", ...ticket.entryPath);
  if (manageUrl) lines.push("", `Zarządzaj rezerwacją: ${manageUrl}`, "Zachowaj ten link dla siebie — daje dostęp do Twojej rezerwacji.");
  lines.push("", "Sport po dzwonku · MOSiR Lublin");
  return { subject: `${subject} · ${contact.shortCode}`, body: lines.join("\n") };
}

export type ReservationLink = {
  facilityName: string; url: string; occurrences: { start: string; end: string }[];
};

/** One message, one capability per reservation (including the entire club series). */
export function renderReservationLinks(links: ReservationLink[]): { subject: string; body: string } {
  return { subject: "Twoje rezerwacje · Sport po dzwonku", body: [
    "Oto linki do zarządzania Twoimi rezerwacjami:", "",
    ...links.flatMap((link) => [link.facilityName,
      ...link.occurrences.map((item) => formatDateRange(item.start, item.end)),
      `Zarządzaj rezerwacją: ${link.url}`, ""]),
    "Poprzednie linki do tych rezerwacji straciły ważność.",
    "Zachowaj te linki dla siebie — dają dostęp do Twoich rezerwacji.", "",
    "Sport po dzwonku · MOSiR Lublin",
  ].join("\n") };
}

export function renderStaffMail(kind: "staff_invite" | "staff_password_reset", url: string): { subject: string; body: string } {
  const invite = kind === "staff_invite";
  return { subject: invite ? "Ustaw hasło do panelu Sport po dzwonku" : "Zresetuj hasło do panelu Sport po dzwonku",
    body: [invite ? "Zapraszamy do panelu Sport po dzwonku." : "Otrzymaliśmy prośbę o zmianę hasła do panelu Sport po dzwonku.", "",
      `Ustaw hasło: ${url}`, "", `Link jest jednorazowy i ważny przez ${invite ? "72 godziny" : "1 godzinę"}.`,
      "Hasło musi mieć co najmniej 12 znaków. Nie udostępniaj tego linku innym.",
      ...(!invite ? ["Jeśli nie prosisz o zmianę hasła, pomiń tę wiadomość."] : []), "", "Sport po dzwonku · MOSiR Lublin"].join("\n") };
}
