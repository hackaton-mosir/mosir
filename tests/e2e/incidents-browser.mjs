// E-S5: resets a local demo, checks in and reports a damage at 390 px.
// BASE_URL=http://localhost:3000 node tests/e2e/incidents-browser.mjs
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const base = process.env.BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await context.newPage();
const errors = [];
page.on("pageerror", error => errors.push(error.message));
const noOverflow = async () => assert.equal(
  await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "horizontal overflow at 390 px",
);
try {
  assert.equal((await page.request.post(`${base}/api/v1/dev/reset`)).status(), 200);
  const mailbox = await (await page.request.get(`${base}/api/v1/dev/mailbox`)).json();
  const ticket = mailbox.messages.find(message => message.to === "pilkarze.husarska@example.com");
  assert.ok(ticket, "seeded S5 ticket");
  const managePath = ticket.body.match(/\/r\/[A-Za-z0-9_-]{43}/)?.[0];
  assert.ok(managePath, "manage capability in ticket");
  await page.goto(`${base}/dev`);
  await page.getByRole("button", { name: "S5 · wtorek 20:00", exact: true }).click();
  await page.getByText(/Zegar: .* → 20:00/).waitFor();
  await page.goto(`${base}${managePath}`);
  await page.getByRole("button", { name: "Potwierdzam stan obiektu", exact: true }).click();
  await page.getByText("Stan obiektu potwierdzony.", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Zgłaszam szkodę", exact: true }).click();
  await page.getByLabel("Co jest uszkodzone?").fill("Rozdarta siatka w bramce — test S5");
  await page.getByLabel("Zdjęcie szkody", { exact: true }).setInputFiles(fileURLToPath(new URL("../fixtures/torn-net.png", import.meta.url)));
  await noOverflow();
  await page.getByRole("button", { name: "Wyślij zgłoszenie ze zdjęciem", exact: true }).click();
  await page.getByText("Twoje zgłoszenie", { exact: true }).waitFor();
  const ownImage = page.getByRole("img", { name: "Zdjęcie zgłoszonej szkody", exact: true });
  await ownImage.evaluate(img => img.decode());
  await noOverflow();
  const incidentState = await (await page.request.get(`${base}/api/v1/manage/${managePath.split("/").at(-1)}/incidents`)).json();
  const reportId = incidentState.occurrences[0].reports[0].id;
  assert.equal((await page.request.get(`${base}/api/v1/dispatch/incidents/${reportId}/photo`)).status(), 401);
  assert.equal((await page.request.post(`${base}/api/v1/panel/session`, { data: { userId: "00000000-0000-4000-8000-000000000010" } })).status(), 200);
  await page.goto(`${base}/dyspozytor`);
  await page.getByRole("heading", { name: "Zgłoszona szkoda", exact: true }).waitFor();
  const card = page.locator('[data-slot="card"]').filter({ has: page.getByRole("link", { name: "Orlik przy ul. Husarskiej", exact: true }) });
  await card.locator("summary").filter({ hasText: "Historia szkód" }).click();
  await card.getByText("Rozdarta siatka w bramce — test S5", { exact: true }).waitFor();
  await card.getByText("Kontakt: grupa.sasiedzka@example.com", { exact: true }).waitFor();
  await card.getByRole("img", { name: "Zdjęcie zgłoszonej szkody", exact: true }).evaluate(img => img.decode());
  await noOverflow();
  const [photoTab] = await Promise.all([
    context.waitForEvent("page"), card.getByRole("link", { name: "Powiększ zdjęcie szkody", exact: true }).click(),
  ]);
  await photoTab.waitForLoadState();
  assert.ok(photoTab.url().endsWith(`/api/v1/dispatch/incidents/${reportId}/photo`));
  await photoTab.close();
  assert.deepEqual(errors, [], "page errors");
  process.stdout.write("E-S5 OK: check-in, upload, own thumbnail, protected staff history and photo, 390 px\n");
} finally {
  await context.close();
  await browser.close();
}
