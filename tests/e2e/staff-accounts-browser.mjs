// Seeded DEV_MODULES=1 app. Creates one uniquely named account; does not reset demo.
// BASE_URL=http://localhost:3000 node tests/e2e/staff-accounts-browser.mjs
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";

const base = process.env.BASE_URL ?? "http://localhost:3000";
const email = `staff-e2e-${randomUUID()}@example.test`, password = "moje-haslo-do-testow-e2e";
const browser = await chromium.launch({ headless: true });
const operator = await browser.newContext({ viewport: { width: 390, height: 844 } });
const resident = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await operator.newPage(), invited = await resident.newPage();
const errors = [];
for (const tab of [page, invited]) { tab.setDefaultTimeout(15000); tab.on("pageerror", error => errors.push(error.message)); }
const noOverflow = async tab => assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "horizontal overflow at 390 px");
try {
  await page.goto(`${base}/panel/logowanie`);
  await page.getByLabel("E-mail", { exact: true }).fill("operator@example.com");
  await page.getByLabel("Hasło", { exact: true }).fill(process.env.DEMO_STAFF_PASSWORD ?? "sport-po-dzwonku-demo");
  await page.getByRole("button", { name: "Zaloguj się", exact: true }).click();
  await page.waitForURL(`${base}/panel`);
  await page.getByRole("link", { name: "Konta personelu", exact: true }).click();
  await page.getByText("Zaproś pracownika", { exact: true }).waitFor();
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByLabel("Imię i nazwisko / nazwa").fill("Administrator E2E");
  await page.locator("#invite-school").click();
  await page.getByRole("option", { name: "Szkoła Podstawowa nr 31", exact: true }).click();
  await page.getByRole("button", { name: "Wyślij zaproszenie", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Zaproszenie wysłane." }).waitFor();
  await noOverflow(page);
  await page.goto(`${base}/dev/poczta`);
  await page.getByRole("button").filter({ hasText: email }).click();
  const link = page.locator('a[href*="/panel/haslo/"]');
  await link.waitFor();
  const url = await link.getAttribute("href");
  assert.ok(url?.startsWith(`${base}/panel/haslo/`), "mail links to the configured app URL");
  await invited.goto(url);
  await invited.getByRole("heading", { name: "Ustaw hasło do panelu" }).waitFor();
  await invited.getByLabel("Nowe hasło", { exact: true }).fill(password);
  await invited.getByLabel("Powtórz hasło", { exact: true }).fill(password);
  await invited.getByRole("button", { name: "Ustaw hasło i zaloguj" }).click();
  await invited.waitForURL(`${base}/panel`);
  await invited.getByRole("heading", { name: "Obiekty", exact: true }).waitFor();
  const response = await invited.request.get(`${base}/api/v1/panel/facilities`);
  const facilities = (await response.json()).items;
  assert.equal(facilities.length, 2);
  assert.ok(facilities.every(item => item.schoolName === "Szkoła Podstawowa nr 31"));
  assert.equal(await invited.getByRole("link", { name: "Konta personelu", exact: true }).count(), 0);
  assert.equal((await invited.request.get(`${base}/api/v1/panel/staff`)).status(), 403);
  await noOverflow(invited);
  await invited.getByRole("button", { name: "Wyloguj", exact: true }).click();
  await invited.waitForURL(/\/panel\/logowanie/);
  await invited.goto(`${base}/panel`);
  await invited.waitForURL(/\/panel\/logowanie/);
  await invited.getByRole("link", { name: "Nie pamiętasz hasła?" }).click();
  await invited.getByRole("heading", { name: "Nie pamiętasz hasła?" }).waitFor();
  await invited.locator("#reset-email").fill(email);
  await invited.getByRole("button", { name: "Wyślij link", exact: true }).click();
  await invited.getByRole("status").filter({ hasText: "Jeśli konto jest aktywne" }).waitFor();
  await noOverflow(invited);
  assert.deepEqual(errors, [], "page errors");
  process.stdout.write("Staff accounts E2E OK: invite UI, dev mailbox, public password setup, school scope, logout and reset form at 390 px\n");
} finally { await operator.close(); await resident.close(); await browser.close(); }
