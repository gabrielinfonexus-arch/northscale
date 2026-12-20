/* metrics: the single definition of every metric (formula, format, direction).
   Tables, cards, colours, the Watchdog, Help and the AI all read from here. */

// Additive base keys: a period's value is the sum of its days.
const ADD = ["spend", "impressions", "clicks", "linkClicks", "outboundClicks", "lpv", "viewContent", "atc", "ic", "purchases", "purchaseValue", "leads", "results", "resultValue", "postEngagement", "mediaViews", "videoPlays", "plays3s", "thruplays", "p25", "p50", "p75", "p95", "p100", "cont2s"];
// Series kept per day (compact array, fixed order). results = the account's own result event.
const SERIES_KEYS = ["spend", "impressions", "clicks", "linkClicks", "lpv", "viewContent", "atc", "ic", "purchases", "purchaseValue", "leads", "results"];

const sumRows = (rows, keys = ADD) => {
  const t = {};
  for (const k of keys) t[k] = 0;
  let any = false;
  for (const r of rows || []) {
    if (!r) continue;
    any = true;
    for (const k of keys) {
      const v = r[k];
      if (typeof v === "number" && Number.isFinite(v)) t[k] += v;
    }
  }
  t._n = (rows || []).length;
  t._any = any;
  t._agg = true;
  return t;
};

// The account's result count: purchases for e-commerce, its configured result (lead by default) for lead gen.
const resultsOf = (t, acc) => {
  if (!t) return null;
  if (acc && acc.type === "ecommerce") return t.purchases ?? null;
  if (acc && acc.resultEvent && acc.resultEvent.mode === "campaign_results") return t.results ?? null;
  return t.leads ?? null;
};
// Conversion rate: results / LPV, or / link clicks when there is no LPV (marked). Lead gen falls back to
// the Meta "results" field only in aggregates where "lead" came empty. Always sum over sum, never an average of rates.
const convOf = (t, acc) => {
  const out = { v: null, base: null, num: null, den: null, fbResults: false };
  if (!t) return out;
  let n = resultsOf(t, acc);
  if (acc && acc.type !== "ecommerce" && !(acc.resultEvent && acc.resultEvent.mode === "campaign_results") && !(n > 0) && t.results > 0 && t._agg) { n = t.results; out.fbResults = true; }
  out.num = isNum(n) ? n : null;
  if (isNum(t.lpv) && t.lpv > 0) { out.base = "lpv"; out.den = t.lpv; }
  else if (isNum(t.linkClicks) && t.linkClicks > 0) { out.base = "clicks"; out.den = t.linkClicks; }
  if (out.den && isNum(out.num)) out.v = (out.num / out.den) * 100;
  return out;
};
const convDef = (acc, ci) => `${acc && acc.type === "ecommerce" ? "compras" : ci && ci.fbResults ? "results (o campo lead veio vazio)" : "leads"} / ${ci && ci.base === "clicks" ? "cliques no link (sem LPV)" : "LPV"} x 100`;
// Small sample (configurable): a conversion rate on few LPV or few conversions, or a row with a thin share of the spend.
const smallConv = (ci) => !!ci && ci.v !== null && ((ci.base === "lpv" ? ci.den : 0) < (NS.ST?.settings?.smallLpv ?? 100) || (ci.num || 0) < (NS.ST?.settings?.smallConv ?? 5));
const smallShare = (spend, total) => isNum(total) && total > 0 && (spend || 0) / total * 100 < (NS.ST?.settings?.smallSharePct ?? 3);

const pct = (a, b) => (isNum(a) && isNum(b) && b !== 0 ? (a / b) * 100 : null);
const M = {};
const def = (key, o) => (M[key] = { key, ...o });
// format: money | int | pct | ratio | dec | sec ; dir: up | down | neutral
def("spend", { label: "Amount spent", pt: "Gasto", fmt: "money", dir: "neutral", src: "amount_spent", formula: "Soma do amount_spent do Meta", c: (t) => t.spend });
def("impressions", { label: "Impressions", pt: "Impressões", fmt: "int", dir: "neutral", src: "impressions", formula: "Soma das impressões", c: (t) => t.impressions });
def("reach", { label: "Reach", pt: "Alcance", fmt: "int", dir: "neutral", src: "reach", formula: "Linha da conta do período (não se soma por dia)", c: (t) => t.reach ?? null });
def("frequency", { label: "Frequency", pt: "Frequência", fmt: "dec", dir: "neutral", src: "frequency", formula: "Linha da conta do período", c: (t) => t.frequency ?? null });
def("cpp", { label: "Cost per 1,000 reached", pt: "Custo por mil alcançados", fmt: "money", dir: "down", src: "cpp", formula: "Do Meta (linha do período)", c: (t) => t.cpp ?? null });
def("cpm", { label: "CPM", pt: "CPM", fmt: "money", dir: "down", src: "cpm", formula: "Campo cpm do Meta; sem ele, gasto / impressões x 1000", c: (t) => (isNum(t.metaCpm) ? t.metaCpm : isNum(t.spend) && t.impressions ? (t.spend / t.impressions) * 1000 : null) });
def("clicks", { label: "Clicks (all)", pt: "Cliques (todos)", fmt: "int", dir: "up", src: "clicks", formula: "Soma dos cliques (todos)", c: (t) => t.clicks });
def("ctrAll", { label: "CTR (all)", pt: "CTR (todos)", fmt: "pct", dir: "up", src: "", formula: "Cliques (todos) / impressões x 100", c: (t) => pct(t.clicks, t.impressions) });
def("cpcAll", { label: "CPC (all)", pt: "CPC (todos)", fmt: "money", dir: "down", src: "", formula: "Gasto / cliques (todos)", c: (t) => div(t.spend, t.clicks) });
def("linkClicks", { label: "Link clicks", pt: "Cliques no link", fmt: "int", dir: "up", src: "link_click", formula: "Soma do link_click", c: (t) => t.linkClicks });
def("ctrLink", { label: "CTR (link)", pt: "CTR de link", fmt: "pct", dir: "up", src: "", formula: "link_click / impressões x 100", c: (t) => pct(t.linkClicks, t.impressions) });
def("cpcLink", { label: "CPC (link)", pt: "CPC de link", fmt: "money", dir: "down", src: "", formula: "Gasto / link_click", c: (t) => div(t.spend, t.linkClicks) });
def("uniqueLinkClicks", { label: "Unique link clicks", pt: "Cliques únicos no link", fmt: "int", dir: "up", src: "unique_link_click", formula: "Linha do período (não se soma)", c: (t) => t.uniqueLinkClicks ?? null });
def("outboundClicks", { label: "Outbound clicks", pt: "Cliques de saída", fmt: "int", dir: "up", src: "outbound_clicks", formula: "Soma dos outbound_clicks", c: (t) => t.outboundClicks ?? null });
def("lpv", { label: "Landing page views", pt: "LPV", fmt: "int", dir: "up", src: "omni_landing_page_view", formula: "Soma do omni_landing_page_view", c: (t) => t.lpv });
def("costLpv", { label: "Cost per LPV", pt: "Custo por LPV", fmt: "money", dir: "down", src: "", formula: "Gasto / LPV", c: (t) => div(t.spend, t.lpv) });
def("viewContent", { label: "Content views", pt: "ViewContent", fmt: "int", dir: "up", src: "omni_view_content", formula: "Soma do omni_view_content", c: (t) => t.viewContent });
def("costVc", { label: "Cost per ViewContent", pt: "Custo por ViewContent", fmt: "money", dir: "down", src: "", formula: "Gasto / ViewContent", c: (t) => div(t.spend, t.viewContent) });
def("atc", { label: "Adds to cart", pt: "ATC", fmt: "int", dir: "up", src: "omni_add_to_cart", formula: "Soma do omni_add_to_cart", c: (t) => t.atc });
def("costAtc", { label: "Cost per ATC", pt: "Custo por ATC", fmt: "money", dir: "down", src: "", formula: "Gasto / ATC (ou cost_per_omni_add_to_cart do Meta na árvore)", c: (t) => t.metaCostAtc ?? div(t.spend, t.atc) });
def("ic", { label: "Checkouts initiated", pt: "IC", fmt: "int", dir: "up", src: "omni_initiated_checkout", formula: "Soma do omni_initiated_checkout", c: (t) => t.ic });
def("costIc", { label: "Cost per IC", pt: "Custo por IC", fmt: "money", dir: "down", src: "", formula: "Gasto / IC (ou cost_per_omni_initiated_checkout do Meta na árvore)", c: (t) => t.metaCostIc ?? div(t.spend, t.ic) });
def("purchases", { label: "Purchases", pt: "Compras", fmt: "int", dir: "up", src: "omni_purchase", formula: "Soma do omni_purchase", c: (t) => t.purchases });
def("cpa", { label: "Cost per purchase", pt: "Custo por compra (CPA)", fmt: "money", dir: "down", src: "", formula: "Gasto / omni_purchase", c: (t) => div(t.spend, t.purchases) });
def("purchaseValue", { label: "Purchases conversion value", pt: "Valor das compras", fmt: "money", dir: "up", src: "omni_purchase_values", formula: "Soma do omni_purchase_values", c: (t) => t.purchaseValue });
def("roas", { label: "Purchase ROAS", pt: "ROAS", fmt: "ratio", dir: "up", src: "", formula: "Valor das compras omni / gasto (calculado por nós em todos os níveis; o purchase_roas do Meta aparece no tooltip). Configurável em Targets.", c: (t) => (NS.ST && NS.ST.settings && NS.ST.settings.roasSource === "meta" && isNum(t.metaRoas) ? t.metaRoas : div(t.purchaseValue, t.spend)) });
def("webRoas", { label: "Website purchase ROAS", pt: "ROAS do site", fmt: "ratio", dir: "up", src: "website_purchase_roas", formula: "Do Meta (linha do período)", c: (t) => t.webRoas ?? null });
def("aov", { label: "AOV", pt: "Ticket médio (AOV)", fmt: "money", dir: "up", src: "", formula: "Valor das compras / compras", c: (t) => div(t.purchaseValue, t.purchases) });
def("cvr", { label: "Conversion rate", pt: "Taxa de conversão", fmt: "pct", dir: "up", src: "", formula: "Compras (ou leads) / LPV x 100. Sem LPV e com cliques: / cliques no link, marcado (cliques). Soma do numerador / soma do denominador no recorte.", c: (t, a) => convOf(t, a).v });
def("leads", { label: "Leads", pt: "Leads", fmt: "int", dir: "up", src: "lead", formula: "Soma do lead (site + formulários do Meta)", c: (t) => t.leads });
def("results", { label: "Results", pt: "Resultados", fmt: "int", dir: "up", src: "", formula: "Compras omni (e-commerce) ou o evento de resultado da conta (lead gen)", c: (t, a) => resultsOf(t, a) });
def("cpl", { label: "Cost per lead", pt: "CPL", fmt: "money", dir: "down", src: "", formula: "Gasto / resultados da conta", c: (t, a) => div(t.spend, resultsOf(t, a)) });
def("metaCpr", { label: "Cost per result", pt: "Custo por resultado (Meta)", fmt: "money", dir: "down", src: "cost_per_result", formula: "cost_per_result do Meta", c: (t) => t.metaCpr ?? null });
def("uniqueCtr", { label: "Unique CTR (link)", pt: "CTR único (link)", fmt: "pct", dir: "up", src: "unique_link_clicks_ctr", formula: "Do Meta: pessoas que clicaram no link / pessoas alcançadas", c: (t) => t.uniqueCtr ?? null });
def("outboundCtr", { label: "Outbound CTR", pt: "CTR de saída", fmt: "pct", dir: "up", src: "outbound_clicks_ctr", formula: "Do Meta; sem ele, cliques de saída / impressões x 100", c: (t) => t.outboundCtr ?? pct(t.outboundClicks, t.impressions) });
def("postReactions", { label: "Post reactions", pt: "Reações", fmt: "int", dir: "up", src: "post_reaction", formula: "Do Meta", c: (t) => t.postReactions ?? null });
def("comments", { label: "Post comments", pt: "Comentários", fmt: "int", dir: "up", src: "comment", formula: "Do Meta", c: (t) => t.comments ?? null });
def("postSaves", { label: "Post saves", pt: "Salvamentos", fmt: "int", dir: "up", src: "post_save", formula: "Do Meta", c: (t) => t.postSaves ?? null });
def("postShares", { label: "Post shares", pt: "Compartilhamentos", fmt: "int", dir: "up", src: "post_shares", formula: "Do Meta (campanha, ad set e conta; não existe no anúncio)", c: (t) => t.postShares ?? null });
def("postEngagement", { label: "Post engagements", pt: "Engajamento", fmt: "int", dir: "up", src: "post_engagement", formula: "Soma", c: (t) => t.postEngagement ?? null });
def("mediaViews", { label: "Views", pt: "Visualizações", fmt: "int", dir: "up", src: "media_views", formula: "Soma", c: (t) => t.mediaViews ?? null });
def("hookRate", { label: "Hook rate", pt: "Hook rate", fmt: "pct", dir: "up", src: "", formula: "Views de 3 s / impressões x 100. No anúncio, views de 3 s = gasto / custo por view de 3 s do Meta (aprox.)", c: (t) => pct(t.plays3s, t.impressions), adOnly: true });
def("holdRate", { label: "Hold rate", pt: "Hold rate", fmt: "pct", dir: "up", src: "", formula: "ThruPlays / views de 3 s x 100", c: (t) => pct(t.thruplays, t.plays3s), adOnly: true });
def("thruplays", { label: "ThruPlays", pt: "ThruPlays", fmt: "int", dir: "up", src: "video_thruplay_watched_actions", formula: "Do Meta", c: (t) => t.thruplays ?? null, adOnly: true });
def("costThruplay", { label: "Cost per ThruPlay", pt: "Custo por ThruPlay", fmt: "money", dir: "down", src: "cost_per_thruplay", formula: "Do Meta", c: (t) => t.costThruplay ?? div(t.spend, t.thruplays), adOnly: true });
def("avgWatch", { label: "Average play time", pt: "Tempo médio assistido", fmt: "sec", dir: "up", src: "video_avg_time_watched_actions", formula: "Do Meta", c: (t) => t.avgWatch ?? null, adOnly: true });
def("cont2s", { label: "2-second continuous plays", pt: "2 s contínuos", fmt: "int", dir: "up", src: "video_continuous_2_sec_watched_actions", formula: "Do Meta", c: (t) => t.cont2s ?? null, adOnly: true });
for (const p of [25, 50, 75, 95, 100]) def("ret" + p, { label: `Retention ${p}%`, pt: `Retenção ${p}%`, fmt: "pct", dir: "up", src: `video_p${p}_watched_actions`, formula: `video_p${p}_watched_actions / views de 3 s x 100 (% das views de 3 s)`, c: (t) => pct(t["p" + p], t.plays3s), adOnly: true });

const mval = (key, t, acc) => {
  const m = M[key];
  if (!m || !t) return null;
  const v = m.c(t, acc);
  return isNum(v) ? v : null;
};
const mfmt = (key, v, cur) => {
  const m = M[key];
  if (!m) return fmt.dec(v);
  switch (m.fmt) {
    case "money": return fmt.money(v, cur);
    case "int": return fmt.int(v);
    case "pct": return fmt.pct(v);
    case "ratio": return fmt.ratio(v);
    case "sec": return fmt.sec(v);
    default: return fmt.dec(v);
  }
};
// Colour rule: green when better, red when worse, grey when |change| < threshold or neutral.
const compare = (key, cur, prev, thresholdPct = 2) => {
  const m = M[key];
  if (!isNum(cur) || !isNum(prev) || prev === 0) return { d: null, tone: "flat" };
  const d = (cur - prev) / Math.abs(prev);
  if (!m || m.dir === "neutral" || Math.abs(d) * 100 < thresholdPct) return { d, tone: "flat" };
  const better = m.dir === "up" ? d > 0 : d < 0;
  return { d, tone: better ? "good" : "bad" };
};
const deltaHTML = (key, cur, prev, cur2, thr) => {
  const c = compare(key, cur, prev, thr);
  if (c.d === null) return h`<span class="dl flat" title="Sem base de comparação">-</span>`;
  const tiny = Math.abs(c.d) < 0.0005;
  const ic = tiny ? "flat" : c.d > 0 ? "up" : "down";
  const label = c.tone === "good" ? "melhorou" : c.tone === "bad" ? "piorou" : "estável";
  return h`<span class="dl ${c.tone}" title="${label}: antes ${mfmt(key, prev, cur2)}">${icon(ic)}${tiny ? fmt.pct(0, 1) : fmt.signedPct(c.d)}</span>`;
};

Object.assign(NS, { M, ADD, SERIES_KEYS, sumRows, resultsOf, convOf, convDef, smallConv, smallShare, mval, mfmt, compare, deltaHTML });
