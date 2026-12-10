import { expect, test } from "vitest";
import { setClock } from "@/src/core/clock";
import { SettingsResponseSchema, SeriesPreviewResponseSchema, ManageViewSchema, UpdateSettingResponseSchema } from "@/src/contracts/api";
import { GET as settings } from "@/app/api/v1/panel/facilities/[id]/settings/route";
import { PUT as updateSetting } from "@/app/api/v1/panel/facilities/[id]/settings/[key]/route";
import { POST as rebook } from "@/app/api/v1/manage/[token]/occurrences/[id]/rebook/route";
import { POST as preview } from "@/app/api/v1/facilities/[slug]/series-preview/route";
import { httpSetup, keypad, locks, loginHttp, manageHttp, params, payHttp, request, reserveHttp, responseBody, singleInput, tokenOf } from "./helpers";

const fixture = httpSetup();
const { db } = fixture;

test("H-S3: director adds open day, one paid booking conflicts and can move to a live proposal", async () => {
  const held = await reserveHttp(singleInput({ facilitySlug: "sala-husarska", start: "2026-12-19T09:00:00Z" }));
  await payHttp(db, held.paymentUrl);
  const cookie = await loginHttp(fixture.seed.users.sp31);
  const id = fixture.seed.facilities["sala-husarska"];
  const current = SettingsResponseSchema.parse(await responseBody(await settings(request(`panel/facilities/${id}/settings`, "GET", undefined, { cookie }), params({ id }))));
  const block = current.items.find((item) => item.key === "blokady_szkoly")!;
  const saved = UpdateSettingResponseSchema.parse(await responseBody(await updateSetting(request(`panel/facilities/${id}/settings/blokady_szkoly`, "PUT", {
    value: [...block.value as unknown[], { from: "2026-12-19T09:00", to: "2026-12-19T14:00", note_public: "Dzień otwarty" }],
    expectedVersion: block.version,
  }, { cookie }), params({ id, key: "blokady_szkoly" }))));
  expect(saved.conflicts).toBe(1);
  const token = tokenOf(held);
  const conflicted = await manageHttp(token);
  expect(conflicted.occurrences[0].status).toBe("conflicted");
  const proposals = conflicted.occurrences[0].conflict!.proposals;
  expect(proposals).toHaveLength(3);
  for (const proposal of proposals) expect(proposal.start < "2026-12-19T13:00:00Z" && proposal.end > "2026-12-19T08:00:00Z").toBe(false);
  const occurrenceId = conflicted.occurrences[0].id;
  const changed = ManageViewSchema.parse(await responseBody(await rebook(request(`manage/${token}/occurrences/${occurrenceId}/rebook`, "POST", { start: proposals[0].start }), params({ token, id: occurrenceId }))));
  expect(changed.occurrences.find((item) => item.id === occurrenceId)?.status).toBe("rebooked");
  expect(changed.occurrences.find((item) => item.status === "active")?.start).toBe(proposals[0].start);
  expect(changed.ticket?.windows).toHaveLength(1);
});

test("H-S4: Tue/Thu series has ten free and four explained dates; the PIN only works on booked days", async () => {
  const input = { weekdays: [2, 4], timeFrom: "18:00", slots: 1, dateFrom: "2026-12-15", dateTo: "2027-01-28" };
  const series = SeriesPreviewResponseSchema.parse(await responseBody(await preview(request("facilities/sala-husarska/series-preview", "POST", input), params({ slug: "sala-husarska" }))));
  expect(series.occurrences).toHaveLength(14);
  expect(series.freeCount).toBe(10);
  const blocked = series.occurrences.filter((item) => item.state !== "free");
  expect(blocked).toHaveLength(4);
  expect(blocked.every((item) => !!item.note)).toBe(true);
  expect(blocked.filter((item) => item.state === "school")).toHaveLength(2);
  expect(blocked.filter((item) => item.state === "maintenance")).toHaveLength(2);
  const held = await reserveHttp({ ...input, type: "recurring", facilitySlug: "sala-husarska",
    expectedStarts: series.occurrences.filter((item) => item.state === "free").map((item) => item.start),
    email: "club@example.test", termsAccepted: true });
  expect(held.occurrences).toHaveLength(10);
  expect(held.amount).toBe(series.totalAmount);
  await payHttp(db, held.paymentUrl);
  const view = await manageHttp(tokenOf(held));
  expect(view.ticket?.windows).toHaveLength(10);
  await setClock(new Date("2026-12-15T17:00:00Z"), db);
  const entryLocks = await locks(db, "sala-husarska");
  expect(entryLocks).toHaveLength(3);
  for (const device of entryLocks) expect(await keypad(db, device.id, view.ticket!.pin)).toEqual({ result: "opened" });
  await setClock(new Date("2026-12-16T17:00:00Z"), db);
  for (const device of entryLocks) expect(await keypad(db, device.id, view.ticket!.pin)).toMatchObject({ result: "rejected" });
});
