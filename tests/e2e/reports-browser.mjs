// E-S9: seeded app with DEV_MODULES=1; this test reads reports without resetting the database.
// BASE_URL=http://localhost:3000 node tests/e2e/reports-browser.mjs
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
const page = await context.newPage();
const errors = [];
page.on("pageerror", error => errors.push(error.message));
const noOverflow = async () => assert.equal(
  await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "horizontal overflow at 390 px",
);
const login = async (id) => {
  const response = await page.request.post(`${base}/api/v1/panel/session`, { data: { userId: id } });
  assert.equal(response.status(), 200, "staff login");
};

try {
  await login("00000000-0000-4000-8000-000000000010");
  await page.goto(`${base}/panel/raport`);
  await page.getByRole("heading", { name: "Wyniki według obiektu" }).waitFor();
  assert.equal(await page.getByRole("img").count(), 4, "operator sees four sellable facility charts");
  await noOverflow();
  const [download] = await Promise.all([
    page.waitForEvent("download"), page.getByRole("link", { name: "Pobierz CSV" }).click(),
  ]);
  assert.equal(download.suggestedFilename(), "raport-pilotazu-2026-11.csv");
  assert.equal(await download.failure(), null);
  const csv = await page.request.get(`${base}/api/v1/panel/reports?month=2026-11&format=csv`);
  assert.equal(csv.status(), 200);
  assert.ok((await csv.text()).includes('"56487,50"'), "CSV revenue agrees with seeded history");

  await page.getByLabel("Miesiąc raportu").fill("2026-10");
  await page.getByRole("button", { name: "Pokaż raport" }).click();
  await page.getByText("Brak zakończonych, opłaconych rezerwacji w tym miesiącu.").waitFor();
  await noOverflow();
  await page.getByLabel("Miesiąc raportu").fill("2026-11");
  await page.getByRole("button", { name: "Pokaż raport" }).click();
  await page.getByRole("link", { name: "Pobierz CSV" }).waitFor();

  await login("00000000-0000-4000-8000-000000000011");
  await page.reload();
  await page.getByRole("heading", { name: "Wyniki według obiektu" }).waitFor();
  assert.equal(await page.getByRole("img").count(), 2, "director only sees their school's facilities");
  await noOverflow();
  assert.deepEqual(errors, [], "page errors");
  process.stdout.write("E-S9 OK: 390 px, month selector, CSV download, operator and school scope\n");
} finally {
  await context.close();
  await browser.close();
}
