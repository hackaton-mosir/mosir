import { expect, test } from "vitest";
import { GET as reports } from "@/app/api/v1/panel/reports/route";
import { MonthlyReportResponseSchema } from "@/src/contracts/api/panel";
import { httpSetup, loginHttp, request, responseBody } from "./helpers";
import { seedNovemberHistory } from "@/src/db/seed/history";

const fixture = httpSetup();

test("reports and CSV require staff authentication, validate month and never accept a client school scope", async () => {
  for (const suffix of ["", "?month=2026-11&format=csv"]) {
    expect(await responseBody(await reports(request(`panel/reports${suffix}`)), 401)).toMatchObject({ error: "unauthorized" });
  }
  const cookie = await loginHttp(fixture.seed.users.operator);
  for (const query of ["month=2026-13", "month=2026-11-01", "month=2026-11&schoolId=x", "format=html"]) {
    expect(await responseBody(await reports(request(`panel/reports?${query}`, "GET", undefined, { cookie })), 400))
      .toMatchObject({ error: "validation_failed" });
  }
});

test("operator JSON and CSV agree; directors see only their own facilities and scoped totals", async () => {
  await seedNovemberHistory(fixture.db);
  const operator = await loginHttp(fixture.seed.users.operator);
  const result = await reports(request("panel/reports", "GET", undefined, { cookie: operator }));
  expect(result.headers.get("cache-control")).toBe("no-store");
  const report = MonthlyReportResponseSchema.parse(await responseBody(result));
  expect(report.month).toBe("2026-11");
  expect(report.facilities).toHaveLength(4);
  expect(report.totals.revenueGrosze).toBe(5648750);
  expect(report.totals.operatingCostGrosze).toBe(1354732);
  expect(report.totals.resultGrosze).toBe(4294018);
  const csvResponse = await reports(request("panel/reports?month=2026-11&format=csv", "GET", undefined, { cookie: operator }));
  expect(csvResponse.status).toBe(200);
  expect(csvResponse.headers.get("content-type")).toBe("text/csv; charset=utf-8");
  expect(csvResponse.headers.get("content-disposition")).toContain("raport-pilotazu-2026-11.csv");
  const csv = await csvResponse.text();
  expect(csv).toContain('"552,00";"1062,00";"51,98";"56487,50"');
  expect(csv).toContain('"13547,32";"12,76";"24,54";"42940,18"');
  expect(csv).not.toMatch(/@|email|pin|token/i);
  const director = await loginHttp(fixture.seed.users.sp31);
  const own = MonthlyReportResponseSchema.parse(await responseBody(await reports(request("panel/reports?month=2026-11", "GET", undefined, { cookie: director }))));
  expect(own.facilities.map(row => row.slug)).toEqual(["orlik-husarska", "sala-husarska"]);
  expect(own.totals.bookedHours).toBe(261.5);
  expect(own.baseline?.bookedHours).toBe(130);
  const ownCsv = await (await reports(request("panel/reports?format=csv", "GET", undefined, { cookie: director }))).text();
  expect(ownCsv).toContain('"261,50"');
  expect(ownCsv).not.toMatch(/Basen|Kraśnicka|IX LO/);
});
