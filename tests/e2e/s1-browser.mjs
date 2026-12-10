// E-S1: pełna ścieżka mieszkańca w przeglądarce na 390 px, z płatnością w testowej bramce.
// Wymaga działającej aplikacji z DEV_MODULES=1 (npm run dev albo docker compose up):
//   BASE_URL=http://localhost:3000 node tests/e2e/s1-browser.mjs
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";

const base = process.env.BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const noOverflow = async () =>
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "poziomy scroll na 390 px");

try {
  const reset = await fetch(`${base}/api/v1/dev/reset`, { method: "POST" });
  assert.equal(reset.status, 200, "reset demo");

  await page.goto(`${base}/o/orlik-husarska`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "19:00" }).click();
  await page.getByRole("link", { name: /Rezerwuj ·/ }).click();
  await page.getByLabel("E-mail", { exact: true }).fill(`e2e-${randomUUID()}@example.com`);
  await page.getByRole("checkbox").check();
  await noOverflow();
  await page.getByRole("button", { name: /Rezerwuj i zapłać/ }).click();

  await page.waitForURL(/\/dev\/bramka\//);
  await page.getByRole("button", { name: /Zapłać/ }).click();
  await page.waitForURL(/\/r\//, { timeout: 15_000 });

  const pin = page.getByText(/^\d{3}\s?\d{3}$/).first();
  await pin.waitFor({ timeout: 15_000 });
  const pinText = (await pin.textContent())?.replace(/\s/g, "");
  assert.match(pinText ?? "", /^\d{6}$/, "PIN na bilecie");
  await noOverflow();
  assert.deepEqual(errors, [], "błędy strony");
  process.stdout.write(`E-S1 OK: ${page.url()} PIN ${pinText}\n`);
} catch (error) {
  await page.screenshot({ path: "e2e-s1-failure.png", fullPage: true });
  throw error;
} finally {
  await browser.close();
}
