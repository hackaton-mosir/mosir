import type { DbExecutor } from "@/src/core/db";
import { mailTransportFromEnv, type MailTransport } from "./transport";

export type ReservationContact = {
  email: string | null; shortCode: string; facilityName: string; address: string;
  occurrences: { start: string; end: string }[]; amount: number;
  /** Lets mail pick up `messages:` overrides from the facility plan (DSL). */
  facilityId?: string; recurring?: boolean; cancelReason?: string | null;
  /** Every occurrence, whatever its status: cancelled/conflicted mails name the dates they are about. */
  allOccurrences?: { id: string; start: string; end: string }[];
};
export type Ticket = { pin: string; windows: { from: string; to: string }[]; entryPath: string[] };
export type ReservationContactProvider = (db: DbExecutor, reservationId: string) => Promise<ReservationContact | null>;
export type TicketProvider = (db: DbExecutor, reservationId: string) => Promise<Ticket | null>;
let contactProvider: ReservationContactProvider | undefined;
let ticketProvider: TicketProvider | undefined;
/** Chosen from env on first use (Resend when `RESEND_API_KEY` is set), so imports stay env-free at build time. */
let transport: MailTransport | undefined;

export function setReservationContactProvider(provider: ReservationContactProvider): void { contactProvider = provider; }
export function setTicketProvider(provider: TicketProvider): void { ticketProvider = provider; }
export type ManageTokenProvider = (db: DbExecutor, reservationId: string) => Promise<string | null>;
let manageTokenProvider: ManageTokenProvider | undefined;
export function setManageTokenProvider(provider: ManageTokenProvider): void { manageTokenProvider = provider; }
export function getManageTokenProvider(): ManageTokenProvider | undefined { return manageTokenProvider; }
export function setMailTransport(value: MailTransport): void { transport = value; }
export function getMailTransport(): MailTransport { return transport ??= mailTransportFromEnv(); }
export function reservationContact(db: DbExecutor, reservationId: string): Promise<ReservationContact | null> {
  if (!contactProvider) throw new Error("Notify reservation contact provider is not configured");
  return contactProvider(db, reservationId);
}
export function reservationTicket(db: DbExecutor, reservationId: string): Promise<Ticket | null> {
  if (!ticketProvider) throw new Error("Notify ticket provider is not configured");
  return ticketProvider(db, reservationId);
}
