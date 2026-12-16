// Unit tests for the pure parts (metrics, status rules, CSV import): node artifact/test/run.mjs
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import assert from "node:assert/strict";

const src = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const files = ["00-util.js", "01-metrics.js", "02-status.js"];
const code = files.map((f) => readFileSync(join(src, f), "utf8")).join("\n");
const ctx = { window: {}, crypto: globalThis.crypto, Intl, console, setTimeout, clearTimeout, localStorage: undefined, document: undefined };
vm.createContext(ctx);
vm.runInContext(`{\n${code}\n}`, ctx);
const NS = ctx.window.NS;
const { statusFor, badgesFor, adVerdict, volumeGoal7, sumRows, mval, compare, fmt } = NS;

let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok -", name); };
const W = (o) => ({ spend: 0, purchases: 0, purchaseValue: 0, leads: 0, results: 0, linkClicks: 0, impressions: 0, ...o });

// ---- Mitchell US: CPA breakeven + CAC LTV
const mitch = { type: "ecommerce", currency: "USD", targets: { cpaBreakeven: 22.95, cacLtv: 48.95, roasBreakeven: 3.06, aovModel: 70.14 } };
t("mitchell no purchases, spend >= BE -> red", () => assert.equal(statusFor(mitch, W({ spend: 30 })).cls, "red"));
t("mitchell no purchases, spend < BE -> yellow", () => assert.equal(statusFor(mitch, W({ spend: 10 })).cls, "yellow"));
t("mitchell no purchases, zero spend -> yellow", () => assert.equal(statusFor(mitch, W({})).cls, "yellow"));
t("mitchell CPA <= BE -> green", () => assert.equal(statusFor(mitch, W({ spend: 229.5, purchases: 10 })).cls, "green"));
t("mitchell CPA between -> yellow Dentro do LTV", () => { const s = statusFor(mitch, W({ spend: 300, purchases: 10 })); assert.equal(s.cls, "yellow"); assert.equal(s.label, "Dentro do LTV"); });
t("mitchell CPA > LTV -> red", () => assert.equal(statusFor(mitch, W({ spend: 500, purchases: 10 })).cls, "red"));
// ---- Lone: ROAS breakeven 2.22, target 3.0
const lone = { type: "ecommerce", currency: "USD", targets: { roasBreakeven: 2.22, roasTarget: 3.0, cppTarget: 20 } };
t("lone no spend -> gray Sem gasto", () => { const s = statusFor(lone, W({})); assert.equal(s.cls, "gray"); assert.equal(s.label, "Sem gasto"); });
t("lone roas >= 3 -> green", () => assert.equal(statusFor(lone, W({ spend: 100, purchaseValue: 300, purchases: 5 })).cls, "green"));
t("lone roas between -> yellow", () => assert.equal(statusFor(lone, W({ spend: 100, purchaseValue: 250, purchases: 5 })).cls, "yellow"));
t("lone roas < BE -> red", () => assert.equal(statusFor(lone, W({ spend: 100, purchaseValue: 175, purchases: 5 })).cls, "red"));
t("lone spend with zero value -> red", () => assert.equal(statusFor(lone, W({ spend: 100 })).cls, "red"));
t("lone cpp badge when cost per purchase > 20", () => assert.ok(badgesFor(lone, W({ spend: 100, purchaseValue: 300, purchases: 4 })).some((b) => b.k === "cpp")));
t("lone no cpp badge when <= 20", () => assert.ok(!badgesFor(lone, W({ spend: 100, purchaseValue: 300, purchases: 5 })).some((b) => b.k === "cpp")));
const loneNoTarget = { type: "ecommerce", targets: { roasBreakeven: 2.22 } };
t("roas only BE: >= BE green, < BE red", () => { assert.equal(statusFor(loneNoTarget, W({ spend: 100, purchaseValue: 222 })).cls, "green"); assert.equal(statusFor(loneNoTarget, W({ spend: 100, purchaseValue: 221 })).cls, "red"); });
// ---- CPA only
const cpaOnly = { type: "ecommerce", targets: { cpaTarget: 40 } };
t("cpa only: no purchases with spend -> red", () => assert.equal(statusFor(cpaOnly, W({ spend: 10 })).cls, "red"));
t("cpa only: <= target green, <= 1.25x yellow, > red", () => { assert.equal(statusFor(cpaOnly, W({ spend: 80, purchases: 2 })).cls, "green"); assert.equal(statusFor(cpaOnly, W({ spend: 100, purchases: 2 })).label, "CPA perto da meta"); assert.equal(statusFor(cpaOnly, W({ spend: 101, purchases: 2 })).cls, "red"); });
// ---- no target ecommerce
t("fair & white: gray Sem meta", () => { const s = statusFor({ type: "ecommerce", targets: {} }, W({ spend: 500, purchases: 5 })); assert.equal(s.cls, "gray"); assert.equal(s.label, "Sem meta"); });
// ---- lead gen CPL
const brad = { type: "leadgen", targets: { cplTarget: 500, volume: { min: 2, max: 3, period: "week" } } };
t("lead: zero leads, spend >= CPL -> red", () => assert.equal(statusFor(brad, W({ spend: 600 })).cls, "red"));
t("lead: zero leads, spend < CPL -> yellow", () => assert.equal(statusFor(brad, W({ spend: 250 })).cls, "yellow"));
t("lead: zero leads zero spend -> gray", () => assert.equal(statusFor(brad, W({})).label, "Sem gasto"));
t("lead: CPL > 1.25x -> red", () => assert.equal(statusFor(brad, W({ spend: 1300, leads: 2 })).cls, "red"));
t("lead: CPL between -> yellow Atenção", () => assert.equal(statusFor(brad, W({ spend: 1200, leads: 2 })).label, "Atenção"));
t("lead: CPL ok but volume below weekly min -> Volume abaixo", () => assert.equal(statusFor(brad, W({ spend: 400, leads: 1 })).label, "Volume abaixo"));
t("lead: CPL ok volume ok -> green", () => assert.equal(statusFor(brad, W({ spend: 800, leads: 2 })).cls, "green"));
const jm = { type: "leadgen", targets: { cplTarget: 500, volume: { min: 5, max: 6, period: "month" } } };
t("monthly volume -> x7/30", () => { const g = volumeGoal7(jm.targets.volume); assert.ok(Math.abs(g.goal - 5 * 7 / 30) < 1e-9); assert.equal(statusFor(jm, W({ spend: 400, leads: 1 })).label, "Volume abaixo"); assert.equal(statusFor(jm, W({ spend: 400, leads: 2 })).cls, "green"); });
const pres = { type: "leadgen", targets: { cplTarget: 600, volume: { min: 3, max: 3, period: null } } };
t("volume without period does not decide", () => assert.equal(statusFor(pres, W({ spend: 500, leads: 1 })).cls, "green"));
// ---- volume only
const vol = { type: "leadgen", targets: { volume: { min: 10, period: "week" } } };
t("volume only: >= green, >= 70% yellow, < 70% red", () => { assert.equal(statusFor(vol, W({ spend: 1, leads: 10 })).cls, "green"); assert.equal(statusFor(vol, W({ spend: 1, leads: 7 })).cls, "yellow"); assert.equal(statusFor(vol, W({ spend: 1, leads: 6 })).cls, "red"); });
t("lead no KPI -> gray Sem KPI", () => assert.equal(statusFor({ type: "leadgen", targets: {} }, W({ spend: 100, leads: 3 })).label, "Sem KPI"));
// ---- JOI: campaign results
const joi = { type: "leadgen", resultEvent: { mode: "campaign_results", indicator: "conversions:submit_application_website", label: "Aplicações" }, targets: { cplTarget: 8 } };
t("joi uses results, not leads", () => { const s = statusFor(joi, W({ spend: 368.98, leads: 0, results: 43 })); assert.ok(!/Sem/.test(s.reason)); assert.ok(/8,58/.test(s.reason)); });
t("joi: CPL 8.58 vs 8 -> yellow (within 1.25x)", () => assert.equal(statusFor(joi, W({ spend: 368.98, leads: 0, results: 43 })).cls, "yellow"));
// ---- waiting / unreadable
t("unreadable -> gray Sem leitura", () => assert.equal(statusFor(lone, null, { unreadable: "x" }).label, "Sem leitura"));
t("no window -> Aguardando", () => assert.equal(statusFor(lone, null).label, "Aguardando leitura"));
// ---- metrics
t("sumRows + roas/cpa", () => { const s = sumRows([{ spend: 10, purchases: 1, purchaseValue: 30 }, { spend: 20, purchases: 2, purchaseValue: 30 }]); assert.equal(s.spend, 30); assert.equal(mval("roas", s), 2); assert.equal(mval("cpa", s), 10); assert.equal(mval("aov", s), 20); });
t("compare: cpa down is good; threshold", () => { assert.equal(compare("cpa", 9, 10).tone, "good"); assert.equal(compare("cpa", 11, 10).tone, "bad"); assert.equal(compare("cpa", 10.1, 10).tone, "flat"); assert.equal(compare("spend", 20, 10).tone, "flat"); });
t("verdict cut: spend 2x goal without results", () => assert.equal(adVerdict(brad, { spend: 1000, leads: 0 }, 2000).k, "cut"));
t("verdict win: share >=5% and cost under ceiling", () => assert.equal(adVerdict(mitch, { spend: 200, purchases: 10 }, 1000).k, "win"));
t("money format pt-BR", () => assert.equal(fmt.money(1234.5, "USD").replace(/\s/g, " "), "US$ 1.234,50"));
t("jparse keeps 17-digit ids exact and leaves strings alone", () => {
  const o = NS.jparse('{"a":[{"id":17841424587175775,"page_id":1021706131031753,"n":"x 12345678901234567 \\" y","v":-1.5}]}');
  assert.equal(o.a[0].id, "17841424587175775");
  assert.equal(o.a[0].page_id, "1021706131031753");
  assert.equal(o.a[0].n, 'x 12345678901234567 " y');
  assert.equal(o.a[0].v, -1.5);
});
console.log(`\n${n} checks passed`);
