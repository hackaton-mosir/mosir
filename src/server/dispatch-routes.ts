import { z } from "zod";
import { db } from "@/src/core/db";
import type { Ctx } from "@/src/core/ctx";
import { DomainError } from "@/src/core/errors";
import { createMockProvider, getGatewaySession, processWebhook } from "@/src/modules/payments";

export function routeId(value: string): string {
  if (!z.uuid().safeParse(value).success) throw new DomainError("validation_failed");
  return value;
}
export async function receivePaymentWebhook(provider: string, rawBody: string, headers: Headers): Promise<void> {
  if (provider !== "mock") throw new DomainError("not_found");
  await processWebhook(db, createMockProvider(db), rawBody, headers);
}
export async function gatewaySessionView(ctx: Ctx, id: string) {
  const session = await getGatewaySession(routeId(id), ctx.tx);
  const status = session.status === "cancelled" || (session.status === "pending" && new Date(session.expiresAt) <= ctx.now)
    ? "expired" : session.status === "refunded" ? "paid" : session.status;
  return { serverNow: ctx.now.toISOString(), session: { ...session, status } };
}
