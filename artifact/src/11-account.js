/* Dashboard > Detalhe da conta. */

const LEAD_IND = /lead|leadgen/i;
const amLink = (acc, o = {}) => {
  const base = "https://adsmanager.facebook.com/adsmanager/manage/";
  const q = `act=${encodeURIComponent(acc.id)}`;
  if (o.ad) return `${base}ads?${q}&selected_campaign_ids=${o.campaign}&selected_adset_ids=${o.adset}&selected_ad_ids=${o.ad}`;
  if (o.adset) return `${base}adsets?${q}&selected_campaign_ids=${o.campaign}&selected_adset_ids=${o.adset}`;
  if (o.campaign) return `${base}campaigns?${q}&selected_campaign_ids=${o.campaign}`;
  return `${base}campaigns?${q}`;
};
const viewPostUrl = (cr) => {
  const s = cr && cr.effective_object_story_id;
  if (!s || !/^\d+_\d+$/.test(s)) return null;
  const [page, post] = s.split("_");
  return `https://www.facebook.com/${page}/posts/${post}`;
};
NS.viewPostUrl = viewPostUrl;
NS.amLink = amLink;

const kpiDefs = (acc) =>
  acc.type === "ecommerce"
    ? [
        { k: "roas", sub: (t, tg) => [["Breakeven", isNum(tg.roasBreakeven) ? fmt.ratio(tg.roasBreakeven) : "-"], ["Meta", isNum(tg.roasTarget) ? fmt.ratio(tg.roasTarget) : "-"]] },
        { k: "aov", sub: (t, tg, cur) => [["AOV modelo", isNum(tg.aovModel) ? fmt.money(tg.aovModel, cur) : "-"]] },
        { k: "cpa", sub: (t, tg, cur) => [["CPA breakeven / alvo", isNum(tg.cpaBreakeven) ? fmt.money(tg.cpaBreakeven, cur) : isNum(tg.cpaTarget) ? fmt.money(tg.cpaTarget, cur) : isNum(tg.cppTarget) ? fmt.money(tg.cppTarget, cur) : "-"], ["CAC LTV", isNum(tg.cacLtv) ? fmt.money(tg.cacLtv, cur) : "-"]] },
        { k: "spend", sub: (t, tg, cur) => [["Purchases", fmt.int(t && t.purchases)], ["Purchase conversion value", fmt.money(t && t.purchaseValue, cur)]] },
      ]
    : [
        { k: "cpl", label: (a) => costLabel(a), sub: (t, tg, cur) => [["Alvo", isNum(tg.cplTarget) ? fmt.money(tg.cplTarget, cur) : "-"]] },
        { k: "results", label: (a) => resLabel(a), sub: (t, tg) => { const vg = volumeGoal7(tg.volume); return [["Meta de volume", vg ? vg.how : tg.volume && isNum(tg.volume.min) ? `${fmt.int(tg.volume.min)} (período a confirmar)` : "-"]]; } },
        { k: "spend", sub: (t) => [["Cliques no link", fmt.int(t && t.linkClicks)]] },
        { k: "ctrLink", sub: (t, tg, cur) => [["CPC", fmt.money(div(t && t.spend, t && t.linkClicks), cur)], ["CPM", fmt.money(t && t.impressions ? (t.spend / t.impressions) * 1000 : null, cur)]] },
      ];

const gridRows = (acc) =>
  acc.type === "ecommerce"
    ? ["spend", "purchases", "cpa", "roas", "aov", "purchaseValue", "atc", "costAtc", "ic", "costIc", "viewContent", "costVc", "impressions", "reach", "frequency", "cpm", "ctrLink", "cpcLink", "linkClicks", "lpv", "costLpv", "cpp", "clicks", "ctrAll", "cpcAll", "uniqueLinkClicks", "outboundClicks", "webRoas", "postEngagement", "mediaViews"]
    : ["spend", "results", "cpl", "ctrLink"];
const RANGE_ONLY = new Set(["reach", "frequency", "cpp", "uniqueLinkClicks", "outboundClicks", "webRoas", "postEngagement", "mediaViews"]);

view("conta", {
  title: () => { const a = ST.byId[ST.ui.accId]; return a ? accLabel(a) : "Conta"; },
  nav: "dashboard",
  ctrls: ["acc", "period", "cmp"],
  acc() { return ST.byId[ST.ui.accId]; },
  render(el) {
    const acc = this.acc();
    if (!acc) { setHTML(el, h`<div class="card"><div class="empty"><h3>Conta não encontrada</h3><a class="btn" href="#visao-geral">Voltar para a Visão Geral</a></div></div>`); return; }
    const rd = readability(acc);
    const st = statusOf(acc);
    const td = ST.today[acc.id];
    setHTML(el, h`
      <section class="acc-head card"><div class="cb stack">
        <div class="t"><a class="btn ghost sm" href="#visao-geral">${icon("back")}Visão Geral</a><span class="spacer"></span><span id="ac-upd"></span></div>
        <div class="t"><h2>${accLabel(acc)}</h2>${pill(st)}<span class="muted small">${st.reason}</span></div>
        <div class="acc-sub"><span>Nome no Meta: ${acc.metaName || "-"}</span>${acc.domain ? h`<a href="https://${acc.domain}" target="_blank" rel="noopener">${acc.domain}</a>` : ""}<span>${acc.client || ""}</span><span>${acc.type === "ecommerce" ? "E-commerce" : "Lead gen"}</span><span>Moeda ${acc.currency || "USD"}</span><span>Fuso ${tzOf(acc) || "ainda não lido"}</span><span id="ac-src">${td && td.storedAt ? `Hoje lido ${fmtWhen(td.storedAt)} pelo Meta via MCP` : ""}</span><a href="${amLink(acc)}" target="_blank" rel="noopener">Abrir no Ads Manager ${icon("ext")}</a></div>
        <div class="row">
          <button class="btn" type="button" id="ac-period">${icon("refresh")}Atualizar este período</button>
          <button class="btn" type="button" id="ac-force">Forçar leitura desta conta</button>
          <a class="btn pri" href="#ad-builder" id="ac-ads">${icon("plus")}Adicionar novos anúncios</a>
          <a class="btn" href="#hive-mind" id="ac-ask">Perguntar ao Hive-Mind</a>
        </div>
        <div class="target-strip"><span class="muted">Meta:</span><b>${targetSummary(acc)}</b>${acc.targets && acc.targets.volume && isNum(acc.targets.volume.min) && !acc.targets.volume.period ? h`<span class="chip warn">período da meta de volume a confirmar</span>` : ""}<span class="spacer"></span><a class="btn sm" href="#targets" id="ac-edit">Editar metas</a></div>
        <nav class="jump" aria-label="Atalhos"><a class="btn sm ghost" href="#conta-kpis" data-jump="ac-kpis">KPIs</a><a class="btn sm ghost" href="#conta-funil" data-jump="ac-funnel">Funil</a><a class="btn sm ghost" href="#conta-camp" data-jump="ac-tree">Campanhas</a></nav>
        <div id="ac-warn"></div>
      </div></section>
      ${rd.ok === false ? h`<div class="gray-box"><b>Sem leitura pelo Meta</b><span>${rd.why}</span><span class="small">Os números desta conta ficam em branco, nunca como zero. A conta é conferida de novo a cada abertura e volta sozinha quando o Meta liberar. Você pode importar um CSV exportado do Ads Manager em Sync Status.</span></div>` : ""}
      ${rd.ok !== false && !ST.series[acc.id]?.rows ? h`<div class="info-box"><b>Aguardando a primeira leitura</b><span>A série diária desta conta ainda não foi lida. Ela aparece aqui assim que chegar.</span></div>` : ""}
      <p class="sect-title" id="ac-ptitle"></p>
      <div class="kpis" id="ac-kpis"></div>
      <section class="card"><div class="ch"><h3>Gasto e resultado por dia</h3><div class="seg" id="ac-mseg" role="group" aria-label="Métrica do gráfico"></div><button class="btn sm ghost" type="button" id="ac-tblbtn" aria-pressed="false">Ver tabela</button></div><div class="cb"><div class="legend" id="ac-leg"></div><div class="chart" id="ac-chart" style="min-height:330px"></div><div id="ac-ctable" hidden></div></div></section>
      <section class="card"><div class="ch"><h3>Períodos</h3><span class="note">Toque num período para trocar KPIs, funil e drill-down.</span></div><div class="cb scroll" id="ac-grid"></div></section>
      <section class="card" id="ac-funnel"><div class="ch"><h3>Funil do período</h3></div><div class="cb stack" id="ac-fun"></div></section>
      <section class="card" id="ac-tree"><div class="ch"><h3>Campanhas, ad sets e anúncios</h3><span id="ac-tupd"></span></div><div class="cb stack" id="ac-treebox"></div></section>`);
    el.onclick = (e) => {
      const j = e.target.closest("[data-jump]");
      if (j) { e.preventDefault(); document.getElementById(j.dataset.jump)?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); return; }
      const pc = e.target.closest("[data-period]");
      if (pc) { ST.ui.period = pc.dataset.period; saveUi(); bus.emit("period"); return; }
    };
    $("#ac-ads").onclick = (e) => { e.preventDefault(); ST.ui.builder = { accId: acc.id }; saveUi(); NS.go("ad-builder"); };
    $("#ac-ask").onclick = (e) => { e.preventDefault(); NS.askAbout(acc.id); };
    $("#ac-edit").onclick = (e) => { e.preventDefault(); ST.ui.targets.accId = acc.id; saveUi(); NS.go("targets"); };
    $("#ac-period").onclick = async (e) => {
      const b = e.currentTarget;
      b.disabled = true;
      const r = rangeFor(acc);
      if (r.preset === "today") await readToday(acc, { refresh: true, pri: 1 });
      await readRange(acc, r, { refresh: true, pri: 1 });
      delete ST.trees[acc.id + "|" + rangeKey(r)];
      this.loadTree(true);
      b.disabled = false;
    };
    $("#ac-force").onclick = async (e) => {
      const b = e.currentTarget;
      b.disabled = true;
      await forceAccount(acc);
      this.loadTree(true);
      b.disabled = false;
      toast("Conta relida no Meta.");
    };
    $("#ac-tblbtn").onclick = (e) => {
      const on = e.currentTarget.getAttribute("aria-pressed") !== "true";
      e.currentTarget.setAttribute("aria-pressed", String(on));
      $("#ac-ctable").hidden = !on;
    };
    this.sections();
    this.loadTree();
    this.ensureRanges();
  },
  // Everything that depends on numbers; redrawn in place when a read lands.
  sections() {
    const acc = this.acc();
    if (!acc || !$("#ac-kpis")) return;
    const r = rangeFor(acc);
    const cr = cmpRangeFor(acc, r);
    const cur = acc.currency || "USD";
    const T = totalsFor(acc, r);
    const C = cr ? totalsFor(acc, cr) : null;
    const t = T && T.t, c = C && C.t;
    const tg = acc.targets || {};
    const busy = isBusy(acc.id);
    setHTML($("#ac-upd"), busy ? h`<span class="upd spin">atualizando em segundo plano</span>` : "");
    setHTML($("#ac-ptitle"), h`${r.label}: ${r.preset === "today" ? `hoje (${fmtD(r.since)}, parcial)` : `${fmtDLong(r.since)} a ${fmtDLong(r.until)}`}${cr ? h` <span class="muted small">comparando com ${fmtDLong(cr.since)} a ${fmtDLong(cr.until)}</span>` : r.preset === "today" ? h` <span class="muted small">hoje é parcial e não é comparado com um dia fechado</span>` : ""}`);
    const td = ST.today[acc.id];
    setHTML($("#ac-src"), td && td.storedAt ? `Hoje lido ${fmtWhen(td.storedAt)} pelo Meta via MCP` : "");
    // KPIs
    setHTML($("#ac-kpis"), kpiDefs(acc).map((k) => {
      const v = t ? mval(k.k, t, acc) : null;
      const p = c ? mval(k.k, c, acc) : null;
      const lab = k.label ? k.label(acc) : M[k.k].label;
      return h`<div class="card kpi"><span class="l">${lab}</span><span class="v">${t ? mfmt(k.k, v, cur) : "-"}</span>
        <span class="row">${cr && t && c ? deltaHTML(k.k, v, p, cur, ST.settings.thresholdPct) : ""}${cr && c ? h`<span class="prev">antes ${mfmt(k.k, p, cur)}</span>` : ""}</span>
        <span class="s">${k.sub(t, tg, cur).map(([a, b]) => h`<span>${a}: <b>${b}</b></span>`)}</span></div>`;
    }).map(String).join(""));
    if (!t && readability(acc).ok === true) this.ensureRanges();
    this.chart(acc, r, cr);
    this.grid(acc, r);
    this.funnel(acc, t, cur);
    this.warn(acc);
  },
  chart(acc, r, cr) {
    const cur = acc.currency || "USD";
    const ecom = acc.type === "ecommerce";
    const opts = ecom ? [["roas", "ROAS"], ["cpa", "CPA"], ["purchases", "Compras"]] : [["cpl", costLabel(acc)], ["results", resLabel(acc)]];
    const mk = opts.some((o) => o[0] === ST.ui.chartM) ? ST.ui.chartM : opts[0][0];
    setHTML($("#ac-mseg"), opts.map(([k, l]) => h`<button type="button" data-m="${k}" aria-pressed="${k === mk}">${l}</button>`).map(String).join(""));
    for (const b of $$("#ac-mseg button")) b.onclick = () => { ST.ui.chartM = b.dataset.m; saveUi(); this.chart(acc, rangeFor(acc), cmpRangeFor(acc, rangeFor(acc))); };
    const y = yday(acc);
    const end = r.preset === "today" ? y : r.until;
    const len = r.preset === "today" ? 1 : daysBetween(r.since, r.until) + 1;
    const start = addDays(end, -(Math.max(28, len) - 1));
    const days = daysIn(acc, start, end);
    const byDate = Object.fromEntries(seriesDays(ST.series[acc.id]).map((d) => [d.date, d]));
    const shift = cr ? daysBetween(cr.since, r.since) : null;
    const val = (d) => {
      if (!d) return null;
      if ((mk === "cpa" || mk === "cpl") && !(resultsOf(d, acc) > 0)) return null; // no result that day: no cost point
      if (mk === "roas" && !(d.spend > 0)) return null;
      return mval(mk, d, acc);
    };
    const pts = days.map((d) => ({ date: d.date, spend: d.spend, m: val(d), cm: shift !== null ? val(byDate[addDays(d.date, -shift)]) : null }));
    const tg = acc.targets || {};
    const refs = [];
    if (mk === "roas") { if (isNum(tg.roasBreakeven)) refs.push({ v: tg.roasBreakeven, label: "Breakeven" }); if (isNum(tg.roasTarget)) refs.push({ v: tg.roasTarget, label: "Meta" }); }
    if (mk === "cpa") { if (isNum(tg.cpaBreakeven)) refs.push({ v: tg.cpaBreakeven, label: "CPA BE" }); if (isNum(tg.cacLtv)) refs.push({ v: tg.cacLtv, label: "CAC LTV" }); if (isNum(tg.cpaTarget)) refs.push({ v: tg.cpaTarget, label: "Alvo" }); if (isNum(tg.cppTarget)) refs.push({ v: tg.cppTarget, label: "Alvo" }); }
    if (mk === "cpl" && isNum(tg.cplTarget)) refs.push({ v: tg.cplTarget, label: "Alvo" });
    const mLabel = opts.find((o) => o[0] === mk)[1] + " por dia";
    setHTML($("#ac-leg"), h`<span><i class="box" style="background:var(--s1)"></i>Gasto</span><span><i style="background:var(--s2)"></i>${mLabel}</span>${shift !== null ? h`<span><i style="background:var(--muted)"></i>Período de comparação (alinhado por dia)</span>` : ""}${refs.length ? h`<span><i class="dash"></i>Metas</span>` : ""}${r.preset !== "today" && len < 28 ? h`<span class="muted">Faixa azul = período escolhido; ${Math.max(28, len)} dias de contexto</span>` : ""}`);
    const box = $("#ac-chart");
    if (!days.length) { setHTML(box, h`<p class="note" style="padding:40px 0">Sem série diária ainda.</p>`); setHTML($("#ac-ctable"), ""); return; }
    const notes = (NS.notesFor ? NS.notesFor(acc.id) : []).filter((n) => n.date >= start && n.date <= end);
    mountChart(box, () => drawStack(box, { days: pts, mKey: mk, mLabel, cur, refs, band: r.preset === "today" ? null : { since: r.since, until: r.until }, notes, onNote: (id) => NS.openNote && NS.openNote(id), onDay: (date) => NS.newNote && NS.newNote(acc.id, date) }));
    setHTML($("#ac-ctable"), h`<div class="scroll"><table class="tbl"><thead><tr><th>Dia</th><th>Gasto</th><th>${mLabel}</th>${shift !== null ? h`<th>Comparação</th>` : ""}</tr></thead><tbody>${pts.map((p) => h`<tr><td class="lft">${fmtDLong(p.date)}</td><td>${fmt.money(p.spend, cur)}</td><td>${mfmt(mk, p.m, cur)}</td>${shift !== null ? h`<td>${mfmt(mk, p.cm, cur)}</td>` : ""}</tr>`)}</tbody></table></div>`);
  },
  grid(acc, r) {
    const cur = acc.currency || "USD";
    const cols = PERIODS.map((p) => ({ p, r: rangeFor(acc, p.k) }));
    const tots = cols.map((c) => totalsFor(acc, c.r));
    const rows = gridRows(acc);
    setHTML($("#ac-grid"), h`<table class="tbl pgrid"><thead><tr><th>Métrica</th>${cols.map((c, i) => h`<th class="pcol" data-period="${c.p.k}" aria-selected="${ST.ui.period === c.p.k}" tabindex="0" role="button" title="${c.r.preset ? "hoje, parcial" : `${fmtD(c.r.since)} a ${fmtD(c.r.until)}`}">${c.p.short}</th>`)}</tr></thead>
      <tbody>${rows.map((k) => h`<tr><td class="lft mlab">${k === "results" ? resLabel(acc) : k === "cpl" ? costLabel(acc) : M[k].label}</td>${tots.map((T, i) => {
        const v = T ? mval(k, T.t, acc) : null;
        const pending = !T || (RANGE_ONLY.has(k) && T.src === "series" && T.t[k] === undefined);
        return h`<td class="${ST.ui.period === cols[i].p.k ? "on" : ""}">${pending && v === null ? h`<span class="muted" title="${RANGE_ONLY.has(k) ? "Lido da linha da conta do período" : "Aguardando leitura"}">-</span>` : mfmt(k, v, cur)}</td>`;
      })}</tr>`)}</tbody></table>
      ${acc.type !== "ecommerce" ? h`<p class="note">Nas contas de lead gen a grade mostra gasto, ${resLabel(acc, true)}, ${costLabel(acc)} e CTR de link. O resto está no detalhe de cada campanha, ad set e anúncio.</p>` : ""}`);
    for (const th of $$("#ac-grid th.pcol")) th.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); th.click(); } };
  },
  funnel(acc, t, cur) {
    const box = $("#ac-fun");
    if (!t) { setHTML(box, h`<p class="note">Sem números para este período ainda.</p>`); return; }
    const ecom = acc.type === "ecommerce";
    const steps = ecom
      ? [{ label: "Cliques no link", v: t.linkClicks }, { label: "LPV", v: t.lpv }, { label: "ViewContent", v: t.viewContent }, { label: "ATC", v: t.atc }, { label: "IC", v: t.ic }, { label: "Compras", v: t.purchases }]
      : [{ label: "Cliques no link", v: t.linkClicks }, { label: "LPV", v: t.lpv }, { label: resLabel(acc), v: resultsOf(t, acc) }];
    const costs = ecom
      ? [["CPC", mval("cpcLink", t, acc)], ["Custo por ATC", mval("costAtc", t, acc)], ["Custo por IC", mval("costIc", t, acc)], ["CPA", mval("cpa", t, acc)]]
      : [["CPC", mval("cpcLink", t, acc)], ["Custo por LPV", mval("costLpv", t, acc)], [costLabel(acc), mval("cpl", t, acc)]];
    setHTML(box, h`${funnelHTML(steps, cur)}<div class="cfun" aria-label="Funil de custo">${costs.map(([l, v], i) => h`${i ? h`<span class="arrow">›</span>` : ""}<span class="cf"><span>${l}</span><b>${fmt.money(v, cur)}</b></span>`)}</div>`);
  },
  warn(acc) {
    const box = $("#ac-warn");
    if (!box) return;
    const key = acc.id + "|" + rangeKey(rangeFor(acc));
    const tr = ST.trees[key];
    let msg = "";
    if (acc.type !== "ecommerce" && acc.resultEvent?.mode !== "campaign_results" && tr && tr.campaign) {
      const odd = tr.campaign.rows.filter((r) => r.spend > 0 && r.resultIndicator && !LEAD_IND.test(r.resultIndicator) && (r.results || 0) > 0);
      const leads = tr.campaign.rows.reduce((s, r) => s + (r.leads || 0), 0);
      if (odd.length && !leads) msg = h`<div class="warn-box"><b>O evento "lead" veio vazio, mas o Meta conta outro resultado.</b><span>${odd.map((r) => `${r.name}: ${fmt.int(r.results)} ${r.metaCprType || r.resultIndicator}`).join(" · ")}. Configure o evento de resultado desta conta em Clients para o status usar o número certo.</span></div>`;
    }
    setHTML(box, msg);
  },
  ensureRanges() {
    const acc = this.acc();
    if (!acc || readability(acc).ok !== true) return;
    const r = rangeFor(acc);
    const cr = cmpRangeFor(acc, r);
    // The selected period and its comparison first (inside the series they only add reach,
    // frequency and the other non-additive numbers; outside it they are the totals).
    const want = [r, cr].filter((x) => x && x.preset !== "today");
    // E-commerce grid: reach, frequency, cpp and unique clicks of every preset period, in the background.
    if (acc.type === "ecommerce") for (const p of PERIODS) if (p.k !== "today") want.push(rangeFor(acc, p.k));
    for (const x of want) {
      const k = acc.id + "|" + rangeKey(x);
      if (!ST.ranges[k] && !isBusy(acc.id, "range:" + rangeKey(x))) readRange(acc, x, { pri: x === r || x === cr ? 1 : 0 });
    }
  },
  // ----- drill-down -----
  async loadTree(force) {
    const acc = this.acc();
    if (!acc || readability(acc).ok !== true) { this.drawTree(); return; }
    const r = rangeFor(acc);
    const key = acc.id + "|" + rangeKey(r) + (ST.ui.tree.showZero ? "|z" : "");
    if (ST.trees[key] && !force && !ST.trees[key].err) { this.drawTree(); return; }
    ST.trees[key] = { ...(ST.trees[key] || {}), loading: true };
    this.drawTree();
    try {
      const o = { pri: 1, withZero: !!ST.ui.tree.showZero, refresh: !!force };
      const [campaign, adset, ad] = await Promise.all([meta.readTree(acc, r, "campaign", o), meta.readTree(acc, r, "adset", o), meta.readTree(acc, r, "ad", o)]);
      ST.trees[key] = { campaign, adset, ad, at: Math.min(campaign.storedAt || Date.now(), adset.storedAt || Date.now(), ad.storedAt || Date.now()) };
      // the plain (spending) key also serves the warning check
      if (!ST.ui.tree.showZero) ST.trees[acc.id + "|" + rangeKey(r)] = ST.trees[key];
    } catch (e) {
      ST.trees[key] = { err: e.message || "Falha ao ler a árvore" };
    }
    if (this.acc() === acc) { this.drawTree(); this.warn(acc); }
  },
  treeKey() { const acc = this.acc(); return acc.id + "|" + rangeKey(rangeFor(acc)) + (ST.ui.tree.showZero ? "|z" : ""); },
  drawTree() {
    const acc = this.acc();
    const box = $("#ac-treebox");
    if (!acc || !box) return;
    if (NS.modalOpen) { this.treePending = true; return; }
    if (readability(acc).ok !== true) { setHTML(box, h`<p class="note">Sem leitura pelo Meta nesta conta.</p>`); return; }
    const tr = ST.trees[this.treeKey()];
    const r = rangeFor(acc);
    setHTML($("#ac-tupd"), tr && tr.loading ? h`<span class="upd spin">lendo campanhas, ad sets e anúncios</span>` : tr && tr.at ? h`<span class="upd">lido ${fmtWhen(tr.at)} · fonte Meta via MCP</span>` : "");
    if (!tr || (tr.loading && !tr.campaign)) { setHTML(box, h`<p class="note">Lendo a estrutura do período...</p>`); return; }
    if (tr.err) { setHTML(box, h`<div class="err-box"><b>Não deu para ler campanhas, ad sets e anúncios.</b><span>${tr.err}</span><button class="btn sm" type="button" id="tr-retry">Tentar de novo</button></div>`); $("#tr-retry").onclick = () => this.loadTree(true); return; }
    const tsub = ST.ui.tree;
    tsub.open ||= {};
    const q = (tsub.q || "").trim().toLowerCase();
    const ads = tr.ad.rows, sets = tr.adset.rows, camps = tr.campaign.rows;
    const T = totalsFor(acc, r);
    const accSpend = T && T.t ? T.t.spend : null;
    const sumCamp = camps.reduce((s, x) => s + (x.spend || 0), 0);
    const trunc = [];
    if (tr.campaign.more) trunc.push(`campanhas: mostrando ${camps.length} (o Meta tem mais)`);
    if (tr.adset.more) trunc.push(`ad sets: mostrando ${sets.length} (o Meta tem mais)`);
    if (tr.ad.more) trunc.push(`anúncios: mostrando ${ads.length} (o Meta tem mais)`);
    if (isNum(accSpend) && accSpend > 0 && sumCamp < accSpend * 0.99) trunc.push(`as campanhas mostradas somam ${fmt.money(sumCamp, acc.currency)} de ${fmt.money(accSpend, acc.currency)} da conta`);
    const prospect = ads.reduce((s, a) => s + (a.spend || 0), 0);
    const match = (x) => !q || String(x.name || "").toLowerCase().includes(q);
    const setsBy = groupBy(sets, (s) => s.campaign_id);
    const adsBy = groupBy(ads, (a) => a.adset_id);
    const showCamp = camps.filter((c) => match(c) || (setsBy[c.id] || []).some((s) => match(s) || (adsBy[s.id] || []).some(match)));
    const sumLine = (x, lvl) => {
      const cur = acc.currency;
      if (acc.type === "ecommerce") return h`<span><small>Gasto</small>${fmt.money(x.spend, cur)}</span><span><small>Compras</small>${fmt.int(x.purchases)}</span><span class="${costCls(acc, div(x.spend, x.purchases))}"><small>CPA</small>${fmt.money(div(x.spend, x.purchases), cur)}</span><span class="${roasCls(acc, mval("roas", x, acc))}"><small>ROAS</small>${fmt.ratio(mval("roas", x, acc))}</span>`;
      const res = resultsOf(x, acc);
      return h`<span><small>Gasto</small>${fmt.money(x.spend, cur)}</span><span><small>${resLabel(acc)}</small>${fmt.int(res)}</span><span class="${costCls(acc, div(x.spend, res))}"><small>Custo por resultado</small>${fmt.money(x.metaCpr ?? div(x.spend, res), cur)}</span><span><small>CTR link</small>${fmt.pct(mval("ctrLink", x, acc))}</span>`;
    };
    const node = (x, lvl, kids, extra = "") => {
      const id = lvl + ":" + x.id;
      const open = !!tsub.open[id] || (q && lvl !== "ad");
      const amL = lvl === "campaign" ? amLink(acc, { campaign: x.id }) : lvl === "adset" ? amLink(acc, { campaign: x.campaign_id, adset: x.id }) : amLink(acc, { campaign: x.campaign_id, adset: x.adset_id, ad: x.id });
      const verdict = lvl === "ad" ? adVerdict(acc, x, prospect) : null;
      return h`<div class="tnode lvl-${lvl}" data-node="${id}">
        <div class="tn-h" data-tog="${id}" role="button" tabindex="0" aria-expanded="${open}"><span class="tog">${open ? "−" : "+"}</span>
          <span class="tn-name"><b>${x.name || x.id}</b><small><span>${lvl === "campaign" ? "Campanha" : lvl === "adset" ? "Ad set" : "Anúncio"}</span><span class="chip">${x.effective_status || "-"}</span>${x.attribution_setting && x.attribution_setting !== "na" ? h`<span title="Configuração de atribuição">atribuição ${x.attribution_setting}</span>` : ""}${verdict ? h`<span class="badge-x ${verdict.k}" title="${verdict.tip}">${verdict.label}</span>` : ""}${extra}</small></span>
          <span class="tn-sum">${sumLine(x, lvl)}</span></div>
        ${open ? h`<div class="tn-b">${this.detail(acc, x, lvl)}<div class="row"><a class="btn sm ghost" href="${amL}" target="_blank" rel="noopener">Ads Manager ${icon("ext")}</a></div>${kids ? h`<div class="kids">${kids()}</div>` : ""}</div>` : ""}
      </div>`;
    };
    const html = showCamp.map((c) => node(c, "campaign", () => {
      const ss = (setsBy[c.id] || []).filter((s) => !q || match(s) || match(c) || (adsBy[s.id] || []).some(match));
      if (!ss.length) return h`<p class="note">Nenhum ad set com gasto neste período${tsub.showZero ? "" : " (use Mostrar sem gasto)"}.</p>`;
      return ss.map((s) => node(s, "adset", () => {
        const aa = (adsBy[s.id] || []).filter((a) => !q || match(a) || match(s) || match(c));
        if (!aa.length) return h`<p class="note">Nenhum anúncio com gasto neste período.</p>`;
        return aa.map((a) => node(a, "ad", null));
      }, h`<span>${(adsBy[s.id] || []).length} anúncio(s)</span>`));
    }, h`<span>${(setsBy[c.id] || []).length} ad set(s)</span>`));
    setHTML(box, h`<div class="tree-tools">
        <input class="inp" type="search" id="tr-q" placeholder="Buscar por nome" aria-label="Buscar campanha, ad set ou anúncio" value="${tsub.q || ""}">
        <button class="btn sm" type="button" id="tr-exp">Expandir tudo</button><button class="btn sm" type="button" id="tr-col">Recolher tudo</button>
        <label class="row small"><input type="checkbox" id="tr-zero" ${tsub.showZero ? "checked" : ""}> Mostrar sem gasto</label>
      </div>
      ${trunc.length ? h`<div class="warn-box small"><b>Mostrando uma parte</b><span>${trunc.join(" · ")}.</span></div>` : ""}
      <p class="note">Ordenado por gasto em cada nível. ${camps.length} campanha(s), ${sets.length} ad set(s) e ${ads.length} anúncio(s) com gasto no período.</p>
      <div class="tree" id="tr-list">${showCamp.length ? html : h`<p class="note">${camps.length ? "Nada com esse nome." : "Nenhuma campanha gastou neste período."}</p>`}</div>`);
    const qi = $("#tr-q");
    qi.oninput = debounce(() => { tsub.q = qi.value; saveUi(); const pos = qi.selectionStart; this.drawTree(); const n = $("#tr-q"); n.focus(); n.setSelectionRange(pos, pos); }, 250);
    $("#tr-exp").onclick = () => { for (const c of camps) tsub.open["campaign:" + c.id] = true; for (const s of sets) tsub.open["adset:" + s.id] = true; saveUi(); this.drawTree(); };
    $("#tr-col").onclick = () => { tsub.open = {}; saveUi(); this.drawTree(); };
    $("#tr-zero").onchange = (e) => { tsub.showZero = e.target.checked; saveUi(); this.loadTree(); };
    const list = $("#tr-list");
    const toggle = (id) => { tsub.open[id] = !tsub.open[id]; saveUi(); this.drawTree(); if (tsub.open[id] && id.startsWith("adset:")) this.loadCreatives(acc, (adsBy[id.slice(6)] || []).map((a) => a.creative_id)); if (tsub.open[id] && id.startsWith("ad:")) { const a = ads.find((x) => "ad:" + x.id === id); a && this.loadCreatives(acc, [a.creative_id]); } };
    list.onclick = (e) => {
      const pl = e.target.closest("[data-play]");
      if (pl) { NS.playVideo(pl.dataset.play, pl.dataset.title); return; }
      const im = e.target.closest("[data-img]");
      if (im) { NS.showImage(im.dataset.img, im.dataset.title); return; }
      if (e.target.closest("a,button,input,label")) return;
      const t = e.target.closest("[data-tog]");
      if (t) toggle(t.dataset.tog);
    };
    list.onkeydown = (e) => { const t = e.target.closest("[data-tog]"); if (t && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); toggle(t.dataset.tog); } };
    // creatives for ads already open
    const openAds = ads.filter((a) => tsub.open["ad:" + a.id] || tsub.open["adset:" + a.adset_id]).map((a) => a.creative_id);
    if (openAds.length) this.loadCreatives(acc, openAds);
  },
  detail(acc, x, lvl) {
    const cur = acc.currency;
    const ecom = acc.type === "ecommerce";
    const keys = ecom ? ["spend", "purchases", "cpa", "roas", "aov", "purchaseValue", "impressions", "reach", "frequency", "cpm", "ctrLink", "cpcLink", "linkClicks", "lpv", "costLpv", "viewContent", "atc", "costAtc", "ic", "costIc", "ctrAll", "clicks", "metaCpr"] : ["spend", "results", "cpl", "metaCpr", "impressions", "reach", "frequency", "cpm", "ctrLink", "cpcLink", "linkClicks", "lpv", "costLpv", "ctrAll", "clicks"];
    const mg = h`<div class="mgrid">${keys.map((k) => h`<div><span>${k === "results" ? resLabel(acc) : k === "cpl" ? costLabel(acc) : M[k].label}</span><b>${mfmt(k, mval(k, x, acc), cur)}</b></div>`)}${lvl !== "ad" && (isNum(x.dailyBudget) || isNum(x.lifetimeBudget)) ? h`<div><span>Orçamento</span><b>${isNum(x.dailyBudget) ? fmt.money(x.dailyBudget, cur) + "/dia" : fmt.money(x.lifetimeBudget, cur) + " total"}</b></div>` : ""}${lvl === "adset" && isNum(x.minSpend) ? h`<div><span>Mínimo diário</span><b>${fmt.money(x.minSpend, cur)}</b></div>` : ""}</div>`;
    if (lvl !== "ad") return mg;
    // ad: video metrics + creative
    const hasVideo = isNum(x.videoPlays) && x.videoPlays > 0;
    const vid = hasVideo ? h`<div class="stack"><b class="small">Vídeo (só no nível do anúncio)</b><div class="mgrid">
        <div><span>Hook rate</span><b title="${M.hookRate.formula}">${fmt.pct(mval("hookRate", x))}</b></div>
        <div><span>Hold rate</span><b title="${M.holdRate.formula}">${fmt.pct(mval("holdRate", x))}</b></div>
        <div><span>ThruPlays</span><b>${fmt.int(x.thruplays)} (${fmt.pct(div(x.thruplays, x.videoPlays) !== null ? div(x.thruplays, x.videoPlays) * 100 : null, 1)} das views de 3 s)</b></div>
        <div><span>Custo por ThruPlay</span><b>${fmt.money(mval("costThruplay", x), cur)}</b></div>
        <div><span>Tempo médio assistido</span><b>${fmt.sec(x.avgWatch)}</b></div>
        <div><span>2 s contínuos</span><b>${fmt.int(x.cont2s)}</b></div></div>
        <div class="ret">${[25, 50, 75, 95, 100].map((p) => { const v = mval("ret" + p, x); return h`<div class="rr"><span>${p}%</span><span class="rt"><span class="rb" style="display:block;width:${isNum(v) ? clamp(v, 0, 100).toFixed(1) : 0}%"></span></span><b>${fmt.pct(v, 1)}</b></div>`; })}</div></div>` : "";
    return h`${mg}<div class="ad-media" data-creative="${x.creative_id || ""}">${this.creativeBox(acc, x)}<div class="stack">${vid}${this.copyBox(acc, x)}</div></div>`;
  },
  creativeBox(acc, ad) {
    const cr = NS.creatives && NS.creatives[ad.creative_id];
    const md = NS.media && NS.media[ad.creative_id];
    const vp = viewPostUrl(cr);
    const kind = cr ? (cr.object_type || (cr.video_id ? "VIDEO" : "")).toLowerCase() : "";
    const vpLink = vp ? h`<a class="btn sm" href="${vp}" target="_blank" rel="noopener">View Post ${icon("ext")}</a>` : "";
    if (md && md.videoAsset) return h`<div class="stack"><div class="thumb">${md.thumbAsset ? h`<img src="/_blob/${md.thumbAsset}" alt="Thumbnail do vídeo do anúncio">` : h`<span class="ph">Vídeo</span>`}<button class="play" type="button" data-play="${md.videoAsset}" data-title="${ad.name || ""}" aria-label="Tocar o vídeo do anúncio"></button></div><div class="row">${vpLink}</div></div>`;
    if (md && md.thumbAsset) return h`<div class="stack"><div class="thumb"><img src="/_blob/${md.thumbAsset}" alt="Imagem do anúncio"><button class="play" type="button" data-img="${md.thumbAsset}" data-title="${ad.name || ""}" aria-label="Ver a imagem grande" style="background:none"></button></div><div class="row">${vpLink}</div></div>`;
    const why = !cr ? "Lendo o criativo..."
      : cr.missing ? "O Meta não devolveu este criativo."
      : md && md.err ? md.err
      : cr.object_type === "PRIVACY_CHECK_FAIL" ? "O Meta não libera a leitura deste criativo (PRIVACY_CHECK_FAIL). Abra pelo Ads Manager."
      : cr.product_set_id ? "Anúncio de catálogo (Advantage+): a mídia vem dos produtos do catálogo na hora da entrega, não de um arquivo só."
      : cr.partnership_ad_format || cr.instagram_branded_content || cr.facebook_branded_content ? "Partnership ad: o Meta costuma não liberar o arquivo. Use o View Post."
      : "A mídia ainda não foi copiada para o painel. A página não carrega arquivos do fbcdn: eles são copiados uma vez pelo Claude (botão Baixar mídia desta conta, em Sync Status).";
    return h`<div class="stack"><div class="thumb"><span class="ph"><b>${kind ? kind.toUpperCase() : "Criativo"}</b><span>${why}</span></span></div><div class="row">${vpLink}</div></div>`;
  },
  copyBox(acc, ad) {
    const cr = NS.creatives && NS.creatives[ad.creative_id];
    if (!cr) return h`<p class="note">Lendo a copy do anúncio...</p>`;
    const afs = cr.asset_feed_spec || {};
    const bodies = afs.bodies && afs.bodies.length ? afs.bodies.map((b) => b.text) : [cr.body || cr.object_story_spec?.link_data?.message || cr.object_story_spec?.video_data?.message].filter(Boolean);
    const titles = afs.titles && afs.titles.length ? afs.titles.map((b) => b.text) : [cr.title || cr.object_story_spec?.link_data?.name || cr.object_story_spec?.video_data?.title].filter(Boolean);
    const descs = afs.descriptions && afs.descriptions.length ? afs.descriptions.map((b) => b.text) : [cr.description || cr.object_story_spec?.link_data?.description || cr.object_story_spec?.video_data?.link_description].filter(Boolean);
    const link = cr.link_url || cr.object_story_spec?.link_data?.link || cr.object_story_spec?.video_data?.call_to_action?.value?.link;
    return h`<div class="stack small"><b>Copy</b>${bodies.map((b, i) => h`<div class="copy-box"><span class="muted">Primary text ${bodies.length > 1 ? i + 1 : ""}</span>\n${b}</div>`)}
      ${titles.length ? h`<div><span class="muted">Headline:</span> ${titles.join(" | ")}</div>` : ""}${descs.length ? h`<div><span class="muted">Description:</span> ${descs.join(" | ")}</div>` : ""}
      <div><span class="muted">CTA:</span> ${cr.call_to_action_type || "-"}</div>${link ? h`<div style="overflow-wrap:anywhere"><span class="muted">URL:</span> ${link}</div>` : ""}${cr.url_tags ? h`<div style="overflow-wrap:anywhere"><span class="muted">UTMs:</span> ${cr.url_tags}</div>` : ""}</div>`;
  },
  async loadCreatives(acc, ids) {
    NS.creatives ||= {};
    const need = uniq(ids.filter((id) => id && !NS.creatives[id]));
    if (!need.length) return;
    try {
      const list = await meta.readCreatives(need, { acc: acc.id, pri: 1 });
      for (const c of list) NS.creatives[c.id] = c;
      for (const id of need) if (!NS.creatives[id]) NS.creatives[id] = { id, missing: true };
    } catch (e) {
      for (const id of need) NS.creatives[id] = { id, missing: true, err: e.message };
    }
    if (this.acc() === acc) this.drawTree();
  },
  onAcc(id) {
    if (id !== ST.ui.accId) return;
    this.sections();
  },
  onPeriod() {
    this.sections();
    this.loadTree();
    this.ensureRanges();
  },
});

// Video player: native element, sound on when the browser allows, never stuck on the first frame.
NS.playVideo = (assetId, title) => {
  const box = openModal(h`${mhead(title || "Vídeo do anúncio")}<div class="mbody"><video id="pv" src="/_blob/${assetId}" controls playsinline preload="auto" style="width:100%;max-height:72vh;background:#000;border-radius:8px"></video><div class="row"><button class="btn sm" type="button" id="pv-sound" hidden>Tocar com som</button><span class="note" id="pv-note"></span></div></div>`, { wide: true });
  const v = box.querySelector("#pv");
  const snd = box.querySelector("#pv-sound");
  v.muted = false;
  v.play().catch(() => {
    v.muted = true;
    v.play().then(() => { snd.hidden = false; }).catch(() => { box.querySelector("#pv-note").textContent = "Aperte play para começar."; });
  });
  snd.onclick = () => { v.muted = false; v.play(); snd.hidden = true; };
  v.onerror = () => { box.querySelector("#pv-note").textContent = "O arquivo do vídeo não abriu. Tente baixar a mídia de novo em Sync Status."; };
};
NS.showImage = (assetId, title) => {
  openModal(h`${mhead(title || "Imagem do anúncio")}<div class="mbody"><img src="/_blob/${assetId}" alt="Imagem do anúncio" style="width:100%;max-height:78vh;object-fit:contain;border-radius:8px;background:#000"></div>`, { wide: true });
};
bus.on("modal:closed", () => {
  const v = VIEWS.conta;
  if (v.treePending) { v.treePending = false; if (currentKey === "conta") v.drawTree(); }
});
