import { onConfirmed, onExpired, onCancelled, onConflicted, onRefunded, onRebooked, sendNotification } from "./app";
export { sendNotification, eraseReservationMessages } from "./app";
export { setReservationContactProvider, setTicketProvider, setMailTransport, setManageTokenProvider } from "./providers";
export type { ManageTokenProvider } from "./providers";
export type { ReservationContactProvider, TicketProvider, ReservationContact, Ticket } from "./providers";
export { DevInboxTransport } from "./transport";
export type { MailTransport, MailMessage } from "./transport";
export const notifyModule = {
  name: "notify",
  events: { "reservation.confirmed": onConfirmed, "reservation.expired": onExpired,
    "reservation.cancelled": onCancelled, "reservation.conflicted": onConflicted,
    "payment.refunded": onRefunded, "occurrence.rebooked": onRebooked },
  jobs: { "notify.send": sendNotification },
};
