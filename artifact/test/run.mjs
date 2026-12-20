// Unit tests for the pure parts (metrics, status rules, CSV import): node artifact/test/run.mjs
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import assert from "node:assert/strict";

const src = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const files = ["00-util.js", "01-metrics.js", "02-status.js", "24-urls.js"];
const code = files.map((f) => readFileSync(join(src, f), "utf8")).join("\n");
const ctx = { window: {}, crypto: globalThis.crypto, Intl, console, setTimeout, clearTimeout, localStorage: undefined, document: undefined, URL, ST: { settings: { smallLpv: 100, smallConv: 5, smallSharePct: 3, bestPageSharePct: 3, bestPageMinConv: 10 } } };
vm.createContext(ctx);
vm.runInContext(`{\n${code}\n}`, ctx);
const NS = ctx.window.NS;
const { statusFor, badgesFor, adVerdict, volumeGoal7, sumRows, mval, compare, fmt, convOf, smallConv, normUrl, destOf, urlGroups, bestPage, CRI } = NS;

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
// ---- briefing 19/12, acceptance 1: Lone Pouches 18/12/2026 (counts read from Meta on 20/12: 134 clicks, 114 LPV, 8 ATC, 28 IC, 5 purchases)
const loneB = { type: "ecommerce", currency: "USD", targets: { roasBreakeven: 2.22, roasTarget: 3 } };
const d18 = { spend: 236.81, impressions: 14568, linkClicks: 134, lpv: 114, atc: 8, ic: 28, purchases: 5, purchaseValue: 286.83 };
const sp = (a, b) => fmt.pct((a / b) * 100).replace(/\s/g, " ");
t("acceptance 1: conversion rate 4,39%", () => assert.equal(fmt.pct(convOf(d18, loneB).v), "4,39%"));
t("acceptance 1: click to LPV 85,07%", () => assert.equal(sp(114, 134), "85,07%"));
t("acceptance 1: LPV to ATC 7,02%", () => assert.equal(sp(8, 114), "7,02%"));
t("acceptance 1: ATC to IC 350,00%", () => assert.equal(sp(28, 8), "350,00%"));
t("acceptance 1: IC to purchase 17,86%", () => assert.equal(sp(5, 28), "17,86%"));
t("conversion falls back to clicks without LPV, '-' without both", () => { const a = convOf({ purchases: 2, lpv: 0, linkClicks: 40 }, loneB); assert.equal(a.base, "clicks"); assert.equal(a.v, 5); assert.equal(convOf({ purchases: 2, lpv: 0, linkClicks: 0 }, loneB).v, null); });
// ---- acceptance 2 and 3: URL normalization
t("acceptance 2: home with different UTMs is one key", () => assert.equal(normUrl("https://www.mitchellbrands.com/?utm_source=fb&utm_campaign=a").key, normUrl("http://mitchellbrands.com/?utm_source=ig").key));
t("acceptance 3: http and https sum, trailing slash does not create a row", () => { assert.equal(normUrl("http://x.com/a/").key, normUrl("https://x.com/a").key); assert.equal(normUrl("https://mitchellbrands.com/products/x/").key, "mitchellbrands.com/products/x"); });
t("root stays '/' and differs from a product path", () => { assert.equal(normUrl("mitchellbrands.com").key, "mitchellbrands.com/"); assert.notEqual(normUrl("mitchellbrands.com/").key, normUrl("mitchellbrands.com/products/x").key); });
t("real subdomain and port kept, fbclid/gclid/macros and fragment removed, path case kept", () => { assert.equal(normUrl("https://shop.x.com/A?fbclid=1#top").key, "shop.x.com/A"); assert.equal(normUrl("http://x.com:8080/p?gclid=2&u={{ad.id}}").key, "x.com:8080/p"); });
t("non-http keeps text up to ? and #", () => { const r = normUrl("whatsapp://send?phone=1"); assert.equal(r.key, "whatsapp://send"); assert.equal(r.href, null); });
t("display is decoded, link uses the first protocol", () => { const r = normUrl("http://x.com/caf%C3%A9?a=1"); assert.equal(r.display, "x.com/café"); assert.equal(r.href, "http://x.com/caf%C3%A9"); });
t("destination order: link_url, asset feed, link_data, CTA link_data, CTA video_data, carousel", () => {
  assert.equal(destOf({ link_url: "https://a.com", asset_feed_spec: { link_urls: [{ website_url: "https://b.com" }] } }).url, "https://a.com");
  assert.equal(destOf({ asset_feed_spec: { link_urls: [{ website_url: "https://b.com" }] }, object_story_spec: { link_data: { link: "https://c.com" } } }).url, "https://b.com");
  assert.equal(destOf({ object_story_spec: { link_data: { link: "https://c.com" } } }).url, "https://c.com");
  assert.equal(destOf({ object_story_spec: { link_data: { call_to_action: { value: { link: "https://d.com" } } }, video_data: { call_to_action: { value: { link: "https://e.com" } } } } }).url, "https://d.com");
  assert.equal(destOf({ object_story_spec: { video_data: { call_to_action: { value: { link: "https://e.com" } } } } }).url, "https://e.com");
  assert.equal(destOf({ object_story_spec: { link_data: { child_attachments: [{ name: "x" }, { link: "https://f.com/1" }, { link: "https://f.com/2" }] } } }).url, "https://f.com/1");
  assert.equal(destOf({ object_story_spec: { link_data: { child_attachments: [{ link: "https://f.com/1" }, { link: "https://f.com/2" }] } } }).multi, true);
  assert.equal(destOf({ object_story_spec: { link_data: { call_to_action: { type: "SIGN_UP", value: { lead_gen_form_id: "1" } } } } }).url, "");
});
t("acceptance 4: URL spend share + 'Sem URL' share = 100%", () => {
  Object.assign(CRI.map, { c1: { u: "https://www.m.com/?utm_source=fb" }, c2: { u: "http://m.com/?utm_source=ig" }, c3: { u: "" } });
  const G = urlGroups(loneB, [{ creative_id: "c1", spend: 60, lpv: 50, purchases: 2 }, { creative_id: "c2", spend: 30, lpv: 20, purchases: 1 }, { creative_id: "c3", spend: 10 }, { creative_id: "c4", spend: 0 }], 100);
  const home = G.groups.find((g) => g.key === "m.com/"), none = G.groups.find((g) => g.none);
  assert.equal(home.ads, 2); assert.equal(home.t.spend, 90);
  assert.equal(((home.t.spend + none.t.spend) / G.base) * 100, 100);
  assert.equal(G.ads, 3); // only ads that spent
});
t("acceptance 8: link CPC = spend / link clicks (not Meta's cpc)", () => assert.equal(fmt.money(mval("cpcLink", { spend: 150.34, linkClicks: 83, metaCpc: 1 }), "USD").replace(/\s/g, " "), "US$ 1,81"));
t("acceptance 11: under 100 LPV or 5 conversions is a small sample", () => { assert.equal(smallConv(convOf({ purchases: 20, lpv: 99 }, loneB)), true); assert.equal(smallConv(convOf({ purchases: 4, lpv: 500 }, loneB)), true); assert.equal(smallConv(convOf({ purchases: 6, lpv: 120 }, loneB)), false); });
t("best page needs 3% of spend and 10 purchases, won by the account KPI (ROAS here)", () => {
  const G = { base: 1000, groups: [{ key: "a", t: { spend: 500, purchases: 12, purchaseValue: 1000 } }, { key: "b", t: { spend: 200, purchases: 10, purchaseValue: 900 } }, { key: "c", t: { spend: 20, purchases: 30, purchaseValue: 5000 } }, { key: "x", none: true, t: { spend: 280, purchases: 50, purchaseValue: 9000 } }] };
  assert.equal(bestPage(loneB, G).key, "b");
  assert.equal(bestPage(loneB, { base: 1000, groups: [{ key: "a", t: { spend: 500, purchases: 9, purchaseValue: 1000 } }] }).key, null);
});
t("ROAS is value / spend by default", () => assert.equal(mval("roas", { spend: 100, purchaseValue: 250, metaRoas: 2.1 }), 2.5));
console.log(`\n${n} checks passed`);
