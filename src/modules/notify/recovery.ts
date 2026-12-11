import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "@/src/core/ctx";
import { getEnv } from "@/src/core/env";
import { devMailbox } from "@/src/db/schema/notify";
import { recoverReservationLinks } from "@/src/modules/booking";
import { refreshReservationPaymentLinks } from "@/src/modules/payments";
import { getMailTransport } from "./providers";
import { renderReservationLinks } from "./templates";

const Payload = z.object({ emailHash: z.string().regex(/^[a-f0-9]{64}$/), requestId: z.uuid() });

export async function sendReservationLinks(ctx: Ctx, payload: Record<string, unknown>): Promise<void> {
  const { emailHash, requestId } = Payload.parse(payload);
  const links = await recoverReservationLinks(ctx, emailHash);
  if (!links.length) return;
  // Erase old dev-mail copies before rotating links become unreachable to retention.
  // The booking locks stay held through rendering, transport and transaction commit.
  for (const link of links) {
    await ctx.tx.delete(devMailbox).where(sql`strpos(${devMailbox.body}, ${`/r/${encodeURIComponent(link.previousToken)}\n`}) > 0`);
    await refreshReservationPaymentLinks(ctx, link.reservationId, `/r/${link.token}`);
  }
  const base = getEnv().APP_URL.replace(/\/$/, "");
  const rendered = renderReservationLinks(links.map((link) => ({ ...link, url: `${base}/r/${encodeURIComponent(link.token)}` })));
  await getMailTransport().send(ctx.tx, { to: links[0].email, ...rendered, sentAt: ctx.now,
    category: "reservation_links", idempotencyKey: `reservation-links:${requestId}` });
}
