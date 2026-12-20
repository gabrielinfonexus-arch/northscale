// Hive-Mind and AI Insights end to end with the mock runtime (a fake Claude that calls the page's tools).
// Checks: the answer renders as text (no markup runs), the tools return exact numbers, the chat is saved,
// insight cards keep only known accounts and metrics, feedback and Chart Note, Billing counts. MOBILE=1 for 400 px.
import { createRequire } from "node:module";
import { readFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const { chromium } = createRequire(import.meta.url)("playwright");
const OUT = process.env.OUT || mkdtempSync(join(tmpdir(), "ns-ai-"));
const MOB = !!process.env.MOBILE;
const html = readFileSync(new URL("../dist/index.html", import.meta.url), "utf8");
const mock = readFileSync(new URL("./mock.js", import.meta.url), "utf8");
const accounts = JSON.parse(readFileSync(new URL("./fixtures.json", import.meta.url), "utf8"));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: MOB ? { width: 400, height: 860 } : { width: 1280, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push("uncaught: " + e.message));
page.on("console", (m) => { if (m.type() === "error" && !/ERR_FAILED|404/.test(m.text())) errors.push(m.text()); });
await page.addInitScript({ content: `window.__MOCK_ACCOUNTS=${JSON.stringify(accounts)};window.__MOCK_ECOM=["3865079910300378","1383239405271734"];` + mock + `;setTimeout(()=>{for(const a of window.__MOCK_ACCOUNTS){const {mcp,q,...doc}=a;window.__mockStore.set('data/users/u_test/accounts/items/'+a.id,doc)};window.__mockStore.set('data/users/u_test/settings',{aiEnabled:true})},0);` });
await page.route("https://fonts.googleapis.com/**", (r) => r.abort());
await page.route("http://local.test/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: html }));
const ok = (cond, label) => { console.log((cond ? "ok   " : "FAIL ") + label); if (!cond) process.exitCode = 1; };
const sw = async (tag) => { const w = await page.evaluate(() => document.documentElement.scrollWidth); ok(!MOB || w <= 400, `${tag} scrollWidth ${w}`); };

await page.goto("http://local.test/#visao-geral");
await page.waitForTimeout(1800);
// ---- Hive-Mind
await page.evaluate(() => NS.go("hive-mind"));
await page.waitForSelector("[data-sugg]");
await sw("hive empty");
await page.click("[data-sugg] >> nth=0");
await page.waitForFunction(() => NS.HV && !NS.HV.busy && document.querySelector(".msg.ai .md"), null, { timeout: 20000 });
const md = page.locator(".msg.ai .md").last();
ok(await md.locator("table").count() === 1, "answer table rendered");
ok(await md.locator("img").count() === 0, "no <img> from the answer");
ok(await page.evaluate(() => window.__xss === undefined), "markup in the answer did not run");
ok((await md.innerText()).includes("<img src=x"), "markup shown as text");
ok(await md.locator('a[href="https://example.com"][target="_blank"]').count() === 1, "https link kept");
ok(await md.locator('a[href^="javascript"]').count() === 0, "javascript: link not made");
ok((await page.locator(".hv-calls summary").last().innerText()).includes("(2)"), "2 tool calls listed");
const out = await page.evaluate(() => window.__lastToolOut);
console.log("tool metricas_da_conta:", JSON.stringify(out[0]).slice(0, 420));
console.log("tool anuncios_acima_da_meta:", JSON.stringify(out[1]).slice(0, 300));
ok(out[0].datas && out[0].fuso && out[0].fonte && out[0].metricas && out[0].metricas["Gasto"], "metrics tool gives dates, time zone, source and spend");
const first = await page.evaluate(() => window.__lastInput[0].content);
ok(first.startsWith("You are Hive-Mind") && first.includes("Gabriel:\nLone Products 2 ontem"), "prompt + question sent as the first user turn");
ok(await page.evaluate(() => [...window.__mockStore.keys()].some((k) => k.startsWith("data/users/u_test/chats/items/"))), "chat saved in the private path");
await page.screenshot({ path: join(OUT, `hive${MOB ? "-m" : ""}.png`), fullPage: false });
await sw("hive answer");
// ---- from an account: ask about it
await page.evaluate(() => NS.go(NS.accHash(NS.ST.byId["3865079910300378"])));
await page.waitForSelector("#ac-ask");
await page.click("#ac-ask");
await page.waitForSelector("#hv-scope");
ok(await page.locator("#hv-scope").inputValue() === "3865079910300378", "Perguntar ao Hive-Mind opens with the account as scope");
ok((await page.locator("[data-sugg] >> nth=0").innerText()).includes("Lone"), "suggestions name the account");
// ---- AI Insights
await page.evaluate(() => NS.go("ai-insights"));
await page.waitForSelector("#in-scope");
await page.selectOption("#in-scope", "3865079910300378");
await page.waitForTimeout(300);
await page.click("#in-go");
await page.waitForFunction(() => NS.INS && !NS.INS.busy && document.querySelector("#in-cards, .empty"), null, { timeout: 20000 });
const cards = page.locator("#in-cards .ins");
ok(await cards.count() === 1, "unknown account card dropped");
const title = await cards.first().locator("h3").innerText();
ok(!/[—–;]/.test(title), `dashes and semicolons removed: "${title}"`);
ok(await cards.first().locator(".ins-m > div").count() === 2, "unknown metric dropped, 2 metrics drawn by the page");
const prompt = await page.evaluate(() => window.__insPrompt);
ok(prompt.includes('"campanhas7d"') && prompt.includes('"ultimos14dias"'), "account pack has campaigns and the last 14 days");
await cards.first().locator('[data-fb="up"]').click();
await page.waitForTimeout(300);
ok(await page.locator('#in-cards .ins [data-fb="up"]').first().getAttribute("aria-pressed") === "true", "feedback saved and shown");
await page.locator("#in-cards .ins [data-note]").first().click();
await page.waitForSelector("#nf-title");
ok((await page.locator("#nf-title").inputValue()) === title, "Chart Note prefilled with the card");
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
await page.screenshot({ path: join(OUT, `insights${MOB ? "-m" : ""}.png`), fullPage: true });
await sw("insights");
// ---- Billing
await page.evaluate(() => NS.go("billing"));
await page.waitForTimeout(2600);
const bill = await page.locator("#view").innerText();
ok(/Total\s+1\s+1\s+0\s+2/.test(bill.replace(/\s+/g, " ")), "billing counts 1 Hive-Mind + 1 AI Insights");
console.log("errors:", errors.length ? errors.join("\n") : "none");
console.log("screenshots in", OUT);
await browser.close();
