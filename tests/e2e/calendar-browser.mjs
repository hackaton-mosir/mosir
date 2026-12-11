// Staff calendar: resets the local demo, the SP 31 director marks a school range and saves it,
// the week view shows hours, the operator sees a read-only calendar. Resets the demo again at the end.
// BASE_URL=http://localhost:3000 node tests/e2e/calendar-browser.mjs
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.BASE_URL ?? "http://localhost:3000";
const DIRECTOR = "00000000-0000-4000-8000-000000000011";
const OPERATOR = "00000000-0000-4000-8000-000000000010";
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
const login = async (userId) => {
  assert.equal((await page.request.post(`${base}/api/v1/panel/session`, { data: { userId } })).status(), 200, "staff login");
};
const calendar = `${base}/panel/obiekty/sala-husarska/grafiki`;
const schoolBlocks = async () => {
  const body = await (await page.request.get(`${base}/api/v1/panel/facilities/sala-husarska/settings`)).json();
  return body.items.find((item) => item.key === body.calendar.keys.schoolBlocks[0]).value;
};

try {
  assert.equal((await page.request.post(`${base}/api/v1/dev/reset`)).status(), 200);
  await login(DIRECTOR);
  await page.goto(calendar);
  await page.getByRole("heading", { name: "Zaznaczenie" }).waitFor();

  // Seeded state: Christmas break is a school day off, 17.12 has a school event after lessons.
  assert.match(await page.getByRole("button", { name: /^23 grudnia:/ }).getAttribute("aria-label"), /Dzień wolny od lekcji/);
  assert.match(await page.getByRole("button", { name: /^17 grudnia:/ }).getAttribute("aria-label"), /Szkoła 17:00–20:00/);

  await page.getByRole("button", { name: /^18 stycznia:/ }).click();
  await page.getByRole("button", { name: /^22 stycznia:/ }).click();
  await page.getByRole("radio", { name: "Zajęte przez szkołę" }).check();
  await page.getByPlaceholder("np. Zawody szkolne").fill("Zawody powiatowe");
  await page.getByRole("button", { name: "Zastosuj do 5 dni" }).click();
  await page.getByText("Zmieniono 5 dni").waitFor();
  assert.match(await page.getByRole("button", { name: /^20 stycznia:/ }).getAttribute("aria-label"), /Szkoła — cały dzień/);
  await page.getByRole("button", { name: "Zapisz" }).click();
  await page.getByText(/Kalendarz zapisany/).waitFor();
  await page.getByText("Zmieniono 5 dni").waitFor({ state: "detached" });
  assert.ok(
    (await schoolBlocks()).some((b) => b.from === "2027-01-18T00:00" && b.to === "2027-01-23T00:00" && b.note_public === "Zawody powiatowe"),
    "range stored as one school block",
  );

  // Week drill-down shows hours of the seeded event and keeps the week in the URL.
  await page.getByRole("button", { name: /^17 grudnia:/ }).dblclick();
  await page.getByRole("button", { name: "Rok szkolny" }).waitFor();
  assert.match(page.url(), /tydzien=2026-12-14/);
  await page.getByText("Jasełka szkolne").first().waitFor();
  await page.getByRole("button", { name: "Rok szkolny" }).click();
  await page.getByRole("heading", { name: "Zaznaczenie" }).waitFor();

  // School manages maintenance; the operator only reads.
  assert.equal(await page.getByRole("radio", { name: "Przerwa techniczna" }).count(), 1);
  await page.goto(`${base}/panel/obiekty/sala-husarska/plan`);
  await page.getByLabel("Plan obiektu w YAML").waitFor();
  assert.equal(await page.getByLabel("Plan obiektu w YAML").isEditable(), true);
  assert.equal(await page.getByRole("button", { name: "Opublikuj", exact: true }).count(), 1);
  await login(OPERATOR);
  await page.goto(calendar);
  await page.getByText("Ustawienia ustala szkoła. Podgląd kalendarza tylko do odczytu.").waitFor();
  assert.equal(await page.getByRole("radio", { name: "Dzień wolny od lekcji" }).count(), 0);
  assert.equal(await page.getByRole("radio", { name: "Przerwa techniczna" }).count(), 0);
  assert.equal(await page.getByRole("button", { name: "Zapisz", exact: true }).count(), 0);
  await page.goto(`${base}/panel/obiekty/sala-husarska/ustawienia`);
  await page.getByText("Ustawienia ustala szkoła. Podgląd tylko do odczytu.").first().waitFor();
  assert.equal(await page.getByRole("button", { name: "Zapisz zmiany" }).count(), 0);
  assert.equal(await page.locator("fieldset:not(:disabled)").count(), 0);
  await page.goto(`${base}/panel/obiekty/sala-husarska/plan`);
  await page.getByLabel("Plan obiektu w YAML").waitFor();
  assert.equal(await page.getByLabel("Plan obiektu w YAML").isEditable(), false);
  assert.equal(await page.getByRole("button", { name: "Sprawdź", exact: true }).isDisabled(), true);
  assert.equal(await page.getByRole("button", { name: "Opublikuj", exact: true }).count(), 0);
  assert.deepEqual(errors, []);
  process.stdout.write("Calendar and settings ownership OK: school edits, operator reads\n");
} finally {
  await page.request.post(`${base}/api/v1/dev/reset`).catch(() => undefined);
  await browser.close();
}
