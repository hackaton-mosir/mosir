import { sendReservationLinks } from "./recovery";
import { onConfirmed, onExpired, onCancelled, onConflicted, onRefunded, onRebooked, sendNotification } from "./app";
export { sendStaffMail } from "./staff";
export { sendNotification, eraseReservationMessages } from "./app";
export { setReservationContactProvider, setTicketProvider, setMailTransport, setManageTokenProvider } from "./providers";
export type { ManageTokenProvider } from "./providers";
export type { ReservationContactProvider, TicketProvider, ReservationContact, Ticket } from "./providers";
export { DevInboxTransport, ResendTransport, FanOutTransport, mailTransportFromEnv } from "./transport";
export type { MailTransport, MailMessage, ResendEmails, ResendOptions } from "./transport";
export { runDslMailStep, isDslMailStep, renderDslMessage, reservationScope, DSL_MAIL_METHODS } from "./dsl";
export type { DslMailStep, DslMailEnv, MessageExtras, RenderedMessage } from "./dsl";
export const notifyModule = {
  name: "notify",
  events: { "reservation.confirmed": onConfirmed, "reservation.expired": onExpired,
    "reservation.cancelled": onCancelled, "reservation.conflicted": onConflicted,
    "payment.refunded": onRefunded, "occurrence.rebooked": onRebooked },
  jobs: { "notify.send": sendNotification, "notify.reservation_links": sendReservationLinks },
};
