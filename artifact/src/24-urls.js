/* Destination URLs and days of the week (account detail). The URL of each ad comes from its creative, read once
   and kept per creative in the private db (crinfo), never read again just for this section. Grouping key =
   host + port + path with no parameter at all; the protocol does not enter the key. */

const NO_URL = "__sem_url__";
const LINK_FIELDS = ["id", "object_type", "link_url", "url_tags", "asset_feed_spec", "object_story_spec", "product_set_id", "effective_object_story_id", "call_to_action_type"];

// ---------- normalization (briefing 19/12, 3.2) ----------
const normUrl = (raw) => {
  const s = String(raw || "").trim();
  if (!s) return null;
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(s);
  let u = null;
  try { u = new URL(hasScheme ? s : "https://" + s.replace(/^\/+/, "")); } catch { u = null; }
  if (!u || !/^https?:$/.test(u.protocol) || !u.hostname) {
    const t = s.split(/[?#]/)[0];
    return t ? { key: t, display: t, href: null, proto: null, text: true } : null;
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const port = u.port ? ":" + u.port : "";
  let path = u.pathname || "/";
  if (path.length > 1) path = path.replace(/\/+$/, "") || "/";
  const key = host + port + path;
  let dpath = path;
  try { dpath = decodeURIComponent(path); } catch { dpath = path; }
  const proto = hasScheme ? u.protocol : "https:";
  return { key, display: host + port + dpath, href: proto + "//" + key, proto };
};
// ---------- destination of a creative (3.1): first that exists ----------
const destOf = (cr) => {
  if (!cr) return { url: "", multi: false, utm: "" };
  const afs = cr.asset_feed_spec || {};
  const osp = cr.object_story_spec || {};
  const ld = osp.link_data || {}, vd = osp.video_data || {};
  const afsLinks = (afs.link_urls || []).map((x) => x && (x.website_url || x.display_url)).filter((x) => typeof x === "string" && x.trim());
  const kids = (ld.child_attachments || []).map((x) => x && x.link).filter((x) => typeof x === "string" && x.trim());
  const order = [cr.link_url, afsLinks[0], ld.link, ld.call_to_action && ld.call_to_action.value && ld.call_to_action.value.link, vd.call_to_action && vd.call_to_action.value && vd.call_to_action.value.link, kids[0]];
  const url = order.find((x) => typeof x === "string" && x.trim()) || "";
  const keys = uniq([...afsLinks, ...kids].map((x) => (normUrl(x) || {}).key).filter(Boolean));
  let q = "";
  try { q = url && /^https?:/i.test(url) ? new URL(url).search.slice(1) : ""; } catch { q = ""; }
  return { url: url.slice(0, 600), multi: keys.length > 1, utm: [cr.url_tags || "", q].filter(Boolean).join(" | ").slice(0, 300) };
};

// ---------- creative destination cache (crinfo) ----------
const CRI = (NS.CRI = { map: {}, loading: null, dirty: new Set() });
const criLoad = () => (CRI.loading ||= (async () => {
  if (!DB.ok) return;
  const docs = await DB.getAll("crinfo");
  for (const d of docs) for (const [id, v] of Object.entries(d.items || {})) if (!CRI.map[id]) CRI.map[id] = v;
})());
const criSave = debounce(() => {
  if (!DB.ok) return;
  for (const accId of CRI.dirty) {
    const ids = Object.keys(CRI.map).filter((id) => CRI.map[id].a === accId).sort();
    for (let i = 0, n = 0; i < Math.max(ids.length, 1); i += 300, n++) {
      const items = {};
      for (const id of ids.slice(i, i + 300)) items[id] = CRI.map[id];
      DB.write("crinfo", `${accId}-${n}`, { acc: accId, items, at: Date.now() });
    }
  }
  CRI.dirty.clear();
}, 2500);
const noteCreative = (accId, cr) => {
  if (!cr || !cr.id || cr.missing) return;
  const d = destOf(cr);
  CRI.map[String(cr.id)] = { a: accId, u: d.url, m: d.multi ? 1 : 0, q: d.utm, at: Date.now() };
  CRI.dirty.add(accId);
  criSave();
};
NS.noteCreative = noteCreative;
// Destinations of the creatives of these ads: reads (once) only what the cache does not have yet.
async function ensureCrInfo(acc, ids, o = {}) {
  await criLoad();
  const need = uniq((ids || []).map(String).filter((id) => id && id !== "undefined" && !CRI.map[id]));
  for (const id of need) if (NS.creatives && NS.creatives[id] && !NS.creatives[id].missing) noteCreative(acc.id, NS.creatives[id]);
  const left = need.filter((id) => !CRI.map[id]);
  if (!left.length) return 0;
  const list = await meta.readCreatives(left, { acc: acc.id, pri: o.pri ?? 0, fields: LINK_FIELDS, what: "criativos (destino)" });
  const got = new Set();
  for (const c of list) { noteCreative(acc.id, c); got.add(String(c.id)); }
  for (const id of left) if (!got.has(id)) { CRI.map[id] = { a: acc.id, u: "", m: 0, q: "", at: Date.now(), miss: 1 }; CRI.dirty.add(acc.id); }
  criSave();
  bus.emit("crinfo", acc.id);
  return left.length;
}
NS.ensureCrInfo = ensureCrInfo;

// ---------- URL groups of a period ----------
const URL_SUM = ["spend", "impressions", "linkClicks", "lpv", "atc", "ic", "purchases", "purchaseValue", "leads", "results"];
function urlGroups(acc, ads, periodSpend) {
  const spenders = (ads || []).filter((a) => (a.spend || 0) > 0);
  const map = new Map();
  let withUrl = 0, spendUrl = 0, unread = 0;
  for (const a of spenders) {
    const info = CRI.map[String(a.creative_id)];
    const n = info && info.u ? normUrl(info.u) : null;
    const key = n ? n.key : NO_URL;
    let g = map.get(key);
    if (!g) { g = { key, display: n ? n.display : "Sem URL de destino resolvida", href: n ? n.href : null, text: !!(n && n.text), none: !n, ads: 0, multi: 0, unread: 0, t: { _agg: true } }; map.set(key, g); }
    g.ads++;
    if (info && info.m) g.multi++;
    if (!info) { g.unread++; unread++; }
    for (const k of URL_SUM) g.t[k] = (g.t[k] || 0) + (a[k] || 0);
    if (n) { withUrl++; spendUrl += a.spend || 0; }
  }
  const sumAds = spenders.reduce((s, a) => s + (a.spend || 0), 0);
  const base = isNum(periodSpend) && periodSpend > 0 ? Math.max(periodSpend, sumAds) : sumAds;
  return { groups: [...map.values()], ads: spenders.length, withUrl, spendUrl, unread, base, sumAds };
}
// URL-table ROAS: value / spend, empty when spend or value is zero (briefing 5).
const urlRoas = (t) => (t && t.spend > 0 && t.purchaseValue > 0 ? t.purchaseValue / t.spend : null);
// Best page: only pages with enough share of the spend and enough conversions compete; the account's KPI decides.
function bestPage(acc, G) {
  const s = ST.settings;
  const ecom = acc.type === "ecommerce";
  const kpi = !ecom ? "cpl" : ruleOf(acc) === "ecom_roas" ? "roas" : "cpa";
  const conv = (g) => (ecom ? g.t.purchases : resultsOf(g.t, acc) || 0);
  const pool = G.groups.filter((g) => !g.none && (g.t.spend / (G.base || 1)) * 100 >= (s.bestPageSharePct ?? 3) && conv(g) >= (s.bestPageMinConv ?? 10));
  if (!pool.length) return { key: null, kpi };
  const val = (g) => (kpi === "roas" ? urlRoas(g.t) : div(g.t.spend, conv(g)));
  const ranked = pool.filter((g) => isNum(val(g))).sort((a, b) => (kpi === "roas" ? val(b) - val(a) : val(a) - val(b)) || b.t.spend - a.t.spend);
  return { key: ranked.length ? ranked[0].key : null, kpi };
}

// ---------- section: URLs de destino ----------
NS.urlSection = function urlSection(acc, tr, r) {
  const box = $("#ac-urlbox");
  if (!box) return;
  const cur = acc.currency || "USD";
  const ecom = acc.type === "ecommerce";
  if (readability(acc).ok !== true) { setHTML(box, h`<p class="note">Sem leitura pelo Meta nesta conta.</p>`); return; }
  if (!tr || !tr.ad) { setHTML(box, h`<p class="note">${tr && tr.err ? `Não deu para ler os anúncios: ${tr.err}` : "Lendo os anúncios do período..."}</p>`); return; }
  const T = totalsFor(acc, r);
  const G = urlGroups(acc, tr.ad.rows, T && T.t ? T.t.spend : null);
  const best = bestPage(acc, G);
  const share = (g) => (G.base > 0 ? (g.t.spend / G.base) * 100 : null);
  const conv = (g) => convOf(g.t, acc);
  const resK = ecom ? "purchases" : "leads";
  const cols = [
    { k: "dest", label: "Destino", lft: true, num: false, get: (g) => (g.none ? null : g.display), sort: true },
    { k: "ads", label: "Nº de anúncios", get: (g) => g.ads, unit: "" },
    { k: "spend", label: "Gasto", get: (g) => g.t.spend, unit: cur },
    { k: "share", label: "% do gasto", get: share, unit: "%" },
    { k: "clicks", label: "Cliques no link", get: (g) => g.t.linkClicks },
    { k: "lpv", label: "LPV", get: (g) => g.t.lpv },
    ...(ecom ? [{ k: "atc", label: "ATC", get: (g) => g.t.atc }, { k: "ic", label: "IC", get: (g) => g.t.ic }, { k: "purchases", label: "Compras", get: (g) => g.t.purchases }] : [{ k: "leads", label: resLabel(acc), get: (g) => resultsOf(g.t, acc) }]),
    { k: "cvr", label: "Taxa de conversão", get: (g) => conv(g).v, unit: "%", tip: "compras (ou leads) / LPV x 100" },
    ...(ecom ? [{ k: "cpa", label: "CPA", get: (g) => div(g.t.spend, g.t.purchases), unit: cur }, { k: "roas", label: "ROAS", get: (g) => urlRoas(g.t), unit: "x" }, { k: "aov", label: "AOV", get: (g) => div(g.t.purchaseValue, g.t.purchases), unit: cur }] : [{ k: "cpl", label: costLabel(acc), get: (g) => div(g.t.spend, resultsOf(g.t, acc)), unit: cur }]),
  ];
  const st = TK.st("urls", { sort: "spend", dir: -1 });
  TK.use("urls", cols, () => NS.urlSection(acc, ST.trees[VIEWS.conta.treeKey()] || tr, rangeFor(acc)));
  const rows = TK.apply(G.groups, cols, st, { pin: (g) => g.none });
  const full = !!ST.ui.urlFull;
  const mark = (g) => (g.multi ? h` <span class="badge-x" title="contém várias URLs, atribuído à primeira">${icon("alert")} várias URLs</span>` : "");
  const sm = (g) => (!g.none && smallShare(g.t.spend, G.base) ? h` <span class="badge-x small-s" title="Menos de ${ST.settings.smallSharePct}% do gasto do período">amostra pequena</span>` : "");
  const cvrCell = (g) => { const ci = conv(g); if (ci.v === null) return h`-`; const small = smallConv(ci); return h`<span class="${small ? "muted" : ""}" title="${convDef(acc, ci)}">${fmt.pct(ci.v)}${ci.base === "clicks" ? " (cliques)" : ""}</span>${small ? h` <span class="badge-x small-s" title="Menos de ${ST.settings.smallLpv} LPV ou de ${ST.settings.smallConv} conversões">amostra pequena</span>` : ""}`; };
  const destCell = (g) => g.none ? h`<span class="muted">${g.display}</span>${g.unread ? h`<small class="muted"> · ${g.unread} criativo(s) ainda não lido(s)</small>` : ""}` : h`${g.href ? h`<a href="${g.href}" target="_blank" rel="noopener" title="${g.display}">${g.display}</a>` : h`<span title="${g.display}">${g.display}</span>`}${best.key === g.key ? h` <span class="badge-x win" title="Pelo menos ${ST.settings.bestPageSharePct}% do gasto e ${ST.settings.bestPageMinConv} ${ecom ? "compras" : "conversões"}; vence pelo ${best.kpi.toUpperCase()} da conta">Melhor página</span>` : ""}${mark(g)}${sm(g)}`;
  const inner = (g, c) => {
    if (c.k === "dest") return destCell(g);
    if (c.k === "cvr") return cvrCell(g);
    const v = c.get(g);
    return c.k === "spend" || c.k === "cpa" || c.k === "aov" || c.k === "cpl" ? fmt.money(v, cur) : c.k === "share" ? fmt.pct(v, 1) : c.k === "roas" ? fmt.ratio(v) : fmt.int(v);
  };
  const cell = (g, c) => (c.k === "dest" ? h`<td class="lft dest"><span class="dtxt" translate="no">${inner(g, c)}</span><button type="button" class="btn sm ghost xrow" data-xrow aria-label="Mostrar a URL inteira">↔</button></td>` : h`<td>${inner(g, c)}</td>`);
  const covPct = G.base > 0 ? (G.spendUrl / G.base) * 100 : null;
  const none = G.groups.find((g) => g.none);
  const cut = G.sumAds < G.base * 0.99 || tr.ad.more || tr.ad.cutByTime;
  setHTML(box, h`<p class="cov"><b>${fmt.int(G.withUrl)} de ${fmt.int(G.ads)} anúncios com URL, cobrindo ${fmt.pct(covPct, 1)} do gasto do período.</b>${none ? h` <span class="muted">Sem URL: ${fmt.pct(share(none), 1)}.</span>` : ""}</p>
    ${cut ? h`<div class="warn-box small"><b>Lista cortada</b><span>${fmt.int(G.ads)} anúncios lidos${tr.ad.more || tr.ad.cutByTime ? " (o Meta tem mais)" : ""}, cobrindo ${fmt.pct(G.base > 0 ? (G.sumAds / G.base) * 100 : null, 1)} do gasto do período.</span></div>` : ""}
    ${tr.ad.mode === "active" ? h`<div class="warn-box small"><b>Leitura parcial: só objetos ativos</b><span>O Meta recusou a leitura completa desta conta. Anúncio pausado que gastou no período pode ter ficado de fora.</span></div>` : ""}
    ${G.unread ? h`<p class="note">${fmt.int(G.unread)} criativo(s) ainda não lido(s): entram em "Sem URL" até a leitura terminar.</p>` : ""}
    ${best.key === null && G.groups.some((g) => !g.none) ? h`<p class="note">Nenhuma página com volume suficiente para o selo "Melhor página" (pelo menos ${ST.settings.bestPageSharePct}% do gasto e ${ST.settings.bestPageMinConv} ${ecom ? "compras" : "conversões"}).</p>` : ""}
    <div data-tk="urls">${TK.bar("urls", cols, st, { extra: h`<button type="button" class="btn sm ghost" id="url-full" aria-pressed="${full}">${full ? "Compacta" : "Expandida"}</button>` })}
    <div class="scroll urltbl${full ? " full" : ""}"><table class="tbl"><thead><tr>${cols.map((c) => TK.th("urls", c, st))}</tr></thead><tbody>${rows.map((g) => h`<tr class="${g.none ? "none-row" : ""}">${cols.map((c) => cell(g, c))}</tr>`)}</tbody></table></div>
    <div class="urlcards">${rows.map((g) => h`<article class="ucard${g.none ? " none-row" : ""}"><div class="u1" translate="no">${destCell(g)}</div><div class="kv">${cols.filter((c) => c.k !== "dest").map((c) => h`<div><span>${c.label}</span><b>${inner(g, c)}</b></div>`)}</div></article>`)}</div></div>
    <p class="note">Só anúncios com gasto no período. A chave é domínio + caminho, sem nenhum parâmetro (UTMs e url_tags são lidos e guardados, mas não agrupam). Carrossel e asset feed com várias URLs: o resultado do anúncio inteiro vai para a primeira. Taxa de conversão = ${convDef(acc, { base: "lpv" })}. Atribuição: a do próprio ad set.</p>`);
  const fb = $("#url-full");
  if (fb) fb.onclick = () => { ST.ui.urlFull = !ST.ui.urlFull; saveUi(); NS.urlSection(acc, tr, r); };
  box.onclick = (e) => { const x = e.target.closest("[data-xrow]"); if (x) x.closest("tr").classList.toggle("open"); };
};

// ---------- section: dias da semana ----------
const WD_PT = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
NS.dowSection = function dowSection(acc, r) {
  const box = $("#ac-dowbox");
  if (!box) return;
  const cur = acc.currency || "USD";
  const ecom = acc.type === "ecommerce";
  if (r.preset === "today") { setHTML(box, h`<p class="note">Hoje ainda não fechou. Escolha um período de dias fechados para ver os dias da semana.</p>`); return; }
  if (r.pending) { setHTML(box, h`<p class="note">Este período ainda não tem versão final (fecha às ${finalAt(acc)} no fuso da conta).</p>`); return; }
  const days = daysIn(acc, r.since, r.until);
  if (!days.length) { setHTML(box, h`<p class="note">Sem série diária para este período ainda.</p>`); return; }
  const by = {};
  for (const d of days) { const wd = weekdayOf(d.date); (by[wd] ||= []).push(d); }
  const total = days.reduce((s, d) => s + (d.spend || 0), 0);
  const rows = [1, 2, 3, 4, 5, 6, 0].filter((wd) => by[wd]).map((wd) => { const t = sumRows(by[wd]); return { wd, n: by[wd].length, t }; });
  const cost = (x) => div(x.t.spend, resultsOf(x.t, acc));
  const eligible = rows.filter((x) => (resultsOf(x.t, acc) || 0) > 0 && isNum(cost(x)) && !smallShare(x.t.spend, total));
  let best = null, worst = null;
  if (eligible.length >= 2) {
    const sorted = eligible.slice().sort((a, b) => cost(a) - cost(b));
    if (cost(sorted[0]) !== cost(sorted[sorted.length - 1])) { best = sorted[0].wd; worst = sorted[sorted.length - 1].wd; }
  }
  const cols = [
    { k: "wd", label: "Dia", lft: true, num: false, get: (x) => (x.wd + 6) % 7 },
    { k: "n", label: "Dias no período", get: (x) => x.n },
    { k: "spend", label: "Gasto", get: (x) => x.t.spend, unit: cur },
    { k: "share", label: "% do gasto", get: (x) => (total > 0 ? (x.t.spend / total) * 100 : null), unit: "%" },
    { k: "clicks", label: "Cliques no link", get: (x) => x.t.linkClicks },
    { k: "lpv", label: "LPV", get: (x) => x.t.lpv },
    { k: "res", label: ecom ? "Compras" : resLabel(acc), get: (x) => resultsOf(x.t, acc) },
    { k: "cvr", label: "Taxa de conversão", get: (x) => convOf(x.t, acc).v, unit: "%" },
    { k: "cost", label: ecom ? "CPA" : costLabel(acc), get: cost, unit: cur },
    ...(ecom ? [{ k: "roas", label: "ROAS", get: (x) => mval("roas", x.t, acc), unit: "x" }, { k: "aov", label: "AOV", get: (x) => div(x.t.purchaseValue, x.t.purchases), unit: cur }] : []),
  ];
  const st = TK.st("dow", { sort: "wd", dir: 1 });
  TK.use("dow", cols, () => NS.dowSection(acc, rangeFor(acc)));
  const list = TK.apply(rows, cols, st);
  const fmtC = (c, x) => {
    const v = c.get(x);
    if (c.k === "wd") return WD_PT[x.wd];
    if (c.k === "spend" || c.k === "cost" || c.k === "aov") return fmt.money(v, cur);
    if (c.k === "share") return fmt.pct(v, 1);
    if (c.k === "roas") return fmt.ratio(v);
    if (c.k === "cvr") { const ci = convOf(x.t, acc); return ci.v === null ? "-" : fmt.pct(ci.v) + (ci.base === "clicks" ? " (cliques)" : ""); }
    return fmt.int(v);
  };
  const tag = (x) => (x.wd === best ? h` <span class="badge-x win">Melhor dia</span>` : x.wd === worst ? h` <span class="badge-x cut">Pior dia</span>` : "") ;
  const smallTag = (x) => (smallShare(x.t.spend, total) ? h` <span class="badge-x small-s" title="Menos de ${ST.settings.smallSharePct}% do gasto do período">amostra pequena</span>` : "");
  setHTML(box, h`<div data-tk="dow">${TK.bar("dow", cols, st)}
    <div class="scroll"><table class="tbl dowtbl"><thead><tr>${cols.map((c) => TK.th("dow", c, st))}</tr></thead><tbody>${list.map((x) => h`<tr class="${x.wd === best ? "best" : x.wd === worst ? "worst" : ""}">${cols.map((c) => h`<td class="${c.lft ? "lft" : ""}">${fmtC(c, x)}${c.k === "wd" ? h`${tag(x)}${smallTag(x)}` : ""}</td>`)}</tr>`)}</tbody></table></div></div>
    <p class="note">Dias fechados e finais do período (${fmtD(r.since)} a ${fmtD(r.until)}), no fuso da conta. Melhor e pior dia pelo ${ecom ? "CPA" : costLabel(acc)}, só entre dias com resultado e com pelo menos ${ST.settings.smallSharePct}% do gasto; precisa de 2 dias assim com custos diferentes.${best === null ? " Neste período nenhum dia ganhou selo." : ""} Taxa de conversão = ${convDef(acc, { base: "lpv" })}.</p>`);
};
Object.assign(NS, { normUrl, destOf, urlGroups, bestPage, urlRoas });
