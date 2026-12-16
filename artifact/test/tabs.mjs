// Click through every Data tab (with one account picked) and the other views; report page errors.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const html = readFileSync(new URL("../dist/index.html", import.meta.url), "utf8");
const mock = readFileSync(new URL("./mock.js", import.meta.url), "utf8");
const accounts = JSON.parse(readFileSync(new URL("./fixtures.json", import.meta.url), "utf8"));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push("uncaught: " + e.message));
page.on("console", (m) => { if (m.type() === "error" && !/ERR_FAILED/.test(m.text())) errors.push(m.text()); });
await page.addInitScript({ content: `window.__MOCK_ACCOUNTS=${JSON.stringify(accounts)};window.__MOCK_ECOM=["3865079910300378","1383239405271734"];` + mock + `;setTimeout(()=>{for(const a of window.__MOCK_ACCOUNTS){const {mcp,q,...doc}=a;window.__mockStore.set('data/users/u_test/accounts/items/'+a.id,doc)}},0);` });
await page.route("https://fonts.googleapis.com/**", (r) => r.abort());
await page.route("http://local.test/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: html }));
await page.goto("http://local.test/#data");
await page.waitForTimeout(1500);
// pick Lone Pouches
await page.click("#c-acc"); await page.waitForTimeout(200);
await page.click('#pop [data-acc="3865079910300378"]'); await page.waitForTimeout(500);
for (const t of ["core","campaigns","adsets","ads","creatives","age","gender","placements","countries","audience","hour","dow","landing"]) {
  await page.click(`[data-tab="${t}"]`); await page.waitForTimeout(700);
  const txt = await page.locator("#dt-body").innerText();
  console.log(t.padEnd(10), txt.replace(/\s+/g, " ").slice(0, 90));
}
for (const g of ["week","month","year"]) { await page.click(`[data-tab="core"]`); await page.click(`[data-gran="${g}"]`); await page.waitForTimeout(400); }
await page.screenshot({ path: "/tmp/claude-0/s/741186550084/scratchpad/tabs-core-year.png" });
// notes: open new note modal from chart-notes
await page.evaluate(() => { location.hash = "chart-notes"; }); await page.waitForTimeout(500);
await page.click("#cn-new"); await page.waitForTimeout(300);
await page.fill("#nf-title", "Teste de nota"); await page.click('#nf button[type=submit]'); await page.waitForTimeout(600);
console.log("notes:", (await page.locator("#view").innerText()).includes("Teste de nota") ? "saved+listed" : "NOT listed");
await page.evaluate(() => { location.hash = "conta-lone-pouches"; }); await page.waitForTimeout(1200);
console.log("chart note markers:", await page.locator(".note-mk").count());
await page.evaluate(() => { location.hash = "watchdog"; }); await page.waitForTimeout(500);
await page.click("#wd-scan"); await page.waitForTimeout(2500);
console.log("watchdog after scan:", (await page.locator("#wd-list").innerText()).replace(/\s+/g, " ").slice(0, 160));
console.log("errors:", errors.length ? errors.join("\n") : "none");
await browser.close();
