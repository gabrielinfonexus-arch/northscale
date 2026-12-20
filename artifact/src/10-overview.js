/* Dashboard > Visão Geral (home): every account against its own target. */

const targetSummary = (NS.targetSummary = (acc) => {
  const t = acc.targets || {};
  const cur = acc.currency || "USD";
  const m = (v) => fmt.money(v, cur);
  const parts = [];
  if (acc.type === "ecommerce") {
    if (isNum(t.cpaBreakeven)) parts.push(`CPA BE ${m(t.cpaBreakeven)}`);
    if (isNum(t.cacLtv)) parts.push(`CAC LTV ${m(t.cacLtv)}`);
    if (isNum(t.roasBreakeven)) parts.push(`BE ROAS ${fmt.ratio(t.roasBreakeven)}`);
    if (isNum(t.roasTarget)) parts.push(`meta ROAS ${fmt.ratio(t.roasTarget)}`);
    if (isNum(t.cpaTarget)) parts.push(`CPA alvo ${m(t.cpaTarget)}`);
    if (isNum(t.cppTarget)) parts.push(`custo/compra < ${m(t.cppTarget)}`);
  } else {
    if (isNum(t.cplTarget)) parts.push(`${costLabel(acc)} ${m(t.cplTarget)}`);
    const v = t.volume;
    if (v && isNum(v.min)) {
      const rng = isNum(v.max) && v.max !== v.min ? `${fmt.int(v.min)} a ${fmt.int(v.max)}` : fmt.int(v.min);
      parts.push(`${rng} ${resLabel(acc, true)}${v.period === "week" ? "/semana" : v.period === "month" ? "/mês" : " (período a confirmar)"}`);
    }
  }
  return parts.length ? parts.join(" · ") : acc.type === "ecommerce" ? "Sem meta" : "Sem KPI";
});
const STATUS_ORDER = { red: 0, yellow: 1, green: 2, gray: 3 };

function ovData(acc) {
  const st = statusOf(acc);
  const w7 = win(acc, 7), w28 = win(acc, 28);
  const td = ST.today[acc.id];
  const tdOk = td && td.row && td.date === todayIn(tzOf(acc) || SP);
  return { acc, st, w7, w28, td: tdOk ? td : null, badges: badgesFor(acc, w7, ST.settings) };
}
const costCls = (acc, cost) => {
  const t = acc.targets || {};
  if (!isNum(cost)) return "";
  const rule = ruleOf(acc);
  if (rule === "ecom_cpa_ltv") return cost <= t.cpaBreakeven ? "c-good" : cost <= t.cacLtv ? "c-warn" : "c-bad";
  if (rule === "ecom_roas") return isNum(t.cppTarget) ? (cost <= t.cppTarget ? "c-good" : "c-warn") : "";
  const tg = rule === "ecom_cpa" ? t.cpaTarget : rule === "lead_cpl" ? t.cplTarget : null;
  if (!isNum(tg)) return "";
  return cost <= tg ? "c-good" : cost <= tg * 1.25 ? "c-warn" : "c-bad";
};
const roasCls = (acc, r) => {
  const t = acc.targets || {};
  if (!isNum(r) || ruleOf(acc) !== "ecom_roas") return ""; // ROAS only colours where ROAS decides the status
  if (isNum(t.roasTarget) && r >= t.roasTarget) return "c-good";
  if (r >= t.roasBreakeven) return isNum(t.roasTarget) ? "c-warn" : "c-good";
  return "c-bad";
};

function ovRow(d) {
  const { acc, st, w7, w28, td } = d;
  const cur = acc.currency || "USD";
  const ecom = acc.type === "ecommerce";
  const r7 = w7 ? resultsOf(w7, acc) : null, r28 = w28 ? resultsOf(w28, acc) : null;
  const c7 = w7 ? div(w7.spend, r7) : null, c28 = w28 ? div(w28.spend, r28) : null;
  const roas7 = w7 && ecom ? div(w7.purchaseValue, w7.spend) : null, roas28 = w28 && ecom ? div(w28.purchaseValue, w28.spend) : null;
  const ro = acc.access === "ro";
  const cv = (w) => (w ? NS.convCell(acc, w) : "-");
  const tr = td ? td.row : null;
  const trRes = tr ? resultsOf(tr, acc) : null;
  const busy = isBusy(acc.id);
  const ser = ST.series[acc.id];
  const err = (ST.today[acc.id] && ST.today[acc.id].err) || (ser && ser.err);
  const src = ser && ser.source === "csv" ? h`<span class="chip warn">fonte: CSV manual</span>` : "";
  const name = h`<a class="acc-name" translate="no" href="#${NS.accHash(acc)}">${accLabel(acc)}</a>`;
  const sub = h`<div class="acc-sub"><span>${acc.domain || ""}</span><span>${acc.client || ""}</span>${src}${busy ? h`<span class="upd spin">lendo</span>` : ""}${err && !busy ? h`<span class="chip bad" title="${err}">erro na última leitura</span>` : ""}</div>`;
  const today = tr ? h`<div class="cell2"><b>${fmt.money(tr.spend, cur)}</b><span class="sub">${fmt.int(trRes)} ${ecom ? "compras" : resLabel(acc, true)} · ${ecom ? "CPA" : costLabel(acc)} ${fmt.money(div(tr.spend, trRes), cur)}${ecom ? ` · ROAS ${fmt.ratio(div(tr.purchaseValue, tr.spend))}` : ""}</span></div>` : h`<span class="muted">-</span>`;
  const st2 = h`<div class="cell2"><span class="sub clamp" style="max-width:240px;text-align:right;color:var(--ink2)" title="${st.reason}">${st.reason}</span>${d.badges.length ? h`<span class="row" style="justify-content:flex-end">${badges(d.badges)}</span>` : ""}</div>`;
  const table = h`<tr class="click" data-acc="${acc.id}">
    <td class="lft"><div class="row" style="gap:6px 8px">${name}${pill(st)}</div>${sub}</td>
    <td>${today}</td>
    <td class="lft small" style="max-width:190px">${targetSummary(acc)}</td>
    <td>${w7 ? fmt.money(w7.spend, cur) : "-"}</td>
    <td>${w7 ? fmt.int(r7) : "-"}</td>
    <td class="${costCls(acc, c7)}">${w7 ? fmt.money(c7, cur) : "-"}</td>
    <td class="${roasCls(acc, roas7)}">${ecom && w7 ? fmt.ratio(roas7) : "-"}</td>
    <td>${w28 ? fmt.money(w28.spend, cur) : "-"}</td>
    <td class="${costCls(acc, c28)}">${w28 ? fmt.money(c28, cur) : "-"}</td>
    <td class="${roasCls(acc, roas28)}">${ecom && w28 ? fmt.ratio(roas28) : "-"}</td>
    <td>${cv(w7)}</td>
    <td>${cv(w28)}</td>
    <td>${st2}</td>
    <td>${ro ? h`<span class="chip warn" title="Acesso só de visualização">Somente leitura</span>` : h`<a class="btn sm" href="#ad-builder" data-ads="${acc.id}" title="Adicionar novos anúncios">${icon("plus")}Ads</a>`}</td>
  </tr>`;
  const card = h`<article class="ovcard ${st.cls}" data-acc="${acc.id}">
    <div class="row"><div style="flex:1">${name}${sub}</div>${pill(st)}</div>
    <p class="line">${st.reason}</p>
    ${d.badges.length ? h`<div class="row">${badges(d.badges)}</div>` : ""}
    <p class="line"><span class="muted">Meta:</span> ${targetSummary(acc)}</p>
    <div class="kv">
      <div><span>Gasto 7d</span><b>${w7 ? fmt.money(w7.spend, cur) : "-"}</b></div>
      <div><span>${ecom ? "Compras" : resLabel(acc)} 7d</span><b>${w7 ? fmt.int(r7) : "-"}</b></div>
      <div><span>${ecom ? "CPA" : costLabel(acc)} 7d</span><b class="${costCls(acc, c7)}">${w7 ? fmt.money(c7, cur) : "-"}</b></div>
      <div><span>${ecom ? "ROAS 7d" : costLabel(acc) + " 28d"}</span><b>${ecom ? (w7 ? fmt.ratio(roas7) : "-") : w28 ? fmt.money(c28, cur) : "-"}</b></div>
    </div>
    <p class="line"><span class="muted">Hoje:</span> ${tr ? `${fmt.money(tr.spend, cur)} · ${fmt.int(trRes)} ${ecom ? "compras" : resLabel(acc, true)} · ${ecom ? "CPA" : costLabel(acc)} ${fmt.money(div(tr.spend, trRes), cur)}` : "-"}</p>
    <p class="line"><span class="muted">28 dias:</span> ${w28 ? `${fmt.money(w28.spend, cur)} · ${ecom ? "CPA" : costLabel(acc)} ${fmt.money(c28, cur)}${ecom ? ` · ROAS ${fmt.ratio(roas28)} · AOV ${fmt.money(div(w28.purchaseValue, w28.purchases), cur)}` : ""}` : "-"}</p>
    <p class="line"><span class="muted">Taxa de conversão:</span> 7d ${cv(w7)} · 28d ${cv(w28)}</p>
    ${ro ? h`<span class="chip warn">Somente leitura</span>` : h`<a class="btn" href="#ad-builder" data-ads="${acc.id}">${icon("plus")}Adicionar novos anúncios</a>`}
  </article>`;
  return { table, card };
}

const OV_COLS = () => {
  const c7 = (d) => (d.w7 ? div(d.w7.spend, resultsOf(d.w7, d.acc)) : null), c28 = (d) => (d.w28 ? div(d.w28.spend, resultsOf(d.w28, d.acc)) : null);
  const ro = (w, d) => (w && d.acc.type === "ecommerce" ? div(w.purchaseValue, w.spend) : null);
  return [
    { k: "name", label: "Conta", lft: true, num: false, get: (d) => accLabel(d.acc) },
    { k: "today", label: "Hoje (gasto)", get: (d) => (d.td ? d.td.row.spend : null) },
    { k: "goal", label: "Meta KPI", lft: true, num: false, sort: false, get: () => null },
    { k: "s7", label: "Gasto 7d", get: (d) => (d.w7 ? d.w7.spend : null) },
    { k: "r7", label: "Resultados 7d", get: (d) => (d.w7 ? resultsOf(d.w7, d.acc) : null) },
    { k: "c7", label: "Custo 7d", get: c7 },
    { k: "roas7", label: "ROAS 7d", get: (d) => ro(d.w7, d), unit: "x" },
    { k: "s28", label: "Gasto 28d", get: (d) => (d.w28 ? d.w28.spend : null) },
    { k: "c28", label: "Custo 28d", get: c28 },
    { k: "roas28", label: "ROAS 28d", get: (d) => ro(d.w28, d), unit: "x" },
    { k: "cv7", label: "Conv. 7d", get: (d) => (d.w7 ? convOf(d.w7, d.acc).v : null), unit: "%", tip: "compras (ou leads) / LPV x 100" },
    { k: "cv28", label: "Conv. 28d", get: (d) => (d.w28 ? convOf(d.w28, d.acc).v : null), unit: "%", tip: "compras (ou leads) / LPV x 100" },
    { k: "status", label: "Status", get: (d) => STATUS_ORDER[d.st.cls] ?? 9 },
  ];
};
view("visao-geral", {
  title: "Visão Geral",
  nav: "dashboard",
  ctrls: [],
  render(el) {
    if (!ST.loaded.accounts) { setHTML(el, h`<div class="card"><div class="empty"><span class="upd spin">Carregando as contas salvas</span></div></div>`); return; }
    if (!ST.accounts.length) {
      setHTML(el, h`<div class="card"><div class="empty"><h3>Nenhuma conta configurada ainda</h3><p>Adicione as contas do Meta que entram no painel em Clients. Cada conta guarda o tipo (lead gen ou e-commerce), o domínio e as metas.</p><a class="btn pri" href="#clients">Ir para Clients</a></div></div>`);
      return;
    }
    const y = ST.accounts.length ? fmtD(yday(ST.accounts[0])) : "-";
    setHTML(el, h`
      <section class="stack">
        <p class="lead-line">Dias completos até ontem (${y}, no fuso de cada conta). O status usa a janela de 7 dias contra a meta de cada conta.</p>
        <div class="row" id="ov-meta"></div>
      </section>
      <div class="sumcards" id="ov-sum"></div>
      <div class="ovbar">
        <input class="inp" type="search" id="ov-q" placeholder="Buscar por conta, nome no Meta ou domínio" aria-label="Buscar conta" value="${ST.ui.ov.q || ""}">
        <select class="sel" id="ov-client" aria-label="Grupo">${["all", ...uniq(ST.accounts.map((a) => a.client || "Sem grupo"))].map((c) => h`<option value="${c}" ${ST.ui.ov.client === c ? "selected" : ""}>${c === "all" ? "Todas" : c}</option>`)}</select>
        <select class="sel" id="ov-sort" aria-label="Ordenar">${[["orig", "Ordem original"], ["status", "Pior status primeiro"], ["spend", "Gasto 7d (maior)"], ["cost", "Custo 7d (maior)"], ["roas", "ROAS 7d (menor)"]].map(([k, l]) => h`<option value="${k}" ${ST.ui.ov.sort === k ? "selected" : ""}>${l}</option>`)}</select>
        <span class="spacer"></span>
        <button class="btn" type="button" id="ov-refresh">${icon("refresh")}Atualizar hoje agora</button>
      </div>
      <div id="ov-tk" data-tk="ov"></div>
      <div class="card ovtable"><div class="scroll"><table class="tbl" id="ov-tbl">
        <thead id="ov-head"></thead>
        <tbody id="ov-body"></tbody></table></div></div>
      <div class="ovcards" id="ov-cards"></div>
      <details class="how" id="ov-how"><summary>Como a atualização funciona</summary><div>
        <ul>
          <li><b>De onde vem cada número:</b> direto do Meta pelo conector "Facebook MCP - Meta Ads", com a sua conta e só leitura. Nenhum agente roda e nenhuma leitura gasta o seu uso do Claude.</li>
          <li><b>Hoje:</b> linha da conta com date_preset "today" no fuso da conta. Vence depois de ${ST.settings.todayStaleMin} minutos e é relida em segundo plano quando você abre o painel.</li>
          <li><b>7 e 28 dias:</b> somados da série diária de ${SERIES_DAYS} dias completos até ontem, no fuso da conta. A série é relida uma vez por dia quando o dia vira no fuso da conta. Reler a série inteira já pega as conversões que o Meta adiciona depois pela atribuição.</li>
          <li><b>Status:</b> sempre pela janela de 7 dias, contra a meta de cada conta, mesmo que você escolha outro período no detalhe.</li>
          <li><b>Cache:</b> a última leitura fica salva no seu espaço privado do painel. Ao abrir, ela aparece na hora com o horário e só o que venceu é lido de novo. No máximo 3 leituras ao mesmo tempo. Se o Meta limitar as chamadas, o painel espera 60 segundos e tenta uma vez.</li>
          <li><b>Conta sem leitura:</b> fica cinza com o motivo exato e nunca entra como zero. Ela é conferida de novo a cada abertura e volta sozinha quando o Meta liberar.</li>
        </ul></div></details>
      <p class="note">Resultados = compras omni nas contas de e-commerce e o evento de resultado de cada conta de serviço (leads, ou aplicações enviadas na JOI). Custo = CPA ou CPL. Taxa de conversão = compras (ou leads) / LPV x 100, ou / cliques no link quando não há LPV, marcado "(cliques)". Conta sem leitura nunca entra como zero.</p>`);
    const q = $("#ov-q");
    q.oninput = debounce(() => { ST.ui.ov.q = q.value; saveUi(); this.rows(); }, 150);
    $("#ov-client").onchange = (e) => { ST.ui.ov.client = e.target.value; saveUi(); this.rows(); };
    $("#ov-sort").onchange = (e) => { ST.ui.ov.sort = e.target.value; TK.st("ov").sort = null; saveUi(); this.rows(); };
    $("#ov-refresh").onclick = async (e) => {
      const b = e.currentTarget;
      b.disabled = true;
      await refreshExpired({ forceToday: true });
      b.disabled = false;
      toast("Hoje atualizado nas contas que leem pelo Meta.");
    };
    el.onclick = (e) => {
      const ads = e.target.closest("[data-ads]");
      if (ads) { e.preventDefault(); ST.ui.accId = ads.dataset.ads; ST.ui.builder = { accId: ads.dataset.ads }; saveUi(); NS.go("ad-builder"); return; }
      if (e.target.closest("a,button,select,input,summary")) return;
      const row = e.target.closest("[data-acc]");
      if (row) NS.go(NS.accHash(ST.byId[row.dataset.acc]));
      const sc = e.target.closest("[data-sum]");
      if (sc) { ST.ui.ov.filter = ST.ui.ov.filter === sc.dataset.sum ? null : sc.dataset.sum; saveUi(); this.rows(); }
    };
    this.rows();
  },
  data() { return ST.accounts.map(ovData); },
  rows() {
    const all = this.data();
    const ov = ST.ui.ov;
    const counts = { red: 0, yellow: 0, green: 0, gray: 0 };
    for (const d of all) counts[d.st.cls]++;
    const lbl = { red: ["Fora da meta", "Vermelho pela regra de cada conta"], yellow: ["Atenção / volume abaixo", "Inclui Dentro do LTV"], green: ["Dentro da meta", "Na meta pela janela de 7 dias"], gray: ["Sem KPI ou sem leitura", "Sem KPI, sem meta, sem gasto, aguardando ou sem leitura"] };
    setHTML($("#ov-sum"), ["red", "yellow", "green", "gray"].map((k) => h`<button type="button" class="sumcard ${k}" data-sum="${k}" aria-pressed="${ov.filter === k}"><span class="n">${counts[k]}</span><span class="l">${lbl[k][0]}</span><span class="d">${lbl[k][1]}</span></button>`).map(String).join(""));
    const ql = (ov.q || "").trim().toLowerCase();
    let list = all.filter((d) => (ov.client === "all" || (d.acc.client || "Sem grupo") === ov.client) && (!ov.filter || d.st.cls === ov.filter) && (!ql || [accLabel(d.acc), d.acc.metaName, d.acc.domain].some((s) => String(s || "").toLowerCase().includes(ql))));
    const c7 = (d) => (d.w7 ? div(d.w7.spend, resultsOf(d.w7, d.acc)) : null);
    const r7 = (d) => (d.w7 && d.acc.type === "ecommerce" ? div(d.w7.purchaseValue, d.w7.spend) : null);
    if (ov.sort === "status") list.sort(by((d) => STATUS_ORDER[d.st.cls]));
    else if (ov.sort === "spend") list.sort(by((d) => (d.w7 ? d.w7.spend : null), -1));
    else if (ov.sort === "cost") list.sort(by(c7, -1));
    else if (ov.sort === "roas") list.sort(by(r7, 1));
    // any column, with range filters, on top of the quick sorts
    const cols = OV_COLS();
    const st = TK.st("ov", { sort: null, dir: -1 });
    TK.use("ov", cols, () => this.rows());
    list = TK.apply(list, cols, st);
    setHTML($("#ov-tk"), TK.bar("ov", cols.filter((c) => c.sort !== false), st, { none: "(ordenação rápida acima)" }));
    setHTML($("#ov-head"), h`<tr>${cols.map((c) => (c.sort === false ? h`<th class="${c.lft ? "lft" : ""}">${c.label}</th>` : TK.th("ov", c, st)))}<th><span class="sr">Adicionar anúncios</span></th></tr>`);
    const rows = list.map(ovRow);
    setHTML($("#ov-body"), rows.length ? rows.map((r) => String(r.table)).join("") : h`<tr><td colspan="14" class="lft muted">Nenhuma conta com esse filtro.</td></tr>`);
    setHTML($("#ov-cards"), rows.length ? rows.map((r) => String(r.card)).join("") : h`<p class="muted">Nenhuma conta com esse filtro.</p>`);
    this.meta(all);
  },
  meta(all) {
    const readable = all.filter((d) => readability(d.acc).ok === true);
    const unread = all.filter((d) => readability(d.acc).ok === false);
    const err = all.filter((d) => ST.today[d.acc.id]?.err || ST.series[d.acc.id]?.err);
    const waiting = readable.filter((d) => !ST.series[d.acc.id]?.rows);
    const last = Math.max(0, ...all.map((d) => ST.today[d.acc.id]?.storedAt || 0));
    const busy = all.filter((d) => isBusy(d.acc.id)).length + meta.queue.length;
    setHTML($("#ov-meta"), h`<span class="chip">Última leitura de hoje: ${last ? fmtWhen(last) : "-"}</span>
      <span class="chip good">${readable.length - waiting.length} lidas</span>
      <span class="chip">${unread.length} sem leitura</span>
      ${err.length ? h`<span class="chip bad" title="Mantendo a leitura anterior">${err.length} com erro (mantendo a leitura anterior)</span>` : ""}
      ${waiting.length ? h`<span class="chip info">${waiting.length} aguardando</span>` : ""}
      ${busy ? h`<span class="upd spin">atualizando ${busy} leitura(s) em segundo plano${meta.waitingRate ? " (esperando o limite do Meta)" : ""}</span>` : ""}`);
  },
  onAcc(id) {
    if (!$("#ov-body")) return;
    const acc = ST.byId[id];
    if (!acc) return;
    const d = ovData(acc);
    const r = ovRow(d);
    const tr = $(`#ov-body tr[data-acc="${id}"]`);
    const card = $(`#ov-cards [data-acc="${id}"]`);
    if (tr) tr.outerHTML = String(r.table);
    if (card) card.outerHTML = String(r.card);
    const all = this.data();
    const counts = { red: 0, yellow: 0, green: 0, gray: 0 };
    for (const x of all) counts[x.st.cls]++;
    for (const b of $$("#ov-sum [data-sum]")) b.querySelector(".n").textContent = counts[b.dataset.sum];
    this.meta(all);
  },
});
