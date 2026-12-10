import type { Ctx } from "@/src/core/ctx";
import type { ManageView } from "@/src/contracts/api/reservations";
export type ConfirmationStep = { start(ctx: Ctx, r: { reservationId: string; amount: number; holdExpiresAt: Date }): Promise<void> };
export let confirmationStep: ConfirmationStep = { start: async () => {} };
export function setConfirmationStep(step: ConfirmationStep): void { confirmationStep = step; }
export type TicketProvider = (ctx: Ctx, reservationId: string) => Promise<ManageView["ticket"]>;
export type PaymentStatusProvider = (ctx: Ctx, reservationId: string) => Promise<ManageView["payment"]>;
export let ticketProvider: TicketProvider = async () => undefined;
export let paymentStatusProvider: PaymentStatusProvider = async () => ({ status: "pending", refundedAmount: 0 });
export function setTicketProvider(provider: TicketProvider): void { ticketProvider = provider; }
export function setPaymentStatusProvider(provider: PaymentStatusProvider): void { paymentStatusProvider = provider; }
