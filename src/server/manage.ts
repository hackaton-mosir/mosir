import { db } from "@/src/core/db";
import { z } from "zod";
import type { Ctx } from "@/src/core/ctx";
import { DomainError } from "@/src/core/errors";
import { manageView, rebook, refundOccurrence } from "@/src/modules/booking";
import { createPaymentSession } from "@/src/modules/payments";
import { withRequestCtx } from "./http";

export function rebookReservation(ctx: Ctx, token: string, id: string, start: string) {
  if (!z.uuid().safeParse(id).success) throw new DomainError("not_found");
  return rebook(ctx, token, id, start);
}

export function refundReservationOccurrence(ctx: Ctx, token: string, id: string) {
  if (!z.uuid().safeParse(id).success) throw new DomainError("not_found");
  return refundOccurrence(ctx, token, id);
}

export async function payReservation(req: Request, token: string) {
  const view = await withRequestCtx(req, (ctx) => manageView(ctx, token));
  if (view.reservation.status === "expired" || view.reservation.status === "held" && !view.actions.pay) throw new DomainError("hold_expired");
  if (!view.actions.pay) throw new DomainError("wrong_status");
  const session = await createPaymentSession(db, view.reservation.id, { returnUrl: `/r/${token}` });
  if (!session) throw new Error("Payment provider did not return a session");
  return session;
}
