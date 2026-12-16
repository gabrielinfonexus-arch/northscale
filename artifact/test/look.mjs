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
const accounts = JSON.parse(readFileSync(join(here, "fixtures.json"), "utf8"));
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
