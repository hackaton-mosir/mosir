/**
 * Run against a running demo server: BASE_URL=http://localhost:3120 npm run test:e2e
 * First run: npx playwright install chromium
 * Uses current free slots in the fixed demo week (15–21 December 2026).
 * Creates one paid reservation per run; restart the demo server to reset its store.
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";

const baseURL = process.env.BASE_URL || "http://localhost:3000";
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 360, height: 844 }, reducedMotion: "reduce" });
const page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));

// Move using Tab only, including across page navigation and external form CTAs.
async function tabTo(page, target) {
  await target.waitFor({ state: "visible" });
  for (let attempt = 0; attempt < 160; attempt++) {
    if (await target.evaluate((element) => element === document.activeElement)) {
      const visibleFocus = await target.evaluate((element) => {
        const style = getComputedStyle(element);
        return element.matches(":focus-visible") &&
          ((style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== "none");
      });
      assert(visibleFocus, `Missing visible keyboard focus: ${await target.textContent()}`);
      return;
    }
    await page.keyboard.press("Tab");
  }
  throw new Error(`Could not reach ${await target.textContent()} using Tab`);
}
async function activate(page, target) {
  await tabTo(page, target);
  await page.keyboard.press("Enter");
}
async function contact(page) {
  await tabTo(page, page.getByLabel("E-mail", { exact: true }));
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("portal-e2e@example.com");
  await tabTo(page, page.getByRole("checkbox"));
  await page.keyboard.press("Space");
}

try {
  await page.goto(baseURL);
  await tabTo(page, page.getByRole("textbox", { name: "Szukaj", exact: true }));
  await page.keyboard.type("Husarska");
  await activate(page, page.getByRole("button", { name: "Szukaj wolnych terminów" }));
  await page.waitForURL("**/szukaj?**");
  await activate(page, page.locator('main a[href="/o/orlik-husarska"]').first());
  await page.waitForURL("**/o/orlik-husarska");

  // Find a genuinely free day, so the script can be rerun on a used demo store.
  const free = page.locator('button[aria-pressed="false"]').filter({ hasText: /zł/ }).first();
  for (let day = 0; day < 7 && !(await free.count()); day++) {
    const next = page.getByRole("button", { name: "Następny dzień" });
    if (await next.isDisabled()) break;
    await activate(page, next);
  }
  assert(await free.count(), "No free demo slots: restart the server or update the demo week");
  await activate(page, free);
  const reserve = page.getByRole("link", { name: /^Rezerwuj ·/ });
  const bookingURL = new URL(await reserve.getAttribute("href"), baseURL).href;
  await activate(page, reserve);
  await page.waitForURL("**/rezerwuj?**");

  // Validate server errors, field descriptions and focus before the successful form.
  const submit = page.getByRole("button", { name: /^Rezerwuj i zapłać/ });
  await activate(page, submit);
  const email = page.getByLabel("E-mail", { exact: true });
  await page.waitForFunction(() => document.querySelector('input[name="email"]')?.getAttribute("aria-invalid") === "true");
  await page.waitForFunction(() => document.querySelector('input[name="email"]') === document.activeElement);
  assert(await email.evaluate((element) => element.getAttribute("aria-describedby").split(" ").some((id) => document.getElementById(id)?.getAttribute("role") === "alert")));

  await page.keyboard.type("portal-e2e@example.com");
  await activate(page, submit);
  await page.waitForFunction(() => document.querySelector('[role="checkbox"][aria-invalid="true"]') === document.activeElement);
  assert(await page.getByRole("checkbox").evaluate((element) => document.getElementById(element.getAttribute("aria-describedby"))?.getAttribute("role") === "alert"));

  // A second visitor loads the same valid quote before the first visitor reserves it.
  const rivalContext = await browser.newContext({ viewport: { width: 360, height: 844 } });
  const rival = await rivalContext.newPage();
  rival.on("pageerror", (error) => errors.push(error.message));
  await rival.goto(bookingURL);
  await contact(rival);
  await contact(page);
  await activate(page, submit);
  await page.waitForURL("**/bramka/*");
  const token = new URL(page.url()).pathname.split("/").at(-1);

  // S2-lite: a stale second form must be rejected by the server, not just disabled by UI.
  const rejected = rival.waitForResponse(async (response) => response.request().headers()["next-action"] && (await response.text()).includes('"error":"slot_taken"'));
  await activate(rival, rival.getByRole("button", { name: /^Rezerwuj i zapłać/ }));
  await rejected;
  await rival.getByText("Ktoś był szybszy", { exact: true }).waitFor();
  await rivalContext.close();

  // The held page has a live countdown and no PIN before payment.
  await activate(page, page.getByRole("link", { name: "Nic nie rób — wróć bez płatności" }));
  await page.waitForURL(`**/r/${token}`);
  const timer = page.getByRole("timer");
  const countdown = await timer.textContent();
  assert.match(countdown, /^\d{2}:\d{2}$/);
  assert.notEqual(countdown, "00:00");
  assert.equal(await page.getByRole("img", { name: /^PIN:/ }).count(), 0);
  await page.waitForFunction((previous) => document.querySelector('[role="timer"]')?.textContent !== previous, countdown);
  await activate(page, page.getByRole("link", { name: /^Zapłać ·/ }));
  await page.waitForURL(`**/bramka/${token}`);
  await activate(page, page.getByRole("button", { name: "Zapłać", exact: true }));
  await page.waitForURL(`**/r/${token}`);
  await page.getByText("Opłacona", { exact: true }).waitFor();
  const pin = page.getByRole("img", { name: /^PIN:/ });
  await pin.waitFor();
  assert.match(await pin.getAttribute("aria-label"), /^PIN: (\d ){3}\d$/);
  await page.getByText(/^Działa \d{2}:\d{2}–\d{2}:\d{2}$/).waitFor();
  assert.equal(await page.locator('section[aria-labelledby="entry-title"] li').count(), 3);
  assert.deepEqual(errors, [], "Browser runtime errors");
  console.log("PASS S1: keyboard search → slot → validation → booking → payment → ticket with PIN");
  console.log("PASS S2-lite: competing stale submission returns slot_taken; held countdown ticks without PIN");
} finally {
  await browser.close();
}
