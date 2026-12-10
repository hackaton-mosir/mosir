import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { setClock } from "@/src/core/clock";
import { newId } from "@/src/core/ids";
import { damageReport, occurrence, reservation } from "@/src/db/schema";
import { encodeSession } from "@/src/server/session";
import { DamageHistorySchema, IncidentManageSchema } from "@/src/contracts/api/incidents";
import { POST as report } from "@/app/api/v1/manage/[token]/occurrences/[id]/damage/route";
import { POST as checkIn } from "@/app/api/v1/manage/[token]/occurrences/[id]/check-in/route";
import { GET as incidents } from "@/app/api/v1/manage/[token]/incidents/route";
import { GET as customerPhoto } from "@/app/api/v1/manage/[token]/incidents/[id]/photo/route";
import { GET as staffPhoto } from "@/app/api/v1/dispatch/incidents/[id]/photo/route";
import { GET as history } from "@/app/api/v1/dispatch/facilities/[slug]/incidents/route";
import { httpSetup, params, payHttp, request, reserveHttp, responseBody, singleInput, tokenOf } from "./helpers";

const h = httpSetup();
const image = readFileSync(new URL("../fixtures/torn-net.png", import.meta.url));
async function prepare() {
  const previous = await reserveHttp(singleInput({ start: "2026-12-15T17:00:00Z", email: "previous@example.test" }));
  await payHttp(h.db, previous.paymentUrl);
  const current = await reserveHttp(); await payHttp(h.db, current.paymentUrl);
  const [term] = await h.db.select().from(occurrence).where(eq(occurrence.reservationId, current.reservationId));
  return { previous, current, token: tokenOf(current), id: term.id };
}
function upload(token: string, id: string, bytes: Uint8Array = image, mime = "image/png", description = "Rozdarta siatka") {
  const body = new FormData();
  body.set("description", description); body.set("photo", new Blob([new Uint8Array(bytes)], { type: mime }), "photo.png");
  return report(new Request(`http://localhost:3000/api/v1/manage/${token}/occurrences/${id}/damage`, {
    method: "POST", headers: { "x-forwarded-for": newId() }, body,
  }), params({ token, id }));
}
const staffCookie = (role: "operator" | "school_admin", schoolId: string | null = null) => {
  const userId = role === "operator" ? h.seed.users.operator : schoolId === h.seed.schools["sp-31"] ? h.seed.users.sp31 : h.seed.users.lo9;
  return `session=${encodeSession({ userId, sv: 1 })}`;
};
test("H-S5 report creates history, an own thumbnail and a staff-only photo; email is operator-only and disappears after anonymisation", async () => {
  const { previous, token, id } = await prepare();
  await setClock(new Date("2026-12-15T18:00:00Z"), h.db);
  // Declared MIME cannot override the detected PNG signature.
  const { reportId } = await responseBody(await upload(token, id, image, "text/plain")) as { reportId: string };
  const state = IncidentManageSchema.parse(await responseBody(await incidents(request(`manage/${token}/incidents`), params({ token }))));
  expect(state.occurrences[0]).toMatchObject({ checkedInAt: null, inWindow: true, reports: [{ id: reportId }] });
  const own = await customerPhoto(request(`manage/${token}/incidents/${reportId}/photo`), params({ token, id: reportId }));
  expect(own.status).toBe(200); expect(own.headers.get("content-type")).toBe("image/png");
  expect(own.headers.get("cache-control")).toBe("no-store"); expect(own.headers.get("x-content-type-options")).toBe("nosniff");
  expect(Buffer.from(await own.arrayBuffer())).toEqual(image);
  await responseBody(await customerPhoto(request("photo"), params({ token: tokenOf(previous), id: reportId })), 404);
  const photoParams = params({ id: reportId });
  await responseBody(await staffPhoto(request("photo"), photoParams), 401);
  const operator = staffCookie("operator"), school = staffCookie("school_admin", h.seed.schools["sp-31"]);
  const foreign = staffCookie("school_admin", newId());
  expect((await staffPhoto(request("photo", "GET", undefined, { cookie: operator }), photoParams)).status).toBe(200);
  expect((await staffPhoto(request("photo", "GET", undefined, { cookie: school }), photoParams)).status).toBe(200);
  await responseBody(await staffPhoto(request("photo", "GET", undefined, { cookie: foreign }), photoParams), 403);
  const readHistory = async (cookie: string) => DamageHistorySchema.parse(await responseBody(await history(request("history", "GET", undefined, { cookie }), params({ slug: "orlik-husarska" }))));
  const operatorHistory = await readHistory(operator);
  expect(operatorHistory.reports[0].previous).toMatchObject({ shortCode: previous.shortCode, email: "previous@example.test" });
  expect((await readHistory(school)).reports[0].previous).not.toHaveProperty("email");
  await responseBody(await history(request("history", "GET", undefined, { cookie: foreign }), params({ slug: "orlik-husarska" })), 403);
  await h.db.update(reservation).set({ email: null }).where(eq(reservation.id, previous.reservationId));
  expect((await readHistory(operator)).reports[0].previous).not.toHaveProperty("email");
});
test("upload rejects forged types, files larger than 3 MiB, empty descriptions, and requests outside the business window", async () => {
  const { token, id } = await prepare();
  expect(await responseBody(await upload(token, id), 422)).toMatchObject({ error: "outside_access_window" });
  await setClock(new Date("2026-12-15T17:50:00Z"), h.db);
  expect(await responseBody(await upload(token, id, Buffer.from("<svg/>")), 422)).toMatchObject({ error: "invalid_photo" });
  expect(await responseBody(await upload(token, id, new Uint8Array(3 * 1024 * 1024 + 1)), 413)).toMatchObject({ error: "photo_too_large" });
  expect(await responseBody(await upload(token, id, image, "image/png", " "), 400)).toMatchObject({ error: "validation_failed" });
  await setClock(new Date("2026-12-15T19:05:00Z"), h.db);
  expect(await responseBody(await upload(token, id), 422)).toMatchObject({ error: "outside_access_window" });
  expect(await h.db.select().from(damageReport)).toHaveLength(0);
});
test("check-in is once per occurrence; a report is still possible afterwards and after the occurrence completes within the grace period", async () => {
  const { token, id, current } = await prepare();
  const confirm = () => checkIn(request("check-in", "POST"), params({ token, id }));
  expect(await responseBody(await confirm(), 422)).toMatchObject({ error: "outside_access_window" });
  await setClock(new Date("2026-12-15T17:50:00Z"), h.db);
  expect((await confirm()).status).toBe(204);
  expect(await responseBody(await confirm(), 409)).toMatchObject({ error: "already_checked_in" });
  await h.db.update(occurrence).set({ status: "completed" }).where(eq(occurrence.id, id));
  await h.db.update(reservation).set({ status: "completed" }).where(eq(reservation.id, current.reservationId));
  await setClock(new Date("2026-12-15T19:04:00Z"), h.db);
  await responseBody(await upload(token, id));
  await setClock(new Date("2026-12-15T19:05:00Z"), h.db);
  expect(await responseBody(await confirm(), 422)).toMatchObject({ error: "outside_access_window" });
});
test("cancelled, expired, foreign and invalid occurrences cannot submit a report or check-in", async () => {
  const { previous, token, id, current } = await prepare();
  await setClock(new Date("2026-12-15T18:00:00Z"), h.db);
  await responseBody(await checkIn(request("check-in", "POST"), params({ token: tokenOf(previous), id })), 404);
  await responseBody(await upload(token, "invalid"), 404);
  await responseBody(await upload("invalid", id), 404);
  for (const status of ["cancelled", "expired"] as const) {
    await h.db.update(reservation).set({ status }).where(eq(reservation.id, current.reservationId));
    expect(await responseBody(await upload(token, id), 409)).toMatchObject({ error: "wrong_status" });
  }
});
test("multipart body is bounded even when Content-Length is absent", async () => {
  const { token, id } = await prepare();
  const response = await upload(token, id, new Uint8Array(3 * 1024 * 1024 + 100_000));
  expect(await responseBody(response, 413)).toMatchObject({ error: "photo_too_large" });
});
