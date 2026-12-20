/* Dashboard > Detalhe da conta. Order (briefing 19/12, 8.2): top (account, type, status, source and read time,
   attribution window), period panel, KPIs, daily chart, period table, funnel, URLs, days of the week, campaigns. */

const LEAD_IND = /lead|leadgen/i;
const amLink = (acc, o = {}) => {
  const base = "https://adsmanager.facebook.com/adsmanager/manage/";
  const q = `act=${encodeURIComponent(acc.id)}`;
  if (o.ad) return `${base}ads?${q}&selected_campaign_ids=${o.campaign}&selected_adset_ids=${o.adset}&selected_ad_ids=${o.ad}`;
  if (o.adset) return `${base}adsets?${q}&selected_campaign_ids=${o.campaign}&selected_adset_ids=${o.adset}`;
  if (o.campaign) return `${base}campaigns?${q}&selected_campaign_ids=${o.campaign}`;
  return `${base}campaigns?${q}`;
};
NS.amLink = amLink;
const viewPostUrl = (cr) => {
  const s = cr && cr.effective_object_story_id;
  if (!s || !/^\d+_\d+$/.test(s)) return null;
  const [page, post] = s.split("_");
  return `https://www.facebook.com/${page}/posts/${post}`;
};
NS.viewPostUrl = viewPostUrl;

// ---------- the address: #conta-{slug}--{period}--{section} (only letters, digits and hyphens pass) ----------
const PTOK = { today: "hoje", yesterday: "ontem" };
const SECTIONS = { kpis: "ac-kpis", funil: "ac-funnel", urls: "ac-urls", dias: "ac-dow", campanhas: "ac-tree" };
const periodTok = () => (ST.ui.period === "custom" && ST.ui.custom && ST.ui.custom.since ? `c${ST.ui.custom.since.replace(/-/g, "")}x${ST.ui.custom.until.replace(/-/g, "")}` : PTOK[ST.ui.period] || ST.ui.period);
NS.accHashFull = (acc, sec) => `conta-${accSlug(acc)}--${periodTok()}${sec ? "--" + sec : ""}`;
NS.syncHash = (sec) => {
  const acc = ST.byId[ST.ui.accId];
  if (!acc || currentKey !== "conta") return;
  if (sec !== undefined) NS.curSection = sec;
  const name = NS.accHashFull(acc, NS.curSection);
  if (decodeURIComponent(location.hash.replace(/^#/, "")) !== name) { NS.quietHash = name; location.replace("#" + name); }
};
NS.applyHashTokens = (hash) => {
  let sec = null;
  for (const t of hash.split("--").slice(1)) {
    if (t === "hoje") ST.ui.period = "today";
    else if (t === "ontem") ST.ui.period = "yesterday";
    else if (/^(7|14|28|45|60|90)d$/.test(t)) ST.ui.period = t;
    else if (/^c\d{8}x\d{8}$/.test(t)) { const f = (x) => `${x.slice(0, 4)}-${x.slice(4, 6)}-${x.slice(6, 8)}`; ST.ui.period = "custom"; ST.ui.custom = { since: f(t.slice(1, 9)), until: f(t.slice(10, 18)) }; }
    else if (SECTIONS[t]) sec = t;
  }
  NS.curSection = sec;
  return sec;
};

const goalLine = (acc, k) => {
  const tg = acc.targets || {};
  const cur = acc.currency || "USD";
  const m = (v) => (isNum(v) ? fmt.money(v, cur) : "-");
  if (k === "roas") return [["Breakeven", isNum(tg.roasBreakeven) ? fmt.ratio(tg.roasBreakeven) : "-"], ["Meta", isNum(tg.roasTarget) ? fmt.ratio(tg.roasTarget) : "-"]];
  if (k === "aov") return [["AOV modelo", m(tg.aovModel)]];
  if (k === "cpa") return [["CPA breakeven / alvo", m(tg.cpaBreakeven ?? tg.cpaTarget ?? tg.cppTarget)], ["CAC LTV", m(tg.cacLtv)]];
  if (k === "cpl") return [["Alvo", m(tg.cplTarget)]];
  if (k === "results") { const vg = volumeGoal7(tg.volume); return [["Meta de volume", vg ? vg.how : tg.volume && isNum(tg.volume.min) ? `${fmt.int(tg.volume.min)} (período a confirmar)` : "-"]]; }
  return [];
};
const kpiKeys = (acc) => (acc.type === "ecommerce" ? ["roas", "aov", "cpa", "cvr", "spend"] : ["cpl", "results", "spend", "cvr", "ctrLink"]);
const mLabel = (acc, k) => (k === "results" ? resLabel(acc) : k === "cpl" ? costLabel(acc) : M[k] ? M[k].pt : k);
const pcols = (acc, all) => {
  const ecom = acc.type === "ecommerce";
  const base = ecom ? ["spend", "purchases", "cpa", "roas", "aov", "cvr", "purchaseValue", "ctrLink", "cpcLink", "cpm", "lpv", "atc", "ic"] : ["spend", "results", "cpl", "cvr", "ctrLink", "cpcLink", "cpm", "lpv", "linkClicks"];
  const more = ecom ? ["costAtc", "costIc", "impressions", "linkClicks", "costLpv", "clicks", "ctrAll", "cpcAll", "reach", "frequency", "cpp", "uniqueLinkClicks", "outboundClicks", "webRoas", "postEngagement", "mediaViews"] : ["impressions", "costLpv", "clicks", "ctrAll", "cpcAll", "reach", "frequency"];
  return all ? base.concat(more) : base;
};
const RANGE_ONLY = new Set(["reach", "frequency", "cpp", "uniqueLinkClicks", "outboundClicks", "webRoas", "postEngagement", "mediaViews"]);
const convCell = (acc, t) => {
  const ci = convOf(t, acc);
  if (ci.v === null) return h`<span class="muted" title="${convDef(acc, ci)}">-</span>`;
  const small = smallConv(ci);
  return h`<span class="${small ? "muted" : ""}" title="${convDef(acc, ci)}">${fmt.pct(ci.v)}${ci.base === "clicks" ? " (cliques)" : ""}</span>${small ? h`<span class="badge-x small-s" title="Menos de ${ST.settings.smallLpv} LPV ou de ${ST.settings.smallConv} conversões">amostra pequena</span>` : ""}`;
};
NS.convCell = convCell;
const attrSummary = (acc, tr) => {
  if (!tr || !tr.adset) return null;
  const sets = tr.adset.rows.filter((s) => s.attribution_setting && s.attribution_setting !== "na");
  const m = {};
  for (const s of sets) m[s.attribution_setting] = (m[s.attribution_setting] || 0) + 1;
  return Object.entries(m).sort((a, b) => b[1] - a[1]);
};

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
    const ro = acc.access === "ro";
    setHTML(el, h`
      <section class="acc-head card"><div class="cb stack">
        <div class="t"><a class="btn ghost sm" href="#visao-geral">${icon("back")}Visão Geral</a><span class="spacer"></span><span id="ac-upd"></span></div>
        <div class="t"><h2 translate="no">${accLabel(acc)}</h2><span class="chip">${acc.type === "ecommerce" ? "E-commerce" : "Lead gen"}</span>${pill(st)}${ro ? h`<span class="chip warn" title="Acesso só de visualização: nada é criado nem publicado nesta conta">Somente leitura</span>` : ""}<span class="muted small">${st.reason}</span></div>
        <div class="acc-sub"><span>Nome no Meta: ${acc.metaName || "-"}</span>${acc.domain ? h`<a href="https://${acc.domain}" target="_blank" rel="noopener">${acc.domain}</a>` : ""}<span>${acc.client || ""}</span><span>Moeda ${acc.currency || "USD"}</span><span>Fuso ${tzOf(acc) || "ainda não lido"}</span><a href="${amLink(acc)}" target="_blank" rel="noopener">Abrir no Ads Manager ${icon("ext")}</a></div>
        <div class="acc-sub" id="ac-src"></div>
        <div class="acc-sub" id="ac-attr"></div>
        <div class="row">
          <button class="btn" type="button" id="ac-period">${icon("refresh")}Atualizar este período</button>
          <button class="btn" type="button" id="ac-force">Forçar sincronização desta conta</button>
          ${ro ? h`<span class="chip warn">Somente leitura</span>` : h`<a class="btn pri" href="#ad-builder" id="ac-ads">${icon("plus")}Adicionar novos anúncios</a>`}
          <a class="btn" href="#hive-mind" id="ac-ask">Perguntar ao Hive-Mind</a>
        </div>
        <div class="target-strip"><span class="muted">Meta:</span><b>${targetSummary(acc)}</b>${acc.targets && acc.targets.volume && isNum(acc.targets.volume.min) && !acc.targets.volume.period ? h`<span class="chip warn">período da meta de volume a confirmar</span>` : ""}<span class="spacer"></span><a class="btn sm" href="#targets" id="ac-edit">Editar metas</a></div>
        <nav class="jump" aria-label="Atalhos">${[["kpis", "KPIs"], ["funil", "Funil"], ["urls", "URLs"], ["dias", "Dias da semana"], ["campanhas", "Campanhas"]].map(([k, l]) => h`<a class="btn sm ghost" href="#${NS.accHashFull(acc, k)}" data-jump="${k}">${l}</a>`)}</nav>
        <div id="ac-warn"></div>
      </div></section>
      ${rd.ok === false ? h`<div class="gray-box"><b>Sem leitura pelo Meta</b><span>${rd.why}</span><span class="small">Os números desta conta ficam em branco, nunca como zero. A conta é conferida de novo a cada abertura e volta sozinha quando o Meta liberar. Você pode importar um CSV exportado do Ads Manager em Sync Status.</span></div>` : ""}
      ${rd.ok !== false && !ST.series[acc.id]?.rows ? h`<div class="info-box"><b>Aguardando a primeira leitura</b><span>A série diária desta conta ainda não foi lida. Ela aparece aqui assim que chegar.</span></div>` : ""}
      <section class="card pcard"><div class="cb stack"><div class="row" id="ac-pbar"></div><p class="sect-title" id="ac-ptitle"></p></div></section>
      <div class="kpis k5" id="ac-kpis"></div>
      <section class="card"><div class="ch"><h3>Gasto e resultado por dia</h3><div class="seg" id="ac-mseg" role="group" aria-label="Métrica do gráfico"></div><button class="btn sm ghost" type="button" id="ac-tblbtn" aria-pressed="false">Ver tabela</button></div><div class="cb"><div class="legend" id="ac-leg"></div><div class="chart" id="ac-chart" style="min-height:330px"></div><div id="ac-ctable" hidden></div></div></section>
      <section class="card" id="ac-periods"><div class="ch"><h3>Períodos</h3><span class="note">Toque numa linha para trocar o período da página. Cada número compara com o período anterior de mesmo tamanho.</span></div><div class="cb stack" id="ac-grid"></div></section>
      <section class="card" id="ac-funnel"><div class="ch"><h3>Funil do período</h3></div><div class="cb stack" id="ac-fun"></div></section>
      <section class="card" id="ac-urls"><div class="ch"><h3>URLs de destino - período</h3><span id="ac-uupd"></span></div><div class="cb stack" id="ac-urlbox"></div></section>
      <section class="card" id="ac-dow"><div class="ch"><h3>Dias da semana</h3></div><div class="cb stack" id="ac-dowbox"></div></section>
      <section class="card" id="ac-tree"><div class="ch"><h3>Campanhas, ad sets e anúncios</h3><span id="ac-tupd"></span></div><div class="cb stack" id="ac-treebox"></div></section>`);
    el.onclick = (e) => {
      const j = e.target.closest("[data-jump]");
      if (j) { e.preventDefault(); NS.syncHash(j.dataset.jump); document.getElementById(SECTIONS[j.dataset.jump])?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); return; }
      const pc = e.target.closest("[data-period]");
      if (pc) { ST.ui.period = pc.dataset.period; saveUi(); bus.emit("period"); return; }
    };
    const ads = $("#ac-ads");
    if (ads) ads.onclick = (e) => { e.preventDefault(); ST.ui.builder = { accId: acc.id }; saveUi(); NS.go("ad-builder"); };
    $("#ac-ask").onclick = (e) => { e.preventDefault(); NS.askAbout(acc.id); };
    $("#ac-edit").onclick = (e) => { e.preventDefault(); ST.ui.targets.accId = acc.id; saveUi(); NS.go("targets"); };
    $("#ac-period").onclick = async (e) => {
      const b = e.currentTarget;
      b.disabled = true;
      const r = rangeFor(acc);
      if (r.preset === "today") await readToday(acc, { refresh: true, pri: 1 });
      else await readRange(acc, r, { refresh: true, pri: 1 });
      await this.loadTree(true);
      b.disabled = false;
    };
    $("#ac-force").onclick = async (e) => {
      const b = e.currentTarget;
      b.disabled = true;
      await forceAccount(acc);
      if (NS.runRound) await NS.runRound({ acc, force: true });
      await this.loadTree(true);
      b.disabled = false;
      toast("Conta sincronizada de novo com o Meta.");
    };
    $("#ac-tblbtn").onclick = (e) => {
      const on = e.currentTarget.getAttribute("aria-pressed") !== "true";
      e.currentTarget.setAttribute("aria-pressed", String(on));
      $("#ac-ctable").hidden = !on;
    };
    this.sections();
    this.loadTree();
    this.ensureRanges();
    NS.syncHash();
    if (NS.curSection && SECTIONS[NS.curSection]) { NS.skipScroll = true; requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(SECTIONS[NS.curSection])?.scrollIntoView())); }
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
    const tz = tzOf(acc) || SP;
    setHTML($("#ac-upd"), isBusy(acc.id) ? h`<span class="upd spin">atualizando em segundo plano</span>` : "");
    this.source(acc);
    this.attr(acc);
    // period panel
    setHTML($("#ac-pbar"), h`<div class="seg wrap" role="group" aria-label="Período">${PERIODS.map((p) => h`<button type="button" data-period="${p.k}" aria-pressed="${ST.ui.period === p.k}">${p.short}</button>`)}<button type="button" id="ac-custom" aria-pressed="${ST.ui.period === "custom"}">Personalizado</button></div><span class="spacer"></span><button type="button" class="btn sm" id="ac-cmp">Comparação: ${cr ? cr.label : r.preset === "today" ? "ontem ainda não está final" : "nenhuma"}</button>`);
    $("#ac-custom").onclick = (e) => periodPicker(e.currentTarget);
    $("#ac-cmp").onclick = (e) => cmpPicker(e.currentTarget);
    const td = ST.today[acc.id];
    const title = r.preset === "today"
      ? h`Hoje (parcial, atualizado às ${td && td.storedAt ? timeIn(td.storedAt, tz) : "-"} no fuso da conta)${cr ? h` <span class="muted small">comparando com ontem completo (${fmtD(cr.since)})</span>` : h` <span class="muted small">ontem ainda não tem versão final (fica às ${finalAt(acc)} no fuso da conta)</span>`}`
      : r.pending
        ? h`${r.label} (${fmtDLong(r.since)}) <span class="muted small">ainda não tem versão final: fica pronta às ${finalAt(acc)} no fuso da conta (${tz}). Até lá os números deste dia não aparecem.</span>`
        : h`${r.label}: ${fmtDLong(r.since)} a ${fmtDLong(r.until)} <span class="muted small">dias completos e finais no fuso da conta${r.clamped ? " (o fim foi ajustado para o último dia final)" : ""}${cr ? `, comparando com ${fmtDLong(cr.since)} a ${fmtDLong(cr.until)}` : ""}</span>`;
    setHTML($("#ac-ptitle"), title);
    // KPIs
    setHTML($("#ac-kpis"), kpiKeys(acc).map((k) => {
      const v = t ? mval(k, t, acc) : null;
      const p = c ? mval(k, c, acc) : null;
      const sub = k === "cvr" ? [["Definição", convDef(acc, convOf(t, acc))]] : k === "spend" ? (acc.type === "ecommerce" ? [["Compras", fmt.int(t && t.purchases)], ["Valor das compras", fmt.money(t && t.purchaseValue, cur)]] : [["Cliques no link", fmt.int(t && t.linkClicks)]]) : k === "ctrLink" ? [["CPC de link", fmt.money(mval("cpcLink", t, acc), cur)], ["CPM", fmt.money(mval("cpm", t, acc), cur)]] : goalLine(acc, k);
      const val = k === "cvr" ? (t ? convCell(acc, t) : "-") : t ? mfmt(k, v, cur) : "-";
      return h`<div class="card kpi"><span class="l">${mLabel(acc, k)}</span><span class="v">${val}</span>
        <span class="row">${cr && t && c ? deltaHTML(k, v, p, cur, ST.settings.thresholdPct) : ""}${cr && c ? h`<span class="prev">antes ${k === "cvr" ? fmt.pct(p) : mfmt(k, p, cur)}</span>` : ""}</span>
        <span class="s">${sub.map(([a, b]) => h`<span>${a}: <b>${b}</b></span>`)}</span></div>`;
    }).map(String).join(""));
    if (!t && readability(acc).ok === true && !r.pending) this.ensureRanges();
    this.chart(acc, r, cr);
    this.grid(acc, r);
    this.funnel(acc, t, cur);
    this.warn(acc);
    const tr = ST.trees[this.treeKey()];
    NS.urlSection(acc, tr, r);
    NS.dowSection(acc, r);
  },
  source(acc) {
    const box = $("#ac-src");
    if (!box) return;
    const tz = tzOf(acc) || SP;
    const td = ST.today[acc.id];
    const ser = ST.series[acc.id];
    const csv = ser && ser.source === "csv";
    setHTML(box, h`<span><b>Fonte:</b> ${csv ? "CSV manual importado do Ads Manager (outra rota)" : "Meta via MCP (leitura direta, só leitura)"}</span><span>Hoje lido às ${td && td.storedAt ? timeIn(td.storedAt, tz) : "-"} (${tz})</span><span>Série diária até ${ser && ser.through ? fmtD(ser.through) : "-"}${ser && ser.final ? " (versão final)" : ""}, lida ${ser && ser.fetchedAt ? fmtWhen(ser.fetchedAt) : "-"}</span>`);
  },
  attr(acc) {
    const box = $("#ac-attr");
    if (!box) return;
    const tr = ST.trees[this.treeKey()];
    const a = attrSummary(acc, tr);
    const exp = acc.attrExpected || ST.settings.attrExpected;
    const diff = a && a.some(([k]) => k !== exp);
    setHTML(box, h`<span><b>Atribuição:</b> ${!a ? "lendo dos ad sets..." : a.length ? a.map(([k, n]) => `${attrPt(k)} (${n} ad set${n > 1 ? "s" : ""})`).join(" · ") : "sem ad set com gasto no período"}</span><span class="muted" title="O Meta aplica a janela do próprio ad set a todas as métricas; outra janela só mudaria results e cost_per_result.">Enviada em toda leitura: ${NS.ATTR_SENT.join(", ")} (a do próprio ad set)</span>${diff ? h`<span class="chip warn" title="Configurável por conta em Clients">diferente da esperada: ${attrPt(exp)}</span>` : ""}`);
  },
  chart(acc, r, cr) {
    const cur = acc.currency || "USD";
    const ecom = acc.type === "ecommerce";
    const opts = ecom ? [["roas", "ROAS"], ["cpa", "CPA"], ["purchases", "Compras"]] : [["cpl", costLabel(acc)], ["results", resLabel(acc)]];
    const mk = opts.some((o) => o[0] === ST.ui.chartM) ? ST.ui.chartM : opts[0][0];
    setHTML($("#ac-mseg"), opts.map(([k, l]) => h`<button type="button" data-m="${k}" aria-pressed="${k === mk}">${l}</button>`).map(String).join(""));
    for (const b of $$("#ac-mseg button")) b.onclick = () => { ST.ui.chartM = b.dataset.m; saveUi(); this.chart(acc, rangeFor(acc), cmpRangeFor(acc, rangeFor(acc))); };
    const y = lastFinal(acc);
    const end = r.preset === "today" || r.pending ? y : r.until;
    const len = r.preset === "today" || r.pending ? 1 : daysBetween(r.since, r.until) + 1;
    const start = addDays(end, -(Math.max(28, len) - 1));
    const days = daysIn(acc, start, end);
    const byDate = Object.fromEntries(seriesDays(ST.series[acc.id]).map((d) => [d.date, d]));
    const shift = cr && r.preset !== "today" ? daysBetween(cr.since, r.since) : null;
    const val = (d) => {
      if (!d) return null;
      if ((mk === "cpa" || mk === "cpl") && !(resultsOf(d, acc) > 0)) return null;
      if (mk === "roas" && !(d.spend > 0)) return null;
      return mval(mk, d, acc);
    };
    const pts = days.map((d) => ({ date: d.date, spend: d.spend, m: val(d), cm: shift !== null ? val(byDate[addDays(d.date, -shift)]) : null }));
    const tg = acc.targets || {};
    const refs = [];
    if (mk === "roas") { if (isNum(tg.roasBreakeven)) refs.push({ v: tg.roasBreakeven, label: "Breakeven" }); if (isNum(tg.roasTarget)) refs.push({ v: tg.roasTarget, label: "Meta" }); }
    if (mk === "cpa") { if (isNum(tg.cpaBreakeven)) refs.push({ v: tg.cpaBreakeven, label: "CPA BE" }); if (isNum(tg.cacLtv)) refs.push({ v: tg.cacLtv, label: "CAC LTV" }); if (isNum(tg.cpaTarget)) refs.push({ v: tg.cpaTarget, label: "Alvo" }); if (isNum(tg.cppTarget)) refs.push({ v: tg.cppTarget, label: "Alvo" }); }
    if (mk === "cpl" && isNum(tg.cplTarget)) refs.push({ v: tg.cplTarget, label: "Alvo" });
    const ml = opts.find((o) => o[0] === mk)[1] + " por dia";
    setHTML($("#ac-leg"), h`<span><i class="box" style="background:var(--s1)"></i>Gasto</span><span><i style="background:var(--s2)"></i>${ml}</span>${shift !== null ? h`<span><i style="background:var(--muted)"></i>Período de comparação (alinhado por dia)</span>` : ""}${refs.length ? h`<span><i class="dash"></i>Metas</span>` : ""}${r.preset !== "today" && len < 28 ? h`<span class="muted">Faixa azul = período escolhido; ${Math.max(28, len)} dias de contexto</span>` : ""}`);
    const box = $("#ac-chart");
    if (!days.length) { setHTML(box, h`<p class="note" style="padding:40px 0">Sem série diária ainda.</p>`); setHTML($("#ac-ctable"), ""); return; }
    const notes = (NS.notesFor ? NS.notesFor(acc.id) : []).filter((n) => n.date >= start && n.date <= end);
    mountChart(box, () => drawStack(box, { days: pts, mKey: mk, mLabel: ml, cur, refs, band: r.preset === "today" || r.pending ? null : { since: r.since, until: r.until }, notes, onNote: (id) => NS.openNote && NS.openNote(id), onDay: (date) => NS.newNote && NS.newNote(acc.id, date) }));
    setHTML($("#ac-ctable"), h`<div class="scroll"><table class="tbl"><thead><tr><th>Dia</th><th>Gasto</th><th>${ml}</th>${shift !== null ? h`<th>Comparação</th>` : ""}</tr></thead><tbody>${pts.map((p) => h`<tr><td class="lft">${fmtDLong(p.date)}</td><td>${fmt.money(p.spend, cur)}</td><td>${mfmt(mk, p.m, cur)}</td>${shift !== null ? h`<td>${mfmt(mk, p.cm, cur)}</td>` : ""}</tr>`)}</tbody></table></div>`);
  },
  // Period table: one row per period, sortable and filterable, each number against its previous period.
  grid(acc) {
    const box = $("#ac-grid");
    if (!box) return;
    const cur = acc.currency || "USD";
    const all = !!ST.ui.pcolsAll;
    const keys = pcols(acc, all);
    const rows = PERIODS.map((p) => { const rr = rangeFor(acc, p.k); const cc = cmpRangeFor(acc, rr, "prev"); const T = totalsFor(acc, rr); const C = cc ? totalsFor(acc, cc) : null; return { p, r: rr, T, C, i: PERIODS.indexOf(p) }; });
    const cols = [{ k: "per", label: "Período", lft: true, num: false, get: (x) => x.i }, ...keys.map((k) => ({ k, label: mLabel(acc, k), get: (x) => (x.T ? (k === "cvr" ? convOf(x.T.t, acc).v : mval(k, x.T.t, acc)) : null), unit: M[k] && M[k].fmt === "money" ? cur : M[k] && M[k].fmt === "pct" ? "%" : "" }))];
    const st = TK.st("periods", { sort: "per", dir: 1 });
    TK.use("periods", cols, () => this.grid(acc));
    const list = TK.apply(rows, cols, st);
    const cellv = (x, k) => {
      if (!x.T) return h`<span class="muted" title="${x.r.pending ? "Ainda sem versão final" : "Aguardando leitura"}">-</span>`;
      const v = k === "cvr" ? convOf(x.T.t, acc).v : mval(k, x.T.t, acc);
      const pending = RANGE_ONLY.has(k) && x.T.src === "series" && x.T.t[k] === undefined;
      const pv = x.C ? (k === "cvr" ? convOf(x.C.t, acc).v : mval(k, x.C.t, acc)) : null;
      const main = k === "cvr" ? convCell(acc, x.T.t) : pending && v === null ? h`<span class="muted" title="Lido da linha da conta do período">-</span>` : mfmt(k, v, cur);
      return h`${main}${x.C && !RANGE_ONLY.has(k) ? h`<br>${deltaHTML(k, v, pv, cur, ST.settings.thresholdPct)}` : ""}`;
    };
    setHTML(box, h`<div data-tk="periods">${TK.bar("periods", cols, st, { extra: h`<button type="button" class="btn sm ghost" id="pg-all" aria-pressed="${all}">${all ? "Menos colunas" : "Mais colunas"}</button>` })}
      <div class="scroll"><table class="tbl ptbl"><thead><tr>${cols.map((c) => TK.th("periods", c, st))}</tr></thead>
      <tbody>${list.map((x) => h`<tr class="click${ST.ui.period === x.p.k ? " on" : ""}" data-period="${x.p.k}" tabindex="0" title="Ver este período na página"><td class="lft"><b>${x.p.short}</b><br><small class="muted">${x.p.k === "today" ? "parcial" : x.r.pending ? "aguardando versão final" : `${fmtD(x.r.since)} a ${fmtD(x.r.until)}`}</small></td>${keys.map((k) => h`<td>${cellv(x, k)}</td>`)}</tr>`)}</tbody></table></div></div>
      <p class="note">Comparação: cada período contra o anterior de mesmo tamanho (Hoje contra ontem completo). Taxa de conversão = ${convDef(acc, { base: "lpv" })}. Alcance, frequência e outras métricas que não se somam por dia vêm da linha da conta do período, sem comparação.</p>`);
    $("#pg-all").onclick = () => { ST.ui.pcolsAll = !ST.ui.pcolsAll; saveUi(); this.grid(acc); };
    for (const tr of $$("#ac-grid tr[data-period]")) tr.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); tr.click(); } };
  },
  funnel(acc, t, cur) {
    const box = $("#ac-fun");
    if (!t) { setHTML(box, h`<p class="note">${rangeFor(acc).pending ? "Este período ainda não tem versão final." : "Sem números para este período ainda."}</p>`); return; }
    const ecom = acc.type === "ecommerce";
    // No impressions and no ViewContent in the funnel (briefing 4.2).
    const steps = ecom
      ? [{ label: "Cliques no link", v: t.linkClicks }, { label: "LPV", v: t.lpv }, { label: "ATC", v: t.atc }, { label: "IC", v: t.ic }, { label: "Compras", v: t.purchases }]
      : [{ label: "Cliques no link", v: t.linkClicks }, { label: "LPV", v: t.lpv }, { label: resLabel(acc), v: resultsOf(t, acc) }];
    const costs = ecom
      ? [["CPC de link", mval("cpcLink", t, acc)], ["Custo por ATC", mval("costAtc", t, acc)], ["Custo por IC", mval("costIc", t, acc)], ["CPA", mval("cpa", t, acc)]]
      : [["CPC de link", mval("cpcLink", t, acc)], ["Custo por LPV", mval("costLpv", t, acc)], [costLabel(acc), mval("cpl", t, acc)]];
    const max = Math.max(...steps.map((s) => s.v || 0), 1);
    const over = "Acima de 100%: os eventos da Meta não formam um grupo fechado; IC pode vir de sessões sem ATC atribuído no mesmo período.";
    setHTML(box, h`<p class="cov"><b>Taxa de conversão: </b>${convCell(acc, t)} <span class="muted small">(${convDef(acc, convOf(t, acc))})</span></p>
      <div class="funnel">${steps.map((s, i) => {
        const prev = i > 0 ? steps[i - 1].v : null;
        const rate = isNum(prev) && prev > 0 && isNum(s.v) ? (s.v / prev) * 100 : null;
        return h`<div class="fstep"><span>${s.label}</span><div class="ftrack"><div class="fbar" style="width:${(((s.v || 0) / max) * 100).toFixed(1)}%"></div></div><span class="fv"><b>${fmt.int(s.v)}</b>${i > 0 ? h`<small>${rate === null ? "sem %" : fmt.pct(rate)} do passo anterior${rate !== null && rate > 100 ? h` <span class="info-i" tabindex="0" role="img" aria-label="${over}" title="${over}">i</span>` : ""}</small>` : ""}</span></div>`;
      })}</div>
      <div class="cfun" aria-label="Funil de custo">${costs.map(([l, v], i) => h`${i ? h`<span class="arrow">›</span>` : ""}<span class="cf"><span>${l}</span><b>${fmt.money(v, cur)}</b></span>`)}</div>
      ${steps.some((s, i) => i > 0 && isNum(steps[i - 1].v) && steps[i - 1].v > 0 && s.v / steps[i - 1].v > 1) ? h`<p class="note">${over}</p>` : ""}`);
  },
  warn(acc) {
    const box = $("#ac-warn");
    if (!box) return;
    const tr = ST.trees[acc.id + "|" + rangeKey(rangeFor(acc))];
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
    const want = [r, cr].filter((x) => x && x.preset !== "today" && !x.pending);
    if (acc.type === "ecommerce") for (const p of PERIODS) if (p.k !== "today") { const x = rangeFor(acc, p.k); if (!x.pending) want.push(x); }
    for (const x of want) {
      const k = acc.id + "|" + rangeKey(x);
      const have = ST.ranges[k];
      // a recent closed period read on another day is read again in the background (late attribution)
      if ((!have || readOnOtherDay(acc, have.storedAt)) && !isBusy(acc.id, "range:" + rangeKey(x))) readRange(acc, x, { pri: x === r || x === cr ? 1 : 0, refresh: !!have });
    }
  },
  // ----- drill-down -----
  treeKey() { const acc = this.acc(); return acc.id + "|" + rangeKey(rangeFor(acc)) + (ST.ui.tree.showZero ? "|z" : ""); },
  async loadTree(force) {
    const acc = this.acc();
    if (!acc || readability(acc).ok !== true) { this.drawTree(); return; }
    const r = rangeFor(acc);
    if (r.pending) { this.drawTree(); return; }
    const key = this.treeKey();
    const prev = ST.trees[key];
    const stale = prev && !prev.loading && prev.at && r.preset !== "today" && readOnOtherDay(acc, prev.at);
    if (prev && !force && !prev.err && !stale) { this.drawTree(); NS.urlSection(acc, prev, r); this.attr(acc); return; }
    if (prev && prev.loading) return;
    ST.trees[key] = { ...(prev || {}), loading: true };
    this.drawTree();
    const res = await NS.loadTreeData(acc, r, { pri: 1, withZero: !!ST.ui.tree.showZero, refresh: !!force || !!stale });
    if (this.acc() !== acc) return;
    this.drawTree();
    this.warn(acc);
    this.attr(acc);
    NS.urlSection(acc, ST.trees[key], r);
    if (res && res.ad) {
      try { await ensureCrInfo(acc, res.ad.rows.filter((a) => a.spend > 0).map((a) => a.creative_id), { pri: 1 }); } catch (e) { /* the section says which creatives are still unread */ }
      if (this.acc() === acc) NS.urlSection(acc, ST.trees[key], rangeFor(acc));
    }
  },
  drawTree() {
    const acc = this.acc();
    const box = $("#ac-treebox");
    if (!acc || !box) return;
    if (NS.modalOpen) { this.treePending = true; return; }
    if (readability(acc).ok !== true) { setHTML(box, h`<p class="note">Sem leitura pelo Meta nesta conta.</p>`); return; }
    const r = rangeFor(acc);
    if (r.pending) { setHTML(box, h`<p class="note">Este período ainda não tem versão final (fica às ${finalAt(acc)} no fuso da conta).</p>`); setHTML($("#ac-tupd"), ""); return; }
    const tr = ST.trees[this.treeKey()];
    setHTML($("#ac-tupd"), tr && tr.loading ? h`<span class="upd spin">lendo campanhas, ad sets e anúncios</span>` : tr && tr.at ? h`<span class="upd">lido ${fmtWhen(tr.at)} · fonte Meta via MCP</span>` : "");
    if (!tr || (tr.loading && !tr.campaign)) { setHTML(box, h`<p class="note">Lendo a estrutura do período...</p>`); return; }
    if (tr.err && !tr.campaign) { setHTML(box, h`<div class="err-box"><b>Não deu para ler campanhas, ad sets e anúncios.</b><span>${tr.err}</span><button class="btn sm" type="button" id="tr-retry">Tentar de novo</button></div>`); $("#tr-retry").onclick = () => this.loadTree(true); return; }
    const cur = acc.currency || "USD";
    const ecom = acc.type === "ecommerce";
    const tsub = ST.ui.tree;
    tsub.open ||= {};
    const q = (tsub.q || "").trim().toLowerCase();
    const ads = tr.ad.rows, sets = tr.adset.rows, camps = tr.campaign.rows;
    const T = totalsFor(acc, r);
    const accSpend = T && T.t ? T.t.spend : null;
    const sumAds = ads.reduce((s, x) => s + (x.spend || 0), 0);
    const warns = [];
    const partial = ["campaign", "adset", "ad"].filter((l) => tr[l] && tr[l].mode === "active");
    if (partial.length) warns.push(h`<div class="warn-box small"><b>Leitura parcial: só objetos ativos</b><span>O Meta recusou a leitura completa ordenada por gasto (${partial.map((l) => ({ campaign: "campanhas", adset: "ad sets", ad: "anúncios" })[l]).join(", ")}). Objeto pausado que gastou no período pode ter ficado de fora.</span></div>`);
    if (["campaign", "adset", "ad"].some((l) => tr[l] && (tr[l].more || tr[l].cutByTime)) || (isNum(accSpend) && accSpend > 0 && sumAds < accSpend * 0.99 && !tsub.showZero))
      warns.push(h`<div class="warn-box small"><b>Lista cortada</b><span>${fmt.int(ads.length)} anúncios lidos${tr.ad.more || tr.ad.cutByTime ? " (o Meta tem mais)" : ""}, cobrindo ${isNum(accSpend) && accSpend > 0 ? fmt.pct((sumAds / accSpend) * 100, 1) : "-"} do gasto do período.</span></div>`);
    if (tr.err) warns.push(h`<div class="err-box small"><b>A última leitura falhou: mostrando a anterior (${fmtWhen(tr.at)}).</b><span>${tr.err} · ${fmtWhen(tr.errAt)}</span></div>`);
    // sort + range filter for the three levels
    const conv = (x) => (ecom ? x.purchases : resultsOf(x, acc));
    const cols = [
      { k: "spend", label: "Gasto", get: (x) => x.spend, unit: cur },
      { k: "res", label: ecom ? "Compras" : resLabel(acc), get: (x) => conv(x) },
      { k: "cost", label: ecom ? "CPA" : costLabel(acc), get: (x) => div(x.spend, conv(x)), unit: cur },
      ...(ecom ? [{ k: "roas", label: "ROAS", get: (x) => mval("roas", x, acc), unit: "x" }] : []),
      { k: "cvr", label: "Taxa de conversão", get: (x) => convOf(x, acc).v, unit: "%" },
      { k: "ctr", label: "CTR de link", get: (x) => mval("ctrLink", x, acc), unit: "%" },
      { k: "cpm", label: "CPM", get: (x) => mval("cpm", x, acc), unit: cur },
      { k: "impr", label: "Impressões", get: (x) => x.impressions },
      { k: "name", label: "Nome", num: false, get: (x) => String(x.name || "") },
    ];
    const st = TK.st("tree", { sort: "spend", dir: -1 });
    TK.use("tree", cols, () => this.drawTree());
    const pass = (x) => TK.apply([x], cols, { ...st, sort: null }).length === 1;
    const order = (list) => TK.apply(list, cols, { ...st, f: {} });
    const match = (x) => !q || String(x.name || "").toLowerCase().includes(q);
    const setsBy = groupBy(sets, (s) => s.campaign_id);
    const adsBy = groupBy(ads, (a) => a.adset_id);
    const okAd = (a) => pass(a) && match(a);
    const okSet = (s) => (pass(s) && match(s)) || (adsBy[s.id] || []).some(okAd);
    const okCamp = (c) => (pass(c) && match(c)) || (setsBy[c.id] || []).some(okSet);
    const showCamp = order(camps.filter(okCamp));
    // proven winner (briefing 7.4): at least N impressions and N conversions, ranked by spend
    const proven = ads.filter((a) => (a.impressions || 0) >= (ST.settings.provenMinImpr ?? 1000) && (conv(a) || 0) >= (ST.settings.provenMinConv ?? 10)).sort(by((a) => a.spend || 0, -1));
    const provenRank = Object.fromEntries(proven.map((a, i) => [a.id, i + 1]));
    const prospect = sumAds;
    const sumLine = (x) => {
      if (ecom) return h`<span><small>Gasto</small>${fmt.money(x.spend, cur)}</span><span><small>Compras</small>${fmt.int(x.purchases)}</span><span class="${costCls(acc, div(x.spend, x.purchases))}"><small>CPA</small>${fmt.money(div(x.spend, x.purchases), cur)}</span><span class="${roasCls(acc, mval("roas", x, acc))}" title="${isNum(x.metaRoas) ? `purchase_roas do Meta: ${fmt.ratio(x.metaRoas)}` : ""}"><small>ROAS</small>${fmt.ratio(mval("roas", x, acc))}</span><span><small>Conversão</small>${convCell(acc, x)}</span>`;
      const res = resultsOf(x, acc);
      return h`<span><small>Gasto</small>${fmt.money(x.spend, cur)}</span><span><small>${resLabel(acc)}</small>${fmt.int(res)}</span><span class="${costCls(acc, div(x.spend, res))}"><small>Custo por resultado</small>${fmt.money(x.metaCpr ?? div(x.spend, res), cur)}</span><span><small>CTR link</small>${fmt.pct(mval("ctrLink", x, acc))}</span><span><small>Conversão</small>${convCell(acc, x)}</span>`;
    };
    const node = (x, lvl, kids, extra = "") => {
      const id = lvl + ":" + x.id;
      const open = !!tsub.open[id] || (q && lvl !== "ad");
      const amL = lvl === "campaign" ? amLink(acc, { campaign: x.id }) : lvl === "adset" ? amLink(acc, { campaign: x.campaign_id, adset: x.id }) : amLink(acc, { campaign: x.campaign_id, adset: x.adset_id, ad: x.id });
      const verdict = lvl === "ad" && ST.settings.showVerdicts ? adVerdict(acc, x, prospect) : null;
      const pr = lvl === "ad" ? provenRank[x.id] : null;
      const dim = !pass(x) || !match(x);
      return h`<div class="tnode lvl-${lvl}${dim ? " dim" : ""}" data-node="${id}">
        <div class="tn-h" data-tog="${id}" role="button" tabindex="0" aria-expanded="${open}"><span class="tog">${open ? "−" : "+"}</span>
          <span class="tn-name"><b translate="no">${x.name || x.id}</b><small><span>${lvl === "campaign" ? "Campanha" : lvl === "adset" ? "Ad set" : "Anúncio"}</span><span class="chip">${x.effective_status || "-"}</span>${x.attribution_setting && x.attribution_setting !== "na" ? h`<span title="Configuração de atribuição (${x.attribution_setting})">atribuição: ${attrPt(x.attribution_setting)}</span>` : ""}${pr ? h`<span class="badge-x win" title="Pelo menos ${fmt.int(ST.settings.provenMinImpr)} impressões e ${fmt.int(ST.settings.provenMinConv)} ${ecom ? "compras" : "conversões"} no período; posição pelo gasto">Vencedor provado · ${pr}º</span>` : ""}${verdict ? h`<span class="badge-x ${verdict.k}" title="${verdict.tip}">${verdict.label}</span>` : ""}${extra}</small></span>
          <span class="tn-sum">${sumLine(x)}</span></div>
        ${open ? h`<div class="tn-b">${this.detail(acc, x, lvl)}<div class="row"><a class="btn sm ghost" href="${amL}" target="_blank" rel="noopener">Ads Manager ${icon("ext")}</a></div>${kids ? h`<div class="kids">${kids()}</div>` : ""}</div>` : ""}
      </div>`;
    };
    const html = showCamp.map((c) => node(c, "campaign", () => {
      const ss = order((setsBy[c.id] || []).filter(okSet));
      if (!ss.length) return h`<p class="note">Nenhum ad set com gasto neste período${tsub.showZero ? "" : " (use Mostrar sem gasto)"}.</p>`;
      return ss.map((s) => node(s, "adset", () => {
        const aa = order((adsBy[s.id] || []).filter(okAd));
        if (!aa.length) return h`<p class="note">Nenhum anúncio com gasto neste período.</p>`;
        return aa.map((a) => node(a, "ad", null));
      }, h`<span>${(adsBy[s.id] || []).length} anúncio(s)</span>`));
    }, h`<span>${(setsBy[c.id] || []).length} ad set(s)</span>`));
    const attrNote = attrSummary(acc, tr);
    setHTML(box, h`<div class="tree-tools">
        <input class="inp" type="search" id="tr-q" placeholder="Buscar por nome" aria-label="Buscar campanha, ad set ou anúncio" value="${tsub.q || ""}">
        <button class="btn sm" type="button" id="tr-exp">Expandir tudo</button><button class="btn sm" type="button" id="tr-col">Recolher tudo</button>
        <label class="row small"><input type="checkbox" id="tr-zero" ${tsub.showZero ? "checked" : ""}> Mostrar sem gasto</label>
      </div>
      <div data-tk="tree">${TK.bar("tree", cols, st)}</div>
      ${warns}
      <p class="note">Ordenação e filtro valem para os três níveis (um nível que não passa no filtro aparece apagado quando tem filho que passa). ${camps.length} campanha(s), ${sets.length} ad set(s) e ${ads.length} anúncio(s) com gasto no período.${proven.length ? ` ${proven.length} vencedor(es) provado(s).` : ""}</p>
      <div class="tree" id="tr-list">${showCamp.length ? html : h`<p class="note">${camps.length ? "Nada com esse nome ou filtro." : "Nenhuma campanha gastou neste período."}</p>`}</div>
      <p class="note">Atribuição: ${attrNote && attrNote.length ? attrNote.map(([k, n]) => `${attrPt(k)} (${n})`).join(" · ") : "-"}. Enviada em toda leitura: default (a do próprio ad set).</p>`);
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
      if (e.target.closest("a,button,input,label,summary")) return;
      const t = e.target.closest("[data-tog]");
      if (t) toggle(t.dataset.tog);
    };
    list.onkeydown = (e) => { const t = e.target.closest("[data-tog]"); if (t && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); toggle(t.dataset.tog); } };
    const openAds = ads.filter((a) => tsub.open["ad:" + a.id] || tsub.open["adset:" + a.adset_id]).map((a) => a.creative_id);
    if (openAds.length) this.loadCreatives(acc, openAds);
  },
  detail(acc, x, lvl) {
    const cur = acc.currency;
    const ecom = acc.type === "ecommerce";
    const keys = lvl === "ad"
      ? (ecom ? ["spend", "impressions", "reach", "frequency", "cpm", "ctrLink", "cpcLink", "linkClicks", "lpv", "costLpv", "atc", "costAtc", "ic", "costIc", "purchases", "cpa", "purchaseValue", "roas", "aov", "cvr", "clicks", "ctrAll", "cpcAll", "uniqueLinkClicks", "uniqueCtr", "outboundClicks", "outboundCtr", "postEngagement", "postReactions", "comments", "postSaves"] : ["spend", "impressions", "reach", "frequency", "cpm", "ctrLink", "cpcLink", "linkClicks", "clicks", "lpv", "results", "metaCpr", "cvr"])
      : (ecom ? ["spend", "purchases", "cpa", "roas", "aov", "purchaseValue", "cvr", "impressions", "reach", "frequency", "cpm", "ctrLink", "cpcLink", "linkClicks", "lpv", "costLpv", "atc", "costAtc", "ic", "costIc", "ctrAll", "clicks", "metaCpr"] : ["spend", "results", "cpl", "metaCpr", "cvr", "impressions", "reach", "frequency", "cpm", "ctrLink", "cpcLink", "linkClicks", "lpv", "costLpv", "ctrAll", "clicks"]);
    const cellOf = (k) => (k === "cvr" ? convCell(acc, x) : k === "roas" ? h`<span title="${isNum(x.metaRoas) ? `purchase_roas do Meta: ${fmt.ratio(x.metaRoas)}` : "purchase_roas do Meta: -"}">${fmt.ratio(mval("roas", x, acc))}</span>` : mfmt(k, mval(k, x, acc), cur));
    const mg = h`<div class="mgrid">${keys.map((k) => h`<div><span>${mLabel(acc, k)}</span><b>${cellOf(k)}</b></div>`)}${lvl !== "ad" && (isNum(x.dailyBudget) || isNum(x.lifetimeBudget)) ? h`<div><span>Orçamento</span><b>${isNum(x.dailyBudget) ? fmt.money(x.dailyBudget, cur) + "/dia" : fmt.money(x.lifetimeBudget, cur) + " total"}</b></div>` : ""}${lvl === "adset" && isNum(x.minSpend) ? h`<div><span>Mínimo diário</span><b>${fmt.money(x.minSpend, cur)}</b></div>` : ""}</div>`;
    if (lvl !== "ad") return mg;
    // ad: video metrics (only here) + creative. Without 3-second views the block is not shown.
    const has3 = isNum(x.plays3s) && x.plays3s > 0;
    const aprox = x.plays3sDerived ? " (aprox.)" : "";
    const vid = has3 ? h`<div class="stack"><b class="small">Vídeo (só no nível do anúncio)</b><div class="mgrid">
        <div><span>Views de 3 s${aprox}</span><b title="${x.plays3sDerived ? "O Meta não entrega views de 3 s por anúncio: gasto / custo por view de 3 s (arredondado em centavos pelo Meta)" : "3_second_video_plays"}">${fmt.int(x.plays3s)}</b></div>
        <div><span>Hook rate${aprox}</span><b title="${M.hookRate.formula}">${fmt.pct(mval("hookRate", x))}</b></div>
        <div><span>Hold rate${aprox}</span><b title="${M.holdRate.formula}">${fmt.pct(mval("holdRate", x))}</b></div>
        <div><span>ThruPlays</span><b>${fmt.int(x.thruplays)} (${fmt.pct(div(x.thruplays, x.plays3s) !== null ? div(x.thruplays, x.plays3s) * 100 : null, 1)} das views de 3 s)</b></div>
        <div><span>Custo por ThruPlay</span><b>${fmt.money(mval("costThruplay", x), cur)}</b></div>
        <div><span>Tempo médio assistido</span><b>${isNum(x.avgWatch) ? fmt.sec(x.avgWatch) : "sem leitura"}</b></div>
        <div><span>Views contínuas de 2 s</span><b>${isNum(x.cont2s) ? fmt.int(x.cont2s) : "sem leitura"}</b></div>
        <div><span>Video plays (inícios)</span><b>${fmt.int(x.videoPlays)}</b></div></div>
        <b class="small">Retenção (% das views de 3 s${aprox})</b>
        <div class="ret">${[25, 50, 75, 95, 100].map((p) => { const v = mval("ret" + p, x); return h`<div class="rr"><span>${p}%</span><span class="rt"><span class="rb" style="display:block;width:${isNum(v) ? clamp(v, 0, 100).toFixed(1) : 0}%"></span></span><b>${fmt.pct(v, 1)} <small class="muted">${fmt.int(x["p" + p])}</small></b></div>`; })}</div></div>` : "";
    return h`${mg}<div class="ad-media" data-creative="${x.creative_id || ""}">${this.creativeBox(acc, x)}<div class="stack">${vid}${this.copyBox(acc, x)}</div></div>`;
  },
  creativeBox(acc, ad) {
    const cr = NS.creatives && NS.creatives[ad.creative_id];
    const md = NS.media && NS.media[ad.creative_id];
    const vp = viewPostUrl(cr);
    const kind = cr ? (cr.object_type || (cr.video_id ? "VIDEO" : "")).toLowerCase() : "";
    const info = NS.CRI.map[String(ad.creative_id)] || (cr && !cr.missing ? destOf(cr) : null);
    const dest = info && safeUrl((info.u ?? info.url) || "");
    const links = h`${vp ? h`<a class="btn sm" href="${vp}" target="_blank" rel="noopener">View Post ${icon("ext")}</a>` : ""}${dest ? h`<a class="btn sm" href="${dest}" target="_blank" rel="noopener">Abrir destino ${icon("ext")}</a>` : ""}`;
    const fitStyle = md && md.w && md.h ? `aspect-ratio:${md.w}/${md.h};${md.w >= md.h ? "width:100%" : "width:min(100%,280px);margin-inline:auto"}` : "";
    if (md && md.videoAsset) return h`<div class="stack"><div class="thumb fit" style="${fitStyle}">${md.thumbAsset ? h`<img src="/_blob/${md.thumbAsset}" alt="Thumbnail do vídeo do anúncio">` : h`<span class="ph">Vídeo</span>`}<button class="play big" type="button" data-play="${md.videoAsset}" data-title="${ad.name || ""}" aria-label="Tocar o vídeo do anúncio"></button></div><div class="row">${links}</div></div>`;
    if (md && md.thumbAsset) return h`<div class="stack"><div class="thumb fit" style="${fitStyle}"><img src="/_blob/${md.thumbAsset}" alt="Imagem do anúncio"><button class="play" type="button" data-img="${md.thumbAsset}" data-title="${ad.name || ""}" aria-label="Ver a imagem grande" style="background:none"></button></div><div class="row">${links}</div></div>`;
    const why = !cr ? "Lendo o criativo..."
      : cr.missing ? "O Meta não devolveu este criativo."
      : md && md.err ? `${md.err}${md.retryAfter ? ` Nova tentativa depois de ${fmtD(md.retryAfter)}.` : ""}`
      : cr.object_type === "PRIVACY_CHECK_FAIL" ? "O Meta não libera a leitura deste criativo (PRIVACY_CHECK_FAIL). Abra pelo Ads Manager."
      : cr.product_set_id ? "Anúncio de catálogo (Advantage+): a mídia vem dos produtos do catálogo na hora da entrega, não de um arquivo só."
      : cr.partnership_ad_format || cr.instagram_branded_content || cr.facebook_branded_content ? "Partnership ad: o Meta costuma não liberar o arquivo. Use o View Post."
      : "A mídia ainda não foi copiada para o painel. A página não carrega arquivos do CDN do Meta e não abre o player do Facebook: a mídia é copiada uma vez para os arquivos do painel (Sync Status > Baixar mídia desta conta).";
    return h`<div class="stack"><div class="thumb"><span class="ph"><b>${kind ? kind.toUpperCase() : "Criativo"}</b><span>${why}</span></span></div><div class="row">${links}</div></div>`;
  },
  copyBox(acc, ad) {
    const cr = NS.creatives && NS.creatives[ad.creative_id];
    if (!cr) return h`<p class="note">Lendo a copy do anúncio...</p>`;
    const afs = cr.asset_feed_spec || {};
    const bodies = afs.bodies && afs.bodies.length ? afs.bodies.map((b) => b.text) : [cr.body || cr.object_story_spec?.link_data?.message || cr.object_story_spec?.video_data?.message].filter(Boolean);
    const titles = afs.titles && afs.titles.length ? afs.titles.map((b) => b.text) : [cr.title || cr.object_story_spec?.link_data?.name || cr.object_story_spec?.video_data?.title].filter(Boolean);
    const descs = afs.descriptions && afs.descriptions.length ? afs.descriptions.map((b) => b.text) : [cr.description || cr.object_story_spec?.link_data?.description || cr.object_story_spec?.video_data?.link_description].filter(Boolean);
    const d = destOf(cr);
    return h`<details class="copyd"><summary>Copy do anúncio</summary><div class="stack small" translate="no">${bodies.map((b, i) => h`<div class="copy-box"><span class="muted">Primary text ${bodies.length > 1 ? i + 1 : ""}</span>\n${b}</div>`)}
      ${titles.length ? h`<div><span class="muted">Headline:</span> ${titles.join(" | ")}</div>` : ""}${descs.length ? h`<div><span class="muted">Description:</span> ${descs.join(" | ")}</div>` : ""}
      <div><span class="muted">CTA:</span> ${cr.call_to_action_type || "-"}</div>${d.url ? h`<div style="overflow-wrap:anywhere"><span class="muted">URL:</span> ${d.url}${d.multi ? " (contém várias URLs, atribuído à primeira)" : ""}</div>` : ""}${cr.url_tags ? h`<div style="overflow-wrap:anywhere"><span class="muted">UTMs:</span> ${cr.url_tags}</div>` : ""}</div></details>`;
  },
  async loadCreatives(acc, ids) {
    NS.creatives ||= {};
    const need = uniq(ids.filter((id) => id && !NS.creatives[id]));
    if (!need.length) return;
    try {
      const list = await meta.readCreatives(need, { acc: acc.id, pri: 1 });
      for (const c of list) { NS.creatives[c.id] = c; NS.noteCreative(acc.id, c); }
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
    NS.syncHash();
  },
});

// One tree (campaigns, ad sets, ads) of a period, kept in ST.trees. On error the last good tree stays, with the
// reason and the time. Used by the account page and by the 3-hour round.
NS.loadTreeData = async (acc, r, o = {}) => {
  const key = acc.id + "|" + rangeKey(r) + (o.withZero ? "|z" : "");
  const prev = ST.trees[key] && ST.trees[key].campaign ? ST.trees[key] : null;
  try {
    const oo = { pri: o.pri ?? 0, withZero: !!o.withZero, refresh: !!o.refresh };
    const [campaign, adset, ad] = await Promise.all([meta.readTree(acc, r, "campaign", oo), meta.readTree(acc, r, "adset", oo), meta.readTree(acc, r, "ad", oo)]);
    ST.trees[key] = { campaign, adset, ad, at: Math.min(campaign.storedAt || Date.now(), adset.storedAt || Date.now(), ad.storedAt || Date.now()) };
    if (!o.withZero) ST.trees[acc.id + "|" + rangeKey(r)] = ST.trees[key];
    return ST.trees[key];
  } catch (e) {
    ST.trees[key] = prev ? { ...prev, loading: false, err: e.message || "Falha ao ler", errAt: Date.now() } : { err: e.message || "Falha ao ler a árvore", errAt: Date.now() };
    return prev;
  }
};

// Video player: native element, sound on when the browser allows, a big play button while paused, never stuck on
// the first frame. While it is open the screen does not swap data.
NS.playVideo = (assetId, title) => {
  const box = openModal(h`${mhead(title || "Vídeo do anúncio")}<div class="mbody"><div class="pvwrap"><video id="pv" src="/_blob/${assetId}" controls playsinline preload="auto"></video><button type="button" class="pvbig" id="pv-big" aria-label="Tocar" hidden></button></div><div class="row"><button class="btn sm" type="button" id="pv-sound" hidden>Tocar com som</button><span class="note" id="pv-note"></span></div></div>`, { wide: true });
  const v = box.querySelector("#pv");
  const snd = box.querySelector("#pv-sound");
  const big = box.querySelector("#pv-big");
  v.addEventListener("play", () => { big.hidden = true; });
  v.addEventListener("pause", () => { big.hidden = false; });
  v.addEventListener("ended", () => { big.hidden = false; });
  big.onclick = () => { v.play().catch(() => {}); };
  v.muted = false;
  v.play().catch(() => {
    v.muted = true;
    v.play().then(() => { snd.hidden = false; }).catch(() => { big.hidden = false; box.querySelector("#pv-note").textContent = "Aperte play para começar."; });
  });
  snd.onclick = () => { v.muted = false; v.play(); snd.hidden = true; };
  v.onerror = () => { big.hidden = true; box.querySelector("#pv-note").textContent = "O arquivo do vídeo não abriu. Tente baixar a mídia de novo em Sync Status."; };
};
NS.showImage = (assetId, title) => {
  openModal(h`${mhead(title || "Imagem do anúncio")}<div class="mbody"><img src="/_blob/${assetId}" alt="Imagem do anúncio" style="width:100%;max-height:78vh;object-fit:contain;border-radius:8px;background:#000"></div>`, { wide: true });
};
bus.on("modal:closed", () => {
  const v = VIEWS.conta;
  if (v.treePending) { v.treePending = false; if (currentKey === "conta") v.drawTree(); }
});
bus.on("crinfo", (id) => { if (currentKey === "conta" && ST.ui.accId === id && !NS.modalOpen) { const acc = ST.byId[id]; NS.urlSection(acc, ST.trees[VIEWS.conta.treeKey()], rangeFor(acc)); } });
