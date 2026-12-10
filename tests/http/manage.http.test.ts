import { afterEach, expect, test, vi } from "vitest";
import { advance } from "@/src/core/clock";
import { withCtx } from "@/src/core/ctx";
import { putSetting } from "@/src/modules/settings";
import * as payments from "@/src/modules/payments";
import { GET as manage } from "@/app/api/v1/manage/[token]/route";
import { POST as pay } from "@/app/api/v1/manage/[token]/pay/route";
import { POST as cancel } from "@/app/api/v1/manage/[token]/cancel/route";
import { POST as refund } from "@/app/api/v1/manage/[token]/occurrences/[id]/refund/route";
import { POST as rebook } from "@/app/api/v1/manage/[token]/occurrences/[id]/rebook/route";
import { CancelResponseSchema, ManageViewSchema, PayResponseSchema } from "@/src/contracts/api";
import { httpSetup, manageHttp, params, payHttp, request, reserveHttp, responseBody, singleInput, tokenOf } from "./helpers";

const fixture = httpSetup();
const { db } = fixture;
afterEach(() => vi.restoreAllMocks());

test("an unavailable payment session preserves the committed hold, and pay can retry successfully", async () => {
  vi.spyOn(payments, "createPaymentSession").mockResolvedValueOnce(null);
  const held = await reserveHttp();
  expect(held.paymentUrl).toBeNull();
  const token = tokenOf(held);
  const view = await manageHttp(token);
  expect(view.reservation.status).toBe("held");
  expect(view.actions.pay).toBe(true);
  const session = PayResponseSchema.parse(await responseBody(await pay(request(`manage/${token}/pay`, "POST", {}), params({ token }))));
  await payHttp(db, session.paymentUrl);
  expect((await manageHttp(token)).reservation.status).toBe("confirmed");
  expect(await responseBody(await pay(request(`manage/${token}/pay`, "POST", {}), params({ token })), 409)).toMatchObject({ error: "wrong_status" });
});

test("manage endpoints require the capability token; invalid occurrence IDs return 404", async () => {
  expect(await responseBody(await manage(request("manage/invalid"), params({ token: "invalid" })), 404)).toMatchObject({ error: "not_found" });
  const held = await reserveHttp();
  const token = tokenOf(held);
  for (const [handler, path, body] of [[refund, "refund", {}], [rebook, "rebook", { start: "2026-12-19T09:00:00Z" }]] as const) {
    expect(await responseBody(await handler(request(`manage/${token}/occurrences/invalid/${path}`, "POST", body), params({ token, id: "invalid" })), 404)).toMatchObject({ error: "not_found" });
  }
  const other = await reserveHttp(singleInput({ start: "2026-12-16T18:00:00Z" }));
  expect(await responseBody(await refund(request(`manage/${token}/occurrences/${other.occurrences[0].id}/refund`, "POST", {}), params({ token, id: other.occurrences[0].id })), 404)).toMatchObject({ error: "not_found" });
});

test("expired holds cannot start a payment and unpaid holds cannot be cancelled", async () => {
  const held = await reserveHttp();
  const token = tokenOf(held);
  expect(await responseBody(await cancel(request(`manage/${token}/cancel`, "POST", {}), params({ token })), 409)).toMatchObject({ error: "wrong_status" });
  await advance(15, db);
  expect(await responseBody(await pay(request(`manage/${token}/pay`, "POST", {}), params({ token })), 410)).toMatchObject({ error: "hold_expired" });
});

test("customer cancellation before its deadline returns the occurrence amount and removes the ticket", async () => {
  const held = await reserveHttp(singleInput({ start: "2026-12-17T18:00:00Z" }));
  await payHttp(db, held.paymentUrl);
  const token = tokenOf(held);
  const result = CancelResponseSchema.parse(await responseBody(await cancel(request(`manage/${token}/cancel`, "POST", { occurrenceIds: [held.occurrences[0].id] }), params({ token }))));
  expect(result.refundAmount).toBe(held.amount);
  const view = await manageHttp(token);
  expect(view.reservation.status).toBe("cancelled");
  expect(view.occurrences[0].status).toBe("cancelled");
  expect(view.ticket).toBeUndefined();
});

test("customer cancellation after its deadline returns too_late with no state change", async () => {
  const held = await reserveHttp();
  await payHttp(db, held.paymentUrl);
  const token = tokenOf(held);
  expect(await responseBody(await cancel(request(`manage/${token}/cancel`, "POST", {}), params({ token })), 409)).toMatchObject({ error: "too_late" });
  expect((await manageHttp(token)).reservation.status).toBe("confirmed");
});

test("a conflicted occurrence can be refunded through its manage link", async () => {
  const held = await reserveHttp(singleInput({ facilitySlug: "sala-husarska", start: "2026-12-19T09:00:00Z" }));
  await payHttp(db, held.paymentUrl);
  await withCtx({ db }, (ctx) => putSetting(ctx, { facilityId: fixture.seed.facilities["sala-husarska"], key: "blokady_szkoly",
    value: [{ from: "2026-12-19T09:00", to: "2026-12-19T14:00", note_public: "Dzień otwarty" }], expectedVersion: 1,
    actor: { id: fixture.seed.users.sp31, role: "school_admin", schoolId: fixture.seed.schools["sp-31"] } }));
  const token = tokenOf(held), id = held.occurrences[0].id;
  const view = ManageViewSchema.parse(await responseBody(await refund(request(`manage/${token}/occurrences/${id}/refund`, "POST", {}), params({ token, id }))));
  expect(view.reservation.status).toBe("cancelled");
  expect(view.occurrences[0].status).toBe("refunded");
  expect(view.ticket).toBeUndefined();
});
