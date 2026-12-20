// Acceptance tests of the briefing 19/12 that need the page itself (mock runtime): 1, 2-4 (UI), 5, 6, 9, 10, 11,
// plus the final-day rule, the address, EN and the phone width. Each prints ok / FAIL with what it checked.
import { createRequire } from "node:module";
import { readFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const { chromium } = createRequire(import.meta.url)("playwright");
const OUT = process.env.OUT || mkdtempSync(join(tmpdir(), "ns-brief-"));
const html = readFileSync(new URL("../dist/index.html", import.meta.url), "utf8");
const mock = readFileSync(new URL("./mock.js", import.meta.url), "utf8");
const accounts = JSON.parse(readFileSync(new URL("./fixtures.json", import.meta.url), "utf8"));
const KIA = "593876931223242", LONE = "3865079910300378";
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const errors = [];
const init = `window.__MOCK_ACCOUNTS=${JSON.stringify(accounts)};window.__MOCK_ECOM=["${LONE}","1383239405271734","${KIA}"];` + mock + `;setTimeout(()=>{for(const a of window.__MOCK_ACCOUNTS){const {mcp,q,...doc}=a;window.__mockStore.set('data/users/u_test/accounts/items/'+a.id,doc)}},0);`;
await ctx.addInitScript({ content: init });
await ctx.route("https://fonts.googleapis.com/**", (r) => r.abort());
await ctx.route("http://local.test/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: html }));
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push("uncaught: " + e.message));
page.on("console", (m) => { if (m.type() === "error" && !/ERR_FAILED|404/.test(m.text())) errors.push(m.text()); });
const res = [];
const ok = (n, cond, what, got) => { res.push({ n, cond: !!cond, what, got }); console.log(`${cond ? "ok  " : "FAIL"} [${n}] ${what}${got !== undefined ? ` -> ${typeof got === "string" ? got : JSON.stringify(got)}` : ""}`); if (!cond) process.exitCode = 1; };
const txt = async (sel) => (await page.locator(sel).count() ? (await page.locator(sel).first().innerText()).replace(/\s+/g, " ") : "");
const wait = (ms) => page.waitForTimeout(ms);

await page.goto("http://local.test/#visao-geral");
await wait(2200);
// ---- AI paused by default: no Claude call can leave the page
const paused = await page.evaluate(async () => { let code = null; try { const s = await NS.capUse("sample"); await s("teste"); code = "chamou"; } catch (e) { code = e.code; } return { code, calls: window.__sampleCalls || 0, flag: NS.aiPaused() }; });
ok("pausa", paused.code === "ai_paused" && paused.calls === 0 && paused.flag, "IA pausada por padrão: chamada ao Claude recusada antes de sair da página", paused);
await page.evaluate(() => NS.go("hive-mind"));
await page.waitForSelector("#hv-send");
ok("pausa", await page.locator("#hv-send").isDisabled() && (await txt(".hv-main")).includes("IA do painel pausada"), "Hive-Mind com Enviar desligado e o aviso de IA pausada");
await page.evaluate(() => NS.go("ai-insights"));
await page.waitForSelector("#in-go");
ok("pausa", await page.locator("#in-go").isDisabled(), "AI Insights com Gerar insights desligado");
await page.evaluate(() => NS.go("visao-geral"));
await wait(600);
// ---- 5: Kiaura read-only
const kRow = page.locator(`#ov-body tr[data-acc="${KIA}"]`);
ok(5, await kRow.count() === 1 && (await kRow.innerText()).includes("Somente leitura"), "Kiaura na Visão Geral com o selo Somente leitura");
ok(5, await page.locator(`#ov-body [data-ads="${KIA}"]`).count() === 0 && await page.locator(`#ov-cards [data-ads="${KIA}"]`).count() === 0, "sem botão de adicionar anúncios (tabela e card)");
ok(5, (await kRow.innerHTML()).match(/c-good|c-warn|c-bad/) === null, "sem cor de performance na linha", (await kRow.locator(".st").innerText()));
const refusal = await page.evaluate(async (id) => { let a, b; try { await NS.createLot(NS.ST.byId[id]); a = "criado"; } catch (e) { a = e.code; } b = await NS.DB.write("lots", "teste-kiaura", { acc: id, title: "x" }); const stored = [...window.__mockStore.keys()].some((k) => k.includes("/lots/items/teste-kiaura")); return { a, b, stored }; }, KIA);
ok(5, refusal.a === "read_only" && refusal.b === false && !refusal.stored, "chamada direta para criar lote é recusada (função e camada de dados)", refusal);
// ---- 6: big account, today, sorted read fails -> active-only, paged to the end
await page.evaluate(() => NS.go("conta-kiaura--hoje"));
await page.waitForFunction((id) => { const t = Object.entries(NS.ST.trees).find(([k, v]) => k.startsWith(id + "|today") && v && v.ad && !v.loading); return !!t; }, KIA, { timeout: 30000 }).catch(() => {});
const big = await page.evaluate((id) => { const e = Object.entries(NS.ST.trees).find(([k, v]) => k.startsWith(id + "|today") && v && v.ad); const t = e && e[1]; return t ? { ads: t.ad.rows.length, mode: t.ad.mode, more: t.ad.more, saved: NS.readModes.get(id, "ad") } : null; }, KIA);
ok(6, big && big.ads === 650 && big.mode === "active" && !big.more, "Kiaura Hoje: 650 anúncios lidos em páginas, modo só ativos depois do erro", big);
ok(6, (await txt("#ac-treebox")).includes("Leitura parcial: só objetos ativos"), "aviso de leitura parcial aparece");
ok(6, big && big.saved && big.saved.mode === "active", "modo que funcionou fica guardado para a próxima vez", big && big.saved);
const kCalls = await page.evaluate((id) => (window.__calls || []).filter((c) => c.tool === "ads_get_ad_entities" && c.input.ad_account_id === id && c.input.level === "ad").map((c) => ({ sort: !!c.input.sort, active: (c.input.filtering || []).some((f) => f.field === "effective_status"), cursor: c.input.cursor || null })), KIA);
ok(6, kCalls[0] && kCalls[0].sort && !kCalls[0].active && kCalls.some((c) => c.active && c.cursor === "c600"), "sequência: ordenada (falhou), depois só ativos com cursor até o fim", kCalls.slice(0, 6));
ok(5, await page.locator("#ac-ads").count() === 0 && (await txt(".acc-head")).includes("Somente leitura"), "detalhe da Kiaura sem botão de adicionar");
ok(9, (await txt("#ac-attr")).includes("7 dias clique, 1 dia visualização ou 1 dia visualização engajada") && (await txt("#ac-attr")).includes("diferente da esperada"), "janela real do ad set aparece, com aviso de diferente da esperada", await txt("#ac-attr"));
// ---- 9: every insights call names the window
const attr = await page.evaluate(() => { const c = (window.__calls || []).filter((x) => x.tool === "ads_get_ad_entities"); return { n: c.length, all: c.every((x) => JSON.stringify(x.input.action_attribution_windows) === '["default"]') }; });
ok(9, attr.n > 0 && attr.all, "toda chamada ads_get_ad_entities envia action_attribution_windows [default]", attr);
// ---- 1: Lone 18/12 in the UI
await page.evaluate(() => NS.go("conta-lone-pouches--c20261218x20261218--funil"));
await wait(1800);
const fun = await txt("#ac-fun");
ok(1, ["4,39%", "85,07%", "7,02%", "350,00%", "17,86%"].every((x) => fun.includes(x)), "funil da Lone em 18/12 na tela", fun.slice(0, 260));
ok(1, !/ViewContent|Impress/.test(fun) && await page.locator("#ac-fun .info-i").count() === 1, "funil sem impressões e sem ViewContent; ícone de informação no passo acima de 100%");
ok(10, await page.evaluate(() => NS.ST.ui.period === "custom" && NS.ST.ui.custom.since === "2026-12-18"), "endereço com período personalizado abre esse período");
// ---- 2, 3, 4, 11: URLs (7 days)
await page.evaluate(() => NS.go("conta-lone-pouches--7d--urls"));
await page.waitForFunction(() => document.querySelector("#ac-urlbox table"), null, { timeout: 15000 }).catch(() => {});
await wait(1500);
const urlTxt = await txt("#ac-urlbox");
const rows = await page.$$eval("#ac-urlbox .urltbl tbody tr", (trs) => trs.map((tr) => [...tr.cells].map((c) => c.innerText.replace(/\s+/g, " ").trim())));
const home = rows.find((r) => r[0].startsWith("mitchellbrands.com/ ") || r[0] === "mitchellbrands.com/" || r[0].startsWith("mitchellbrands.com/↔") || /^mitchellbrands\.com\/(\s|$|Melhor|amostra|↔)/.test(r[0]));
ok(2, home && home[1] === "2", "as duas URLs da home com UTMs diferentes viram uma linha só, com 2 anúncios", home && home.slice(0, 4));
ok(3, rows.filter((r) => /^mitchellbrands\.com\/products\/x\b/.test(r[0])).length === 1 && !rows.some((r) => r[0].startsWith("mitchellbrands.com/products/x/")), "barra final não cria linha nova; http e https somados (linha da home)", rows.map((r) => r[0].slice(0, 40)));
ok(3, urlTxt.includes("várias URLs"), "anúncio com várias URLs marcado (atribuído à primeira)");
ok(4, rows.length && rows[rows.length - 1][0].startsWith("Sem URL de destino resolvida"), "linha Sem URL fica por último");
const shares = rows.map((r) => parseFloat(String(r[3]).replace(".", "").replace(",", ".")));
const sum = shares.reduce((s, x) => s + (isNaN(x) ? 0 : x), 0);
ok(4, Math.abs(sum - 100) < 0.2 || urlTxt.includes("Lista cortada"), "% com URL + % Sem URL = 100% do gasto do período (ou aparece o aviso de lista cortada)", `${sum.toFixed(1)}% · ${urlTxt.includes("Lista cortada") ? "aviso de lista cortada" : "sem aviso"}`);
ok(11, (await page.locator("#ac-urlbox .urltbl tbody tr").first().innerText()).includes("amostra pequena"), "URL com menos de 100 LPV aparece com o selo amostra pequena");
// ---- 10: reload and a new tab
const before = await page.evaluate(() => ({ hash: location.hash, period: NS.ST.ui.period, y: scrollY }));
await page.reload();
await wait(2200);
const after = await page.evaluate(() => ({ hash: location.hash, period: NS.ST.ui.period, view: NS.ST.ui.view, y: scrollY }));
ok(10, after.hash === before.hash && after.period === "7d" && after.y > 300, "recarregar no meio do detalhe volta para o mesmo lugar (conta, período, seção)", { before, after });
const p2 = await ctx.newPage();
await p2.goto("http://local.test/#conta-lone-pouches--28d--dias");
await p2.waitForTimeout(2200);
const other = await p2.evaluate(() => ({ title: document.querySelector("#title").textContent, period: NS.ST.ui.period, sec: NS.curSection, y: scrollY }));
ok(10, other.title === "Lone Pouches" && other.period === "28d" && other.sec === "dias" && other.y > 300, "colar o endereço em outra aba abre a mesma visão", other);
await p2.close();
await page.click('#ac-pbar [data-period="14d"]');
await wait(400);
ok(10, (await page.evaluate(() => location.hash)).includes("--14d"), "trocar o período atualiza o endereço", await page.evaluate(() => location.hash));
// ---- 2.3: final version of a closed day
const pend = await page.evaluate(() => { const a = NS.ST.byId["3865079910300378"]; const old = NS.ST.settings.finalLagHours; NS.ST.settings.finalLagHours = 25; const r = NS.rangeFor(a, "yesterday"); const tt = NS.totalsFor(a, r); NS.ST.settings.finalLagHours = old; return { pending: r.pending, totals: tt }; });
ok("2.3", pend.pending === true && pend.totals === null, "antes da versão final, Ontem fica pendente e não mostra número", pend);
const td = await txt("#ac-ptitle");
await page.click('#ac-pbar [data-period="today"]');
await wait(500);
ok("2.3", (await txt("#ac-ptitle")).includes("Hoje (parcial, atualizado às") && (await txt("#ac-ptitle")).includes("ontem completo"), "Hoje aparece como parcial com o horário e compara com ontem completo", await txt("#ac-ptitle"));
// ---- phone width
await page.setViewportSize({ width: 400, height: 860 });
await page.click('#ac-pbar [data-period="7d"]').catch(() => {});
await wait(700);
const sw = await page.evaluate(() => document.documentElement.scrollWidth);
ok("8.3", sw <= 400 && await page.locator("#ac-urlbox .urlcards .ucard").count() > 0, "celular: sem rolagem lateral, URLs em cards", sw);
await page.screenshot({ path: join(OUT, "brief-mobile.png"), fullPage: false });
await page.setViewportSize({ width: 1280, height: 900 });
// ---- EN
await page.evaluate(() => NS.go("visao-geral"));
await wait(600);
await page.selectOption("#langSel", "en");
await wait(900);
const en = { title: await txt("#title"), name: await txt(`#ov-body tr[data-acc="${LONE}"] .acc-name`), money: await txt(`#ov-body tr[data-acc="${LONE}"] td:nth-child(4)`), stat: await txt(`#ov-body tr[data-acc="${KIA}"] .st`) };
ok("8.3", en.title === "Overview" && en.name === "Lone Pouches" && /^\$[\d,.]+$/.test(en.money) && en.stat === "No goal", "inglês: interface traduzida, nomes intactos, número no formato en-US", en);
await page.screenshot({ path: join(OUT, "brief-en.png"), fullPage: false });
await page.selectOption("#langSel", "pt");
await wait(2200);
ok("8.3", (await txt("#title")) === "Visão Geral", "volta para português");
console.log("errors:", errors.length ? errors.join("\n") : "none");
console.log("screenshots in", OUT);
await browser.close();
