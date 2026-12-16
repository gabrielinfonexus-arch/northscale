/* Data: the dense table. Core by day/week/month/year and Meta breakdowns, on demand and cached. */

const DATA_TABS = [
  ["core", "Core"], ["campaigns", "Campaigns"], ["adsets", "Ad Sets"], ["ads", "Ads"], ["creatives", "Ad Creatives"],
  ["age", "Age"], ["gender", "Gender"], ["placements", "Placements"], ["countries", "Countries"], ["audience", "Audience Types"],
  ["hour", "Hour of Day"], ["dow", "Day of Week"], ["landing", "Landing Destination"],
];
const BREAKDOWN = { age: ["age"], gender: ["gender"], placements: ["publisher_platform", "platform_position"], countries: ["country"], audience: ["user_segment_key"], hour: ["hourly_stats_aggregated_by_advertiser_time_zone"] };
const CORE_COLS = [
  ["spend", "SPEND"], ["purchaseValue", "AD REVENUE"], ["linkClicks", "CLICKS"], ["impressions", "IMPR."], ["purchases", "CONV."], ["atc", "ATC"], ["ic", "IC"], ["results", "RESULTS"], ["resultsVal", "RESULTS VAL."],
  ["roas", "ROAS"], ["cpa", "CPA"], ["cpl", "CPL"], ["ctrLink", "CTR"], ["cpcLink", "CPC"], ["cpm", "CPM"], ["cvr", "CVR"], ["aov", "AOV"], ["lpv", "LPV"], ["viewContent", "VC"], ["clicks", "CLICKS (ALL)"],
];
const CORE_DEFAULT = ["spend", "purchaseValue", "linkClicks", "impressions", "purchases", "atc", "ic", "results", "resultsVal"];
// value of a core column for a totals object (mixed accounts: results are each account's own result event)
const coreVal = (k, t) => {
  if (k === "results") return t._results ?? null;
  if (k === "resultsVal") return t._resultsVal ?? null;
  if (k === "cpl") return div(t.spend, t._results);
  if (k === "cvr") return isNum(t._results) && t.linkClicks ? (t._results / t.linkClicks) * 100 : null;
  return mval(k, t);
};
const coreFmt = (k, v, cur) => (k === "results" ? fmt.int(v) : k === "resultsVal" ? fmt.money(v, cur) : k === "cpl" ? fmt.money(v, cur) : mfmt(k, v, cur));
const coreDir = (k) => (k === "results" || k === "resultsVal" ? "up" : k === "cpl" ? "down" : M[k] ? M[k].dir : "neutral");
const bucketOf = (d, g) => (g === "week" ? isoWeekStart(d) : g === "month" ? monthKey(d) : g === "year" ? d.slice(0, 4) : d);
const bucketLabel = (b, g) => (g === "week" ? `semana de ${fmtD(b)}` : g === "month" ? fmtD(b + "-01", { month: "short", year: "numeric" }) : g === "year" ? b : `${fmtWeekday(b)} ${fmtDLong(b)}`);

// CSV download through the downloads capability (values are quoted; numbers stay raw).
NS.downloadCSV = async (name, header, rows) => {
  const q = (v) => { const s = v === null || v === undefined ? "" : String(v); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const text = [header.map(q).join(","), ...rows.map((r) => r.map(q).join(","))].join("\n");
  const dl = await capUse("downloads");
  if (!dl) { toast("Baixar arquivos não está disponível nesta visualização.", "bad"); return; }
  try { await dl.save({ filename: name, data: "﻿" + text }); }
  catch (e) { if (e && e.code !== "declined") toast("Não deu para baixar o arquivo.", "bad"); }
};

view("data", {
  title: "Data",
  ctrls: ["acc", "accAll", "gran", "period", "cmp"],
  noToday: true,
  st() {
    const d = (ST.ui.data ||= {});
    d.tab ||= "core";
    d.platform ||= "meta";
    d.cols ||= CORE_DEFAULT.slice();
    d.color ||= "cmp";
    d.exp ||= {};
    return d;
  },
  scope() {
    const one = ST.byId[ST.ui.accId];
    const list = one ? [one] : ST.accounts.filter((a) => ST.series[a.id] && ST.series[a.id].rows);
    const cur = one ? one.currency || "USD" : "USD";
    const used = list.filter((a) => (a.currency || "USD") === cur);
    const left = list.filter((a) => (a.currency || "USD") !== cur);
    return { one, accs: used, left, cur };
  },
  range(scope) {
    const accs = scope.one ? [scope.one] : scope.accs.length ? scope.accs : ST.accounts;
    if (!accs.length) return null;
    // all accounts: the earliest "yesterday" across time zones, so every day is complete everywhere
    const base = accs.reduce((m, a) => (yday(a) < yday(m) ? a : m), accs[0]);
    const k = ST.ui.period === "today" ? "7d" : ST.ui.period;
    return rangeFor(base, k);
  },
  render(el) {
    const d = this.st();
    setHTML(el, h`
      <div class="row scroll" role="tablist" aria-label="Plataforma">${[["all", "All Platforms"], ["meta", "Meta"], ["google", "Google"], ["shopify", "Shopify"], ["other", "Other Revenue"]].map(([k, l]) => h`<button class="btn sm ${d.platform === k || (k === "all" && d.platform === "all") ? "pri" : "ghost"}" type="button" role="tab" data-plat="${k}" aria-selected="${d.platform === k}" ${["google", "shopify", "other"].includes(k) ? "disabled title='Em breve'" : ""}>${l}${["google", "shopify", "other"].includes(k) ? " · em breve" : ""}</button>`)}</div>
      <div class="row scroll" role="tablist" aria-label="Visão">${DATA_TABS.map(([k, l]) => h`<button class="btn sm ${d.tab === k ? "pri" : ""}" type="button" role="tab" data-tab="${k}" aria-selected="${d.tab === k}">${l}</button>`)}</div>
      <div id="dt-body" class="stack"></div>`);
    el.onclick = (e) => {
      const t = e.target.closest("[data-tab]");
      if (t) { d.tab = t.dataset.tab; saveUi(); this.render(el); return; }
      const p = e.target.closest("[data-plat]");
      if (p && !p.disabled) { d.platform = p.dataset.plat === "all" ? "all" : "meta"; saveUi(); this.render(el); }
    };
    this.body();
  },
  body() {
    const d = this.st();
    const box = $("#dt-body");
    if (!box) return;
    try {
      if (d.tab === "core") return this.core(box);
      if (d.tab === "dow") return this.dow(box);
      const sc = this.scope();
      if (!sc.one) { setHTML(box, h`<div class="info-box"><b>Escolha uma conta</b><span>Esta visão lê o Meta de uma conta por vez. Use o seletor de conta no topo.</span></div>`); return; }
      if (readability(sc.one).ok !== true) { setHTML(box, h`<div class="gray-box"><b>Sem leitura pelo Meta</b><span>${readability(sc.one).why || ""}</span></div>`); return; }
      if (BREAKDOWN[d.tab]) return this.breakdown(box, sc.one, d.tab);
      if (["campaigns", "adsets", "ads"].includes(d.tab)) return this.level(box, sc.one, d.tab);
      if (d.tab === "creatives") return this.creatives(box, sc.one);
      if (d.tab === "landing") return this.landing(box, sc.one);
    } catch (e) {
      console.error(e);
      setHTML(box, h`<div class="err-box"><b>Esta visão falhou.</b><span>${String(e && e.message)}</span></div>`);
    }
  },
  // ---------- Core ----------
  core(box) {
    const d = this.st();
    const sc = this.scope();
    const r = this.range(sc);
    if (!r || !sc.accs.length) { setHTML(box, h`<p class="note">Sem série diária lida ainda.</p>`); return; }
    const cr = cmpRangeFor(sc.one || sc.accs[0], r);
    const g = ST.ui.gran;
    const per = {}; // bucket -> {acc -> totals}
    const add = (into, acc, day) => {
      for (const k of ADD) if (isNum(day[k])) into[k] = (into[k] || 0) + day[k];
      const res = resultsOf(day, acc) || 0;
      into._results = (into._results || 0) + res;
      if (acc.type === "ecommerce") into._resultsVal = (into._resultsVal || 0) + (day.purchaseValue || 0);
    };
    const tot = {}, ctot = {};
    for (const acc of sc.accs) {
      for (const day of daysIn(acc, r.since, r.until)) {
        const b = bucketOf(day.date, g);
        const row = ((per[b] ||= {})[acc.id] ||= {});
        add(row, acc, day);
        add(tot, acc, day);
      }
      if (cr) for (const day of daysIn(acc, cr.since, cr.until)) add(ctot, acc, day);
    }
    const buckets = Object.keys(per).sort();
    const rows = buckets.map((b) => {
      const t = {};
      for (const accT of Object.values(per[b])) for (const [k, v] of Object.entries(accT)) t[k] = (t[k] || 0) + v;
      return { b, t, n: Object.keys(per[b]).length };
    });
    const sort = d.sort || { k: "b", dir: -1 };
    rows.sort(sort.k === "b" ? by((x) => x.b, sort.dir) : by((x) => coreVal(sort.k, x.t), sort.dir));
    // comparison per row: the same bucket shifted by the comparison offset (days only)
    const shift = cr ? daysBetween(cr.since, r.since) : null;
    const cmpRow = (b) => {
      if (shift === null || g !== "day") return null;
      const db = addDays(b, -shift);
      const t = {};
      for (const acc of sc.accs) for (const day of daysIn(acc, db, db)) add(t, acc, day);
      return Object.keys(t).length ? t : null;
    };
    const cols = CORE_COLS.filter(([k]) => d.cols.includes(k));
    const one = sc.one;
    const tg = one ? one.targets || {} : {};
    const tone = (k, v, prev) => {
      if (d.color === "cmp" && prev) {
        const dir = coreDir(k);
        const pv = coreVal(k, prev);
        if (dir === "neutral" || !isNum(v) || !isNum(pv) || pv === 0) return "";
        const dd = (v - pv) / Math.abs(pv);
        if (Math.abs(dd) * 100 < ST.settings.thresholdPct) return "";
        return (dir === "up" ? dd > 0 : dd < 0) ? "c-good" : "c-bad";
      }
      if (d.color === "target" && one) {
        if ((k === "cpa" || k === "cpl") && isNum(v)) return costCls(one, v);
        if (k === "roas") return roasCls(one, v);
      }
      return "";
    };
    const cur = sc.cur;
    const q = (d.q || "").trim().toLowerCase();
    setHTML(box, h`
      <div class="row"><input class="inp" type="search" id="dt-q" placeholder="Filtrar contas nas linhas abertas" aria-label="Filtrar contas" value="${d.q || ""}" style="max-width:280px">
        <button class="btn sm" type="button" id="dt-cols">Colunas</button>
        <div class="seg" role="group" aria-label="Cor"><button type="button" data-color="cmp" aria-pressed="${d.color === "cmp"}">Cor vs comparação</button><button type="button" data-color="target" aria-pressed="${d.color === "target"}" ${one ? "" : "disabled title='Escolha uma conta'"}>Cor vs meta</button><button type="button" data-color="none" aria-pressed="${d.color === "none"}">Sem cor</button></div>
        <span class="spacer"></span><button class="btn sm" type="button" id="dt-csv">${icon("download")}Exportar CSV</button></div>
      <p class="note">${one ? accLabel(one) : `${sc.accs.length} conta(s) com série lida`} · ${fmtDLong(r.since)} a ${fmtDLong(r.until)} · por ${({ day: "dia", week: "semana", month: "mês", year: "ano" })[g]}${sc.left.length ? ` · fora da soma por moeda diferente (sem conversão na v1): ${sc.left.map(accLabel).join(", ")}` : ""}${!one ? " · contas sem leitura não entram como zero" : ""}</p>
      <div class="card"><div class="scroll"><table class="tbl" id="dt-tbl"><thead><tr><th class="sortable" data-sort="b" aria-sort="${sort.k === "b" ? (sort.dir > 0 ? "ascending" : "descending") : "none"}">DATE</th>${cols.map(([k, l]) => h`<th class="sortable" data-sort="${k}" aria-sort="${sort.k === k ? (sort.dir > 0 ? "ascending" : "descending") : "none"}">${l}</th>`)}</tr></thead>
        <tbody>${rows.map((x) => {
          const prev = d.color === "cmp" ? cmpRow(x.b) : null;
          const open = d.exp[x.b];
          const sub = open ? Object.entries(per[x.b]).filter(([id]) => !q || accLabel(ST.byId[id]).toLowerCase().includes(q)).map(([id, t]) => h`<tr class="subrow"><td class="lft small" style="padding-left:28px">${accLabel(ST.byId[id])}</td>${cols.map(([k]) => h`<td class="small">${coreFmt(k, coreVal(k, t), cur)}</td>`)}</tr>`) : "";
          return h`<tr class="click" data-b="${x.b}"><td class="lft"><b>${bucketLabel(x.b, g)}</b> <span class="muted small">${open ? "▾" : "▸"} (${x.n} ${x.n === 1 ? "record" : "records"})</span></td>${cols.map(([k]) => h`<td class="${tone(k, coreVal(k, x.t), prev)}">${coreFmt(k, coreVal(k, x.t), cur)}</td>`)}</tr>${sub}`;
        })}</tbody>
        <tfoot><tr><td class="lft">Total</td>${cols.map(([k]) => h`<td class="${d.color === "cmp" && cr ? tone(k, coreVal(k, tot), ctot) : ""}">${coreFmt(k, coreVal(k, tot), cur)}</td>`)}</tr>
        ${cr ? h`<tr><td class="lft muted small">${cr.label} (${fmtD(cr.since)} a ${fmtD(cr.until)})</td>${cols.map(([k]) => h`<td class="muted small">${coreFmt(k, coreVal(k, ctot), cur)}</td>`)}</tr>` : ""}</tfoot></table></div></div>`);
    $("#dt-q").oninput = debounce((e) => { d.q = e.target.value; saveUi(); this.core(box); $("#dt-q").focus(); }, 250);
    for (const b of $$("[data-color]", box)) b.onclick = () => { d.color = b.dataset.color; saveUi(); this.core(box); };
    $("#dt-cols").onclick = (e) => this.colPicker(e.currentTarget, box);
    box.onclick = (e) => {
      const th = e.target.closest("th[data-sort]");
      if (th) { const k = th.dataset.sort; d.sort = { k, dir: d.sort && d.sort.k === k ? -d.sort.dir : -1 }; saveUi(); this.core(box); return; }
      const tr = e.target.closest("tr[data-b]");
      if (tr) { d.exp[tr.dataset.b] = !d.exp[tr.dataset.b]; saveUi(); this.core(box); }
    };
    $("#dt-csv").onclick = () => NS.downloadCSV(`northscale-core-${one ? slug(accLabel(one)) : "todas"}-${r.since}-${r.until}.csv`, ["date", "account", ...cols.map((c) => c[1])],
      rows.flatMap((x) => Object.entries(per[x.b]).map(([id, t]) => [x.b, accLabel(ST.byId[id]), ...cols.map(([k]) => { const v = coreVal(k, t); return isNum(v) ? +v.toFixed(4) : ""; })])));
  },
  colPicker(btn, box) {
    const d = this.st();
    openPop(btn, h`<p class="pop-grp">Colunas</p>${CORE_COLS.map(([k, l]) => h`<label class="pop-item"><input type="checkbox" data-col="${k}" ${d.cols.includes(k) ? "checked" : ""}> ${l}</label>`)}<div class="pop-foot"><button class="btn sm" type="button" id="cp-reset">Voltar ao padrão</button></div>`, (p) => {
      p.onchange = (e) => {
        const k = e.target.dataset.col;
        if (!k) return;
        d.cols = e.target.checked ? uniq([...d.cols, k]) : d.cols.filter((x) => x !== k);
        d.cols = CORE_COLS.map((c) => c[0]).filter((x) => d.cols.includes(x));
        saveUi();
        this.core(box);
      };
      p.querySelector("#cp-reset").onclick = () => { d.cols = CORE_DEFAULT.slice(); saveUi(); closePop(); this.core(box); };
    });
  },
  // ---------- Day of week (from the daily series, no extra call) ----------
  dow(box) {
    const sc = this.scope();
    const r = this.range(sc);
    if (!r || !sc.accs.length) { setHTML(box, h`<p class="note">Sem série diária lida ainda.</p>`); return; }
    const W = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
    const agg = W.map(() => ({ spend: 0, _results: 0, purchaseValue: 0, linkClicks: 0, impressions: 0, days: 0 }));
    for (const acc of sc.accs) for (const day of daysIn(acc, r.since, r.until)) {
      const a = agg[weekdayOf(day.date)];
      a.spend += day.spend || 0; a._results += resultsOf(day, acc) || 0; a.purchaseValue += day.purchaseValue || 0; a.linkClicks += day.linkClicks || 0; a.impressions += day.impressions || 0;
    }
    const nDays = W.map((_, i) => { let c = 0; for (let x = r.since; x <= r.until; x = addDays(x, 1)) if (weekdayOf(x) === i) c++; return c; });
    const ecom = sc.accs.every((a) => a.type === "ecommerce");
    this.segTable(box, W.map((w, i) => ({ seg: w, t: { ...agg[i], purchases: ecom ? agg[i]._results : undefined }, extra: `${nDays[i]} dia(s)` })), { cur: sc.cur, ecom, label: "Dia da semana", acc: sc.one, note: `${fmtDLong(r.since)} a ${fmtDLong(r.until)} · somado da série diária${sc.one ? "" : " de todas as contas lidas"}` });
  },
  // ---------- Breakdowns ----------
  async breakdown(box, acc, tab) {
    const r = this.range({ one: acc, accs: [acc] });
    const key = `${acc.id}|bd|${tab}|${rangeKey(r)}`;
    const ecom = acc.type === "ecommerce";
    const fields = ["amount_spent", "impressions", "link_click", "clicks", ...(ecom ? ["omni_purchase", "omni_purchase_values", "omni_add_to_cart"] : ["lead"])];
    const cache = (NS.bd ||= {});
    const draw = () => {
      const c = cache[key];
      if (!c || c.loading) { setHTML(box, h`<p class="upd spin">Lendo o breakdown no Meta (${BREAKDOWN[tab].join(" + ")})...</p>`); return; }
      if (c.err) { setHTML(box, h`<div class="err-box"><b>O Meta não devolveu este breakdown.</b><span>${c.err}</span>${tab === "audience" ? h`<span>${this.audienceHelp(acc)}</span>` : ""}<button class="btn sm" type="button" id="bd-retry">Tentar de novo</button></div>`); $("#bd-retry").onclick = () => { delete cache[key]; this.breakdown(box, acc, tab); }; return; }
      const rows = c.rows;
      if (tab === "audience") return this.audience(box, acc, rows, r);
      if (tab === "hour") return this.hour(box, acc, rows, r);
      const segName = (x) => tab === "placements" ? `${x._raw.publisher_platform || "-"} · ${x._raw.platform_position || "-"}` : String(x._raw[BREAKDOWN[tab][0]] ?? "-");
      this.segTable(box, rows.map((x) => ({ seg: segName(x), t: { ...x, _results: resultsOf(x, acc) } })), { cur: acc.currency, ecom, label: DATA_TABS.find((t) => t[0] === tab)[1], acc, note: `${accLabel(acc)} · ${fmtDLong(r.since)} a ${fmtDLong(r.until)} · lido ${fmtWhen(c.at)} · fonte Meta via MCP${acc.resultEvent?.mode === "campaign_results" ? ` · nesta conta o resultado (${resLabel(acc, true)}) só vem por campanha, então os resultados por segmento ficam em branco` : ""}` });
    };
    if (!cache[key]) {
      cache[key] = { loading: true };
      draw();
      try {
        const res = await meta.readBreakdown(acc, r, BREAKDOWN[tab], fields, { pri: 1 });
        cache[key] = { rows: res.rows, at: res.storedAt || Date.now() };
      } catch (e) {
        cache[key] = { err: e.message || "erro" };
      }
      if (this.st().tab !== tab || ST.ui.accId !== acc.id || currentKey !== "data") return;
    }
    draw();
  },
  segTable(box, items, o) {
    const cur = o.cur || "USD";
    const total = items.reduce((s, x) => s + (x.t.spend || 0), 0);
    const ecom = o.ecom;
    const metric = ecom ? "roas" : "cost";
    const val = (x) => (ecom ? div(x.t.purchaseValue, x.t.spend) : div(x.t.spend, x.t._results));
    const sorted = items.slice().sort(by((x) => x.t.spend || 0, -1));
    const maxV = Math.max(...sorted.map((x) => val(x) || 0), 0.0001);
    setHTML(box, h`<p class="note">${o.note || ""}</p>
      <div class="card"><div class="ch"><h3>${ecom ? "ROAS" : costLabel(o.acc || {})} e % do gasto por segmento</h3></div><div class="cb stack">${sorted.slice(0, 14).map((x) => h`<div class="fstep"><span>${x.seg}</span><div class="ftrack"><div class="fbar" style="width:${(((val(x) || 0) / maxV) * 100).toFixed(1)}%"></div></div><span class="fv"><b>${ecom ? fmt.ratio(val(x)) : fmt.money(val(x), cur)}</b><small>${fmt.pct(total ? ((x.t.spend || 0) / total) * 100 : null, 1)} do gasto</small></span></div>`)}</div></div>
      <div class="card"><div class="scroll"><table class="tbl"><thead><tr><th>${o.label}</th><th>Gasto</th><th>% do gasto</th><th>${ecom ? "Compras" : resLabel(o.acc || {})}</th><th>${ecom ? "CPA" : costLabel(o.acc || {})}</th>${ecom ? h`<th>Receita</th><th>ROAS</th>` : ""}<th>CTR link</th><th>CPM</th><th>Cliques no link</th></tr></thead>
      <tbody>${sorted.map((x) => h`<tr><td class="lft">${x.seg}${x.extra ? h` <span class="muted small">${x.extra}</span>` : ""}</td><td>${fmt.money(x.t.spend, cur)}</td><td>${fmt.pct(total ? ((x.t.spend || 0) / total) * 100 : null, 1)}</td><td>${fmt.int(x.t._results)}</td><td class="${o.acc ? costCls(o.acc, div(x.t.spend, x.t._results)) : ""}">${fmt.money(div(x.t.spend, x.t._results), cur)}</td>${ecom ? h`<td>${fmt.money(x.t.purchaseValue, cur)}</td><td class="${o.acc ? roasCls(o.acc, div(x.t.purchaseValue, x.t.spend)) : ""}">${fmt.ratio(div(x.t.purchaseValue, x.t.spend))}</td>` : ""}<td>${fmt.pct(mval("ctrLink", x.t))}</td><td>${fmt.money(mval("cpm", x.t), cur)}</td><td>${fmt.int(x.t.linkClicks)}</td></tr>`)}</tbody></table></div></div>
      <div class="row"><button class="btn sm" type="button" id="sg-csv">${icon("download")}Exportar CSV</button></div>`);
    $("#sg-csv").onclick = () => NS.downloadCSV(`northscale-${slug(o.label)}${o.acc ? "-" + slug(accLabel(o.acc)) : ""}.csv`, [o.label, "spend", "results", "cost", "revenue", "roas", "link_clicks", "impressions"], sorted.map((x) => [x.seg, x.t.spend, x.t._results, div(x.t.spend, x.t._results), x.t.purchaseValue ?? "", div(x.t.purchaseValue, x.t.spend) ?? "", x.t.linkClicks, x.t.impressions]));
  },
  audienceHelp(acc) {
    return acc.type === "ecommerce" ? "Se a conta não devolve tipos de público, configure os segmentos em Ads Manager > Configurações de publicidade > Segmentos de público (público engajado e clientes atuais). Sem eles, o mapeamento é pela estrutura: existing = Retention; engaged = públicos de ATC/IC sem compradores; new + engaged = Prospecting excluindo Purchase_730D." : "Os tipos de público fazem mais sentido em contas de e-commerce.";
  },
  audience(box, acc, rows, r) {
    const cur = acc.currency;
    const name = { prospecting: "New", engaged: "Engaged", existing: "Existing", unknown: "Sem segmento" };
    const total = rows.reduce((s, x) => s + (x.spend || 0), 0);
    if (!rows.length || rows.every((x) => !x._raw.user_segment_key)) { setHTML(box, h`<div class="warn-box"><b>Esta conta não devolveu tipos de público.</b><span>${this.audienceHelp(acc)}</span></div>`); return; }
    const seg = Object.fromEntries(rows.map((x) => [x._raw.user_segment_key, x]));
    const nw = seg.prospecting || {}, en = seg.engaged || {};
    const newShare = total ? ((nw.spend || 0) / total) * 100 : null;
    const fp = (nw.purchases || 0) + (en.purchases || 0);
    const fpSpend = (nw.spend || 0) + (en.spend || 0);
    const isMitchell = /mitchell/i.test(acc.client || "");
    setHTML(box, h`<p class="note">${accLabel(acc)} · ${fmtDLong(r.since)} a ${fmtDLong(r.until)} · breakdown user_segment_key do Meta</p>
      ${isNum(newShare) && newShare < ST.settings.newShareMin ? h`<div class="warn-box"><b>New tem pouca fatia do gasto: ${fmt.pct(newShare, 1)}</b><span>Abaixo do limite de ${ST.settings.newShareMin}% (ajustável no Watchdog). A conta está gastando mais com quem já conhece a marca.</span></div>` : ""}
      ${isMitchell ? h`<div class="info-box"><b>Compradores de primeira vez (Engaged + New): ${fmt.int(fp)} compras · CAC ${fmt.money(div(fpSpend, fp), cur)}</b><span>Nas contas Mitchell, Engaged exclui compradores, então Engaged + New = primeira compra. CAC LTV da conta: ${fmt.money(acc.targets?.cacLtv, cur)}.</span></div>` : ""}
      <div class="card"><div class="scroll"><table class="tbl"><thead><tr><th>Tipo de público</th><th>Gasto</th><th>% do gasto</th><th>Receita</th><th>ROAS</th><th>Compras</th><th>CPA</th></tr></thead><tbody>
      ${["prospecting", "engaged", "existing", "unknown"].filter((k) => seg[k]).map((k) => { const x = seg[k]; return h`<tr><td class="lft"><b>${name[k]}</b></td><td>${fmt.money(x.spend, cur)}</td><td>${fmt.pct(total ? (x.spend / total) * 100 : null, 1)}</td><td>${fmt.money(x.purchaseValue, cur)}</td><td>${fmt.ratio(div(x.purchaseValue, x.spend))}</td><td>${fmt.int(x.purchases)}</td><td class="${costCls(acc, div(x.spend, x.purchases))}">${fmt.money(div(x.spend, x.purchases), cur)}</td></tr>`; })}
      </tbody></table></div></div>`);
  },
  async hour(box, acc, rows, r) {
    const cur = acc.currency;
    const hrs = rows.map((x) => ({ seg: String(x._raw.hourly_stats_aggregated_by_advertiser_time_zone || "").slice(0, 5), t: { ...x, _results: resultsOf(x, acc) } })).sort(by((x) => x.seg));
    const total = hrs.reduce((s, x) => s + (x.t.spend || 0), 0);
    const ecom = acc.type === "ecommerce";
    setHTML(box, h`<p class="note">${accLabel(acc)} · ${fmtDLong(r.since)} a ${fmtDLong(r.until)} · hora no fuso da conta (${tzOf(acc) || "-"})</p>
      <div class="card"><div class="ch"><h3>Dia da semana x hora (gasto)</h3><span class="note" id="hm-note"></span></div><div class="cb scroll" id="hm"></div></div>
      <div class="card"><div class="scroll"><table class="tbl"><thead><tr><th>Hora</th><th>Gasto</th><th>% do gasto</th><th>${ecom ? "Compras" : resLabel(acc)}</th><th>${ecom ? "CPA" : costLabel(acc)}</th>${ecom ? h`<th>ROAS</th>` : ""}<th>CTR link</th></tr></thead><tbody>
      ${hrs.map((x) => h`<tr><td class="lft">${x.seg}</td><td>${fmt.money(x.t.spend, cur)}</td><td>${fmt.pct(total ? (x.t.spend / total) * 100 : null, 1)}</td><td>${fmt.int(x.t._results)}</td><td>${fmt.money(div(x.t.spend, x.t._results), cur)}</td>${ecom ? h`<td>${fmt.ratio(div(x.t.purchaseValue, x.t.spend))}</td>` : ""}<td>${fmt.pct(mval("ctrLink", x.t))}</td></tr>`)}</tbody></table></div></div>`);
    // heatmap: daily x hourly, at most the last 14 days of the period (one call)
    const since = daysBetween(r.since, r.until) > 13 ? addDays(r.until, -13) : r.since;
    const hk = `${acc.id}|hm|${since}_${r.until}`;
    const cache = (NS.bd ||= {});
    if (!cache[hk]) {
      setHTML($("#hm"), h`<p class="upd spin">Lendo hora por dia...</p>`);
      try { cache[hk] = (await meta.readBreakdown(acc, { since, until: r.until }, ["hourly_stats_aggregated_by_advertiser_time_zone"], ["amount_spent", ecom ? "omni_purchase" : "lead"], { daily: true, pri: 1 })).rows; }
      catch (e) { cache[hk] = { err: e.message }; }
    }
    const data = cache[hk];
    const hm = $("#hm");
    if (!hm) return;
    if (!Array.isArray(data)) { setHTML(hm, h`<p class="note">Não deu para ler hora por dia: ${data.err}</p>`); return; }
    const grid = Array.from({ length: 7 }, () => Array(24).fill(0));
    for (const x of data) {
      const d = x.date_start, hh = Number(String(x._raw.hourly_stats_aggregated_by_advertiser_time_zone || "").slice(0, 2));
      if (!d || !Number.isFinite(hh)) continue;
      grid[weekdayOf(d)][hh] += x.spend || 0;
    }
    const mx = Math.max(...grid.flat(), 0.0001);
    const W = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
    $("#hm-note").textContent = `${fmtD(since)} a ${fmtD(r.until)}`;
    setHTML(hm, h`<table class="tbl heat" style="min-width:760px"><thead><tr><th></th>${Array.from({ length: 24 }, (_, i) => h`<th>${String(i).padStart(2, "0")}</th>`)}</tr></thead><tbody>${grid.map((row, wd) => h`<tr><td class="lft"><b>${W[wd]}</b></td>${row.map((v, hh) => h`<td style="background:color-mix(in srgb,var(--s1) ${Math.round((v / mx) * 85)}%,transparent);padding:6px 2px" title="${W[wd]} ${String(hh).padStart(2, "0")}h: ${fmt.money(v, cur)}"><span class="sr">${fmt.money(v, cur)}</span></td>`)}</tr>`)}</tbody></table><p class="note">Cor mais forte = mais gasto naquela hora. Passe o mouse para ver o valor.</p>`);
  },
  // ---------- Campaigns / Ad sets / Ads (flat tables) ----------
  async level(box, acc, tab) {
    const lvl = { campaigns: "campaign", adsets: "adset", ads: "ad" }[tab];
    const r = this.range({ one: acc, accs: [acc] });
    const key = `${acc.id}|lvl|${lvl}|${rangeKey(r)}`;
    const cache = (NS.bd ||= {});
    if (!cache[key]) {
      setHTML(box, h`<p class="upd spin">Lendo ${DATA_TABS.find((t) => t[0] === tab)[1]} no Meta...</p>`);
      try { cache[key] = await meta.readTree(acc, r, lvl, { pri: 1, maxPages: lvl === "ad" ? 2 : 1 }); } catch (e) { cache[key] = { err: e.message }; }
      if (this.st().tab !== tab || currentKey !== "data") return;
    }
    const c = cache[key];
    if (c.err) { setHTML(box, h`<div class="err-box"><b>Não deu para ler.</b><span>${c.err}</span></div>`); return; }
    const d = this.st();
    const sort = (d.lsort ||= { k: "spend", dir: -1 });
    const ecom = acc.type === "ecommerce";
    const cols = [["spend", "Gasto"], ["results", ecom ? "Compras" : resLabel(acc)], ["cost", ecom ? "CPA" : costLabel(acc)], ...(ecom ? [["roas", "ROAS"]] : []), ["ctrLink", "CTR link"], ["cpcLink", "CPC link"], ["cpm", "CPM"], ["impressions", "Impressões"], ...(lvl === "ad" ? [["hookRate", "Hook"], ["holdRate", "Hold"]] : [])];
    const v = (x, k) => (k === "results" ? resultsOf(x, acc) : k === "cost" ? div(x.spend, resultsOf(x, acc)) : mval(k, x, acc));
    const rows = c.rows.slice().sort(by((x) => v(x, sort.k), sort.dir));
    const q = (d.lq || "").toLowerCase();
    const shown = rows.filter((x) => !q || String(x.name).toLowerCase().includes(q));
    setHTML(box, h`<div class="row"><input class="inp" type="search" id="lv-q" placeholder="Buscar por nome" value="${d.lq || ""}" style="max-width:280px" aria-label="Buscar"><span class="note">${accLabel(acc)} · ${fmtDLong(r.since)} a ${fmtDLong(r.until)} · ${rows.length} com gasto${c.more ? " (o Meta tem mais: mostrando os de maior gasto)" : ""}</span><span class="spacer"></span><button class="btn sm" type="button" id="lv-csv">${icon("download")}Exportar CSV</button></div>
      <div class="card"><div class="scroll"><table class="tbl" id="lv-tbl"><thead><tr><th>Nome</th><th class="lft">Status</th>${cols.map(([k, l]) => h`<th class="sortable" data-ls="${k}" aria-sort="${sort.k === k ? (sort.dir > 0 ? "ascending" : "descending") : "none"}">${l}</th>`)}</tr></thead>
      <tbody>${shown.map((x) => h`<tr><td class="lft" style="max-width:340px"><b>${x.name}</b>${lvl !== "campaign" ? h`<div class="acc-sub"><a href="${amLink(acc, { campaign: x.campaign_id, adset: lvl === "ad" ? x.adset_id : x.id, ad: lvl === "ad" ? x.id : undefined })}" target="_blank" rel="noopener">Ads Manager ${icon("ext")}</a></div>` : h`<div class="acc-sub"><a href="${amLink(acc, { campaign: x.id })}" target="_blank" rel="noopener">Ads Manager ${icon("ext")}</a></div>`}</td><td class="lft"><span class="chip">${x.effective_status || "-"}</span></td>${cols.map(([k]) => h`<td class="${k === "cost" ? costCls(acc, v(x, k)) : k === "roas" ? roasCls(acc, v(x, k)) : ""}">${k === "results" ? fmt.int(v(x, k)) : k === "cost" ? fmt.money(v(x, k), acc.currency) : mfmt(k, v(x, k), acc.currency)}</td>`)}</tr>`)}</tbody></table></div></div>`);
    $("#lv-q").oninput = debounce((e) => { d.lq = e.target.value; saveUi(); this.level(box, acc, tab).then(() => $("#lv-q")?.focus()); }, 250);
    $("#lv-tbl").onclick = (e) => { const th = e.target.closest("[data-ls]"); if (th) { d.lsort = { k: th.dataset.ls, dir: sort.k === th.dataset.ls ? -sort.dir : -1 }; saveUi(); this.level(box, acc, tab); } };
    $("#lv-csv").onclick = () => NS.downloadCSV(`northscale-${lvl}-${slug(accLabel(acc))}-${r.since}-${r.until}.csv`, ["id", "name", "status", ...cols.map((c2) => c2[1])], shown.map((x) => [x.id, x.name, x.effective_status, ...cols.map(([k]) => { const y = v(x, k); return isNum(y) ? +y.toFixed(4) : ""; })]));
  },
  // ---------- Ad creatives ----------
  async creatives(box, acc) {
    const r = this.range({ one: acc, accs: [acc] });
    const key = `${acc.id}|lvl|ad|${rangeKey(r)}`;
    const cache = (NS.bd ||= {});
    if (!cache[key]) {
      setHTML(box, h`<p class="upd spin">Lendo os anúncios do período...</p>`);
      try { cache[key] = await meta.readTree(acc, r, "ad", { pri: 1 }); } catch (e) { cache[key] = { err: e.message }; }
    }
    const c = cache[key];
    if (c.err) { setHTML(box, h`<div class="err-box"><b>Não deu para ler.</b><span>${c.err}</span></div>`); return; }
    const ads = c.rows.slice(0, 60);
    const total = c.rows.reduce((s, x) => s + (x.spend || 0), 0);
    await VIEWS.conta.loadCreatives(acc, ads.map((a) => a.creative_id));
    if (this.st().tab !== "creatives" || currentKey !== "data") return;
    const ecom = acc.type === "ecommerce";
    setHTML(box, h`<p class="note">${accLabel(acc)} · ${fmtDLong(r.since)} a ${fmtDLong(r.until)} · ${ads.length} anúncios de maior gasto · Winner / Watch / Cut pelas regras do Watchdog</p>
      <div class="grid g4" id="cr-grid">${ads.map((a) => {
        const cr = NS.creatives[a.creative_id];
        const md = NS.media && NS.media[a.creative_id];
        const vd = adVerdict(acc, a, total);
        return h`<article class="card"><div class="cb stack" style="gap:8px">
          <div class="thumb" style="aspect-ratio:1/1">${md && md.thumbAsset ? h`<img src="/_blob/${md.thumbAsset}" alt="Criativo do anúncio" loading="lazy">` : h`<span class="ph"><b>${cr && cr.object_type ? String(cr.object_type).toUpperCase() : "Criativo"}</b><span>${cr && cr.product_set_id ? "Catálogo" : "Mídia não copiada ainda"}</span></span>`}${md && md.videoAsset ? h`<button class="play" type="button" data-play="${md.videoAsset}" data-title="${a.name}" aria-label="Tocar vídeo"></button>` : ""}</div>
          <b class="small" style="overflow-wrap:anywhere">${a.name}</b>
          <div class="row">${vd ? h`<span class="badge-x ${vd.k}" title="${vd.tip}">${vd.label}</span>` : ""}<span class="chip">${a.effective_status || "-"}</span></div>
          <div class="mgrid" style="grid-template-columns:1fr 1fr"><div><span>Gasto</span><b>${fmt.money(a.spend, acc.currency)}</b></div><div><span>% gasto</span><b>${fmt.pct(total ? (a.spend / total) * 100 : null, 1)}</b></div>${ecom ? h`<div><span>ROAS</span><b>${fmt.ratio(mval("roas", a, acc))}</b></div>` : ""}<div><span>${ecom ? "CPA" : costLabel(acc)}</span><b>${fmt.money(div(a.spend, resultsOf(a, acc)), acc.currency)}</b></div><div><span>CTR</span><b>${fmt.pct(mval("ctrLink", a))}</b></div><div><span>Hook</span><b>${fmt.pct(mval("hookRate", a))}</b></div><div><span>Hold</span><b>${fmt.pct(mval("holdRate", a))}</b></div></div>
          ${viewPostUrl(cr) ? h`<a class="btn sm" href="${viewPostUrl(cr)}" target="_blank" rel="noopener">View Post ${icon("ext")}</a>` : ""}
        </div></article>`;
      })}</div>`);
    $("#cr-grid").onclick = (e) => { const p = e.target.closest("[data-play]"); if (p) NS.playVideo(p.dataset.play, p.dataset.title); };
  },
  // ---------- Landing destination ----------
  async landing(box, acc) {
    const r = this.range({ one: acc, accs: [acc] });
    const key = `${acc.id}|lvl|ad|${rangeKey(r)}`;
    const cache = (NS.bd ||= {});
    if (!cache[key]) {
      setHTML(box, h`<p class="upd spin">Lendo os anúncios do período...</p>`);
      try { cache[key] = await meta.readTree(acc, r, "ad", { pri: 1, maxPages: 2 }); } catch (e) { cache[key] = { err: e.message }; }
    }
    const c = cache[key];
    if (c.err) { setHTML(box, h`<div class="err-box"><b>Não deu para ler.</b><span>${c.err}</span></div>`); return; }
    setHTML(box, h`<p class="upd spin">Lendo o destino dos criativos...</p>`);
    await VIEWS.conta.loadCreatives(acc, c.rows.map((a) => a.creative_id));
    if (this.st().tab !== "landing" || currentKey !== "data") return;
    const g = {};
    for (const a of c.rows) {
      const cr = NS.creatives[a.creative_id] || {};
      const link = cr.link_url || cr.object_story_spec?.link_data?.link || cr.object_story_spec?.video_data?.call_to_action?.value?.link || cr.object_story_spec?.template_data?.link || null;
      let path = "-";
      try { if (link) { const u = new URL(link); path = u.hostname.replace(/^www\./, "") + (u.pathname === "/" ? "" : u.pathname); } } catch { /* keep - */ }
      const dom = link ? domainOf(link) || "(link do Facebook ou Instagram)" : "(sem link lido)";
      const k = dom + "|" + path;
      const x = (g[k] ||= { dom, path, spend: 0, _results: 0, purchaseValue: 0, linkClicks: 0, impressions: 0, ads: 0 });
      x.spend += a.spend || 0; x._results += resultsOf(a, acc) || 0; x.purchaseValue += a.purchaseValue || 0; x.linkClicks += a.linkClicks || 0; x.impressions += a.impressions || 0; x.ads++;
    }
    const items = Object.values(g).map((x) => ({ seg: x.path === "-" ? x.dom : x.path, t: x, extra: `${x.dom} · ${x.ads} anúncio(s)` }));
    this.segTable(box, items, { cur: acc.currency, ecom: acc.type === "ecommerce", label: "Destino", acc, note: `${accLabel(acc)} · ${fmtDLong(r.since)} a ${fmtDLong(r.until)} · agrupado pelo link de destino dos criativos (domínio sem www; fb.me e links do Facebook ficam de fora do domínio). Links encurtados aparecem como o encurtador.` });
  },
  onAcc() { if (this.st().tab === "core" || this.st().tab === "dow") { if (!typing()) this.body(); } },
  onPeriod() { this.body(); },
  onGran() { this.body(); },
});
bus.on("acc-pick", () => { if (currentKey === "data") { VIEWS.data.st().exp = {}; VIEWS.data.render($("#view")); } });
