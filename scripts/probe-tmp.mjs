import { chromium } from "playwright";
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 360, height: 844 } });
await p.goto("http://localhost:3123/makiety/ride/ogloszenie", { waitUntil: "networkidle" });
const r = await p.evaluate(() => { const el=[...document.querySelectorAll('[data-slot=button]')].find(e=>e.textContent.includes('Rezerwuj')); const cs=getComputedStyle(el); return {cls: el.className, bg: cs.backgroundColor, color: cs.color, vars: getComputedStyle(el).getPropertyValue('--primary')}; });
console.log(r); await b.close();
