// Local smoke test with the mock runtime: node artifact/test/look.mjs [hash...]
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, "..", "dist", "index.html"), "utf8");
const mock = readFileSync(join(here, "mock.js"), "utf8");
const out = process.env.OUT || "/tmp/claude-0/s/741186550084/scratchpad";
const accounts = [
  { id: "3865079910300378", display: "Lone Pouches", metaName: "Lone Products 2", type: "ecommerce", client: "Copper Rock", domain: "lonepouches.com", order: 1, targets: { roasBreakeven: 2.22, roasTarget: 3, cppTarget: 20 } },
  { id: "1383239405271734", display: "MitchellBrands", metaName: "Mitchellbrands.com", type: "ecommerce", client: "Mitchell", domain: "mitchellbrands.com", order: 2, targets: { cpaBreakeven: 22.95, cacLtv: 48.95, roasBreakeven: 3.06, aovModel: 70.14 } },
  { id: "517593923689748", display: "Bradford Builds", metaName: "Bradford Custom Homes & Remodeling", type: "leadgen", client: "Copper Rock", domain: "bradfordbuilds.com", order: 3, targets: { cplTarget: 500, volume: { min: 2, max: 3, period: "week" } } },
  { id: "1539646940803815", display: "Brian Schmidt Builders", metaName: "Brian Schmidt Builder Ads", type: "leadgen", client: "Copper Rock", order: 4, targets: { cplTarget: 500 }, mcp: false },
  { id: "1745660179907250", display: "Landon Bradley", metaName: "Landon Bradley", type: "leadgen", client: "Copper Rock", order: 5, targets: { cplTarget: 500 }, q: false },
];
const seed = `window.__MOCK_ACCOUNTS=${JSON.stringify(accounts)};window.__MOCK_ECOM=["3865079910300378","1383239405271734"];`;
const hashes = process.argv.slice(2).length ? process.argv.slice(2) : ["visao-geral", "conta-lone-pouches", "conta-bradford-builds", "targets", "sync-status", "help"];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
page.on("pageerror", (e) => errors.push("uncaught: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.addInitScript({ content: seed + mock + `;setTimeout(()=>{for(const a of window.__MOCK_ACCOUNTS){const {mcp,q,...doc}=a;window.__mockStore.set('data/users/u_test/accounts/items/'+a.id,doc)}},0);` });
await page.route("https://fonts.googleapis.com/**", (r) => r.abort());
await page.route("http://local.test/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: html }));
await page.goto("http://local.test/", { waitUntil: "load" });
for (const hsh of hashes) {
  await page.evaluate((x) => { location.hash = x; }, hsh);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/look-${hsh}.png`, fullPage: true });
  console.log("shot", hsh);
}
if (process.env.MOBILE) {
  await page.setViewportSize({ width: 400, height: 860 });
  for (const hsh of ["visao-geral", "conta-lone-pouches"]) {
    await page.evaluate((x) => { location.hash = x; }, hsh);
    await page.waitForTimeout(1000);
    await page.screenshot({ path: `${out}/look-m-${hsh}.png`, fullPage: true });
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    console.log("mobile", hsh, "scrollWidth", sw);
  }
}
console.log("errors:", errors.length ? errors.join("\n") : "none");
await browser.close();
