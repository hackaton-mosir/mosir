import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "vitest";
import { httpSetup, loginHttp, params, request } from "./helpers";

type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;
const root = resolve("app/api/v1");
// Discover the real route exports. New facility routes/methods automatically enter this test.
const cases: { template: string; method: string; handler: Handler }[] = [];
for (const file of readdirSync(root, { recursive: true }).map((file) => String(file).replaceAll("\\", "/")).filter((file) => file.endsWith("/route.ts")
  && (file.includes("/facilities/[") || /^panel\/reservations\/\[id\]\/cancel\//.test(file) || /^dispatch\/incidents\/\[id\]\/photo\//.test(file)))) {
  const routeExports = await import(pathToFileURL(resolve(root, file)).href);
  for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"]) {
    if (typeof routeExports[method] === "function") cases.push({ template: file.replace(/\/route\.ts$/, ""), method, handler: routeExports[method] });
  }
}
const fixture = httpSetup();
const mutationBodies: Record<string, unknown> = {
  "PATCH panel/onboarding/facilities/[id]": { disabled: true },
  "PUT panel/facilities/[id]/settings/[key]": { value: [], expectedVersion: 0 },
  "POST panel/facilities/[id]/plan/validate": { yaml: "" },
  "POST panel/facilities/[id]/plan/publish": { yaml: "", expectedVersion: 1 },
  "POST panel/facilities/[id]/plan/flow": { yaml: "" },
  "PUT panel/facilities/[id]/secrets/[name]": { value: "x" },
  "DELETE panel/facilities/[id]/secrets/[name]": undefined,
  "POST panel/facilities/[id]/webhooks/[name]/test": { yaml: "" },
  "POST dispatch/facilities/[slug]/service-codes": { accessPointId: "00000000-0000-4000-8000-000000000001", reason: "Test" },
  "POST panel/reservations/[id]/cancel": { reason: "Test" },
};
test("discovers staff facility endpoints", () => { expect(cases.length).toBeGreaterThanOrEqual(9); });
test.each(cases)("school SP 31 cannot access IX LO: $method $template", async ({ template, method, handler }) => {
  const cookie = await loginHttp(fixture.seed.users.sp31);
  const id = fixture.seed.facilities["sala-rury"], slug = "sala-rury";
  let entityId = id;
  // Indirect facility routes must be checked against an existing foreign entity too.
  if (template === "panel/reservations/[id]/cancel" || template === "dispatch/incidents/[id]/photo") {
    const { reserveHttp, singleInput, payHttp, tokenOf, responseBody } = await import("./helpers");
    const held = await reserveHttp(singleInput({ facilitySlug: slug, start: "2026-12-15T17:00:00Z" }));
    entityId = held.reservationId;
    if (template.includes("incidents")) {
      const { setClock } = await import("@/src/core/clock");
      const { POST: report } = await import("@/app/api/v1/manage/[token]/occurrences/[id]/damage/route");
      const { readFileSync } = await import("node:fs");
      await payHttp(fixture.db, held.paymentUrl);
      await setClock(new Date("2026-12-15T17:00:00Z"), fixture.db);
      const data = new FormData();
      data.set("description", "Test szkody");
      data.set("photo", new Blob([new Uint8Array(readFileSync(resolve("tests/fixtures/torn-net.png")))], { type: "image/png" }), "photo.png");
      const token = tokenOf(held), occurrenceId = held.occurrences[0].id;
      const reported = await responseBody(await report(new Request(`http://localhost:3000/api/v1/manage/${token}/occurrences/${occurrenceId}/damage`, {
        method: "POST", body: data,
      }), params({ token, id: occurrenceId }))) as { reportId: string };
      entityId = reported.reportId;
    }
  }
  const variables = { id: entityId, slug, key: "blokady_szkoly", name: "token" };
  const path = template.replace(/\[([^\]]+)\]/g, (_, key: keyof typeof variables) => variables[key]);
  const query = template.endsWith("/reservations") ? "?from=2026-12-15&to=2026-12-22" : "";
  const caseKey = `${method} ${template}`;
  if (method !== "GET") expect(Object.hasOwn(mutationBodies, caseKey), `Dodaj poprawne dane wejściowe nowej trasy: ${caseKey}`).toBe(true);
  const response = await handler(request(path + query, method, mutationBodies[caseKey], { cookie }), params(variables));
  expect(response.status, `${caseKey}: ${await response.text()}`).toBe(403);
});
