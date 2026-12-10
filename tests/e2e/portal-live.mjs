// Run against an isolated, seeded mosir_g dev server: PORTAL_BASE_URL=http://localhost:3100 node tests/e2e/portal-live.mjs
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { chromium } from "playwright";
const base = process.env.PORTAL_BASE_URL ?? "http://localhost:3100";
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? "postgres://mosir:mosir@localhost:5433/mosir_g" });
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on("pageerror", e => errors.push(e.message));
const overflow = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "390px overflow");
try {
  await page.goto(`${base}/`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Czego szukasz?" }).waitFor(); await overflow();
  await page.goto(`${base}/o/orlik-husarska`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "19:00" }).click();
  await page.getByRole("link", { name: /Rezerwuj ·/ }).click();
  await page.getByLabel("E-mail", { exact: true }).fill(`browser-${randomUUID()}@example.test`);
  await page.getByRole("checkbox").check();
  assert.match(await page.locator('input[name="idempotencyKey"]').inputValue(), /^[0-9a-f-]{36}$/);
  await overflow();
  await page.getByRole("button", { name: /Rezerwuj i zapłać/ }).click();
  await page.waitForURL(/\/dev\/bramka\//);
  await page.getByRole("heading").first().waitFor(); await overflow();
  const sessionId = new URL(page.url()).pathname.split("/").at(-1);
  // The actual payment callback is tested by the orchestrator after the HTTP route merges.
  process.stdout.write(JSON.stringify({ gatewayUrl: page.url(), sessionId, errors }) + "\n");
  const { rows } = await pool.query("select return_url from mock_gateway_session where id = $1", [sessionId]);
  await page.goto(`${base}${rows[0].return_url}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Czeka na płatność" }).waitFor();
  assert.match(await page.getByRole("timer").innerText(), /^1[34]:[0-5][0-9]$/);
  await overflow();
  const advanced = await fetch(`${base}/api/v1/dev/clock/advance`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ minutes: 16 }) });
  assert.equal(advanced.ok, true, await advanced.text());
  await page.getByRole("heading", { name: "Termin wrócił do puli" }).waitFor({ timeout: 15000 });
  assert.equal(await page.getByRole("timer").count(), 0);
  assert.equal(await page.locator('a[href*="/rezerwuj?start="]').count(), 3);
  await overflow();
  assert.deepEqual(errors, []);
  await page.goto(`${base}/o/sala-husarska`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Co tydzień", exact: true }).click();
  await page.getByRole("button", { name: "Sprawdź terminy" }).click();
  await page.getByText("10 wolnych terminów", { exact: false }).waitFor();
  await page.getByText("Jasełka szkolne", { exact: false }).waitFor();
  await overflow();
  process.stdout.write("S1 listing → booking → gateway, held countdown, S2 expiry after +16 minutes, and S4 preview passed at 390px\n");
} finally { await browser.close(); await pool.end(); }
