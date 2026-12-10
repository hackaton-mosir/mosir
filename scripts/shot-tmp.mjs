import { chromium } from "playwright";
const [,, base, out, width, ...paths] = process.argv;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: Number(width), height: 844 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 300)));
for (const p of paths) {
  await page.setViewportSize({ width: Number(width), height: 844 });
  await page.goto(base + p, { waitUntil: "networkidle" });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  if (overflow) console.log("H-OVERFLOW", p);
  if (Number(width) < 640) {
    const h = await page.evaluate(() => document.querySelector("[data-mk-variant] > div")?.scrollHeight ?? 844);
    await page.setViewportSize({ width: Number(width), height: Math.min(h, 4000) });
    await page.waitForTimeout(150);
  }
  const name = p.replace(/^\/+/, "").replaceAll("/", "_") || "root";
  await page.screenshot({ path: `${out}/${name}-${width}.png`, fullPage: true });
}
if (errors.length) console.log("ERRORS", [...new Set(errors)].join("\n"));
await browser.close();
