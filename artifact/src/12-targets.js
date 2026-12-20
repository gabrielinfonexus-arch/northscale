/* Targets: per-account goals with source, date and who changed them; breakeven calculator; pacing. */

const TFIELDS = {
  ecommerce: [
    ["roasBreakeven", "Breakeven ROAS", "ratio", "Abaixo disso a primeira compra dá prejuízo"],
    ["roasTarget", "Meta de ROAS", "ratio", "Verde a partir daqui (regra do ROAS)"],
    ["cpaBreakeven", "CPA breakeven", "money", "Com CAC LTV, decide o status pela regra do CPA"],
    ["cacLtv", "CAC máximo pelo LTV", "money", "Teto de CPA pagando com recompra"],
    ["cpaTarget", "CPA alvo", "money", "Só quando não há breakeven"],
    ["cppTarget", "Custo por compra alvo", "money", "Selo extra, não muda a cor (ex.: Lone abaixo de US$ 20)"],
    ["aovModel", "AOV modelo", "money", "AOV usado no modelo de metas"],
  ],
  leadgen: [["cplTarget", "CPL alvo", "money", "Custo por resultado alvo"]],
};
const parseInput = (s) => {
  if (s === null || s === undefined) return null;
  let t = String(s).trim().replace(/[\s%$]|US|R\$/g, "");
  if (!t) return null;
  const lc = t.lastIndexOf(","), ld = t.lastIndexOf(".");
  if (lc > -1 && ld > -1) t = lc > ld ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  else if (lc > -1) t = t.replace(/,/g, ".");
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};

view("targets", {
  title: "Targets",
  ctrls: ["acc"],
  render(el) {
    const acc = ST.byId[ST.ui.targets.accId || ST.ui.accId];
    if (!ST.accounts.length) { setHTML(el, h`<div class="card"><div class="empty"><h3>Nenhuma conta configurada</h3><a class="btn" href="#clients">Ir para Clients</a></div></div>`); return; }
    if (!acc) { this.list(el); return; }
    ST.ui.targets.accId = acc.id;
    ST.ui.accId = acc.id;
    renderCtrls();
    const t = acc.targets || {};
    const cur = acc.currency || "USD";
    const ecom = acc.type === "ecommerce";
    const fields = TFIELDS[ecom ? "ecommerce" : "leadgen"];
    const v = t.volume || {};
    const hist = (acc.targetsHistory || []).slice().reverse();
    const st = statusOf(acc);
    setHTML(el, h`
      <div class="row"><button class="btn ghost sm" type="button" id="tg-back">${icon("back")}Todas as metas</button><a class="btn ghost sm" href="#${NS.accHash(acc)}">Abrir o detalhe da conta</a></div>
      <section class="card"><div class="ch"><h2>${accLabel(acc)}</h2>${pill(st)}<span class="muted small">${st.reason}</span></div><div class="cb">
        <form class="form" id="tg-form">
          <p class="note">${ecom ? "E-commerce" : "Lead gen"} · moeda ${cur} · campo vazio = sem meta. As metas desta conta nunca são usadas em outra conta.</p>
          <div class="fgrid">${fields.map(([k, l, f, hint]) => h`<div class="fld"><label for="tg-${k}">${l}${f === "money" ? ` (${cur})` : ""}</label><input class="inp num" id="tg-${k}" name="${k}" inputmode="decimal" value="${isNum(t[k]) ? String(t[k]) : ""}"><span class="hint">${hint}</span></div>`)}</div>
          ${!ecom ? h`<div class="fgrid">
            <div class="fld"><label for="tg-vmin">Meta de volume: mínimo</label><input class="inp num" id="tg-vmin" inputmode="decimal" value="${isNum(v.min) ? String(v.min) : ""}"><span class="hint">${resLabel(acc)} no período. O mínimo decide "Volume abaixo".</span></div>
            <div class="fld"><label for="tg-vmax">Meta de volume: máximo</label><input class="inp num" id="tg-vmax" inputmode="decimal" value="${isNum(v.max) ? String(v.max) : ""}"><span class="hint">Opcional (faixa, ex.: 2 a 3)</span></div>
            <div class="fld"><label for="tg-vper">Período da meta de volume</label><select class="sel" id="tg-vper"><option value="">A confirmar (não decide o status)</option><option value="week" ${v.period === "week" ? "selected" : ""}>Por semana</option><option value="month" ${v.period === "month" ? "selected" : ""}>Por mês (vira x 7/30 na janela de 7 dias)</option></select></div>
          </div>` : ""}
          <div class="fgrid">
            <div class="fld"><label for="tg-site">Site</label><input class="inp" id="tg-site" value="${t.site || acc.domain || ""}" placeholder="exemplo.com"></div>
            <div class="fld"><label for="tg-budget">Orçamento do mês (opcional, para o pacing)</label><input class="inp num" id="tg-budget" inputmode="decimal" value="${isNum(t.monthlyBudget) ? String(t.monthlyBudget) : ""}"></div>
            <div class="fld"><label for="tg-src">Fonte desta mudança</label><input class="inp" id="tg-src" placeholder="Ex.: Client Health Tracker, conversa com o cliente" value=""><span class="hint">Fica no histórico com a data e quem mudou</span></div>
          </div>
          <div class="row"><button class="btn pri" type="submit">Salvar metas</button><span class="note" id="tg-msg"></span></div>
        </form></div></section>
      <div class="grid g2">
        <section class="card"><div class="ch"><h3>Calculadora de breakeven</h3></div><div class="cb form">
          <div class="fgrid">
            <div class="fld"><label for="bc-aov">AOV (${cur})</label><input class="inp num" id="bc-aov" inputmode="decimal" value="${isNum(t.aovModel) ? String(t.aovModel) : ""}"></div>
            <div class="fld"><label for="bc-cost">Custo total em % da receita</label><input class="inp num" id="bc-cost" inputmode="decimal" placeholder="Ex.: 67,28"><span class="hint">COGS + frete + taxas + outros custos variáveis</span></div>
            <div class="fld"><label for="bc-ltv">LTV (${cur}, opcional)</label><input class="inp num" id="bc-ltv" inputmode="decimal"></div>
          </div>
          <div id="bc-out" class="info-box">Preencha AOV e custo para ver o resultado.</div>
          <p class="note">Breakeven e CAC são tetos, não metas.</p>
          ${ecom ? h`<button class="btn sm" type="button" id="bc-use">Usar estes valores no formulário</button>` : ""}
        </div></section>
        <section class="card"><div class="ch"><h3>Pacing do mês</h3></div><div class="cb" id="tg-pace"></div></section>
      </div>
      <section class="card"><div class="ch"><h3>Histórico das metas</h3></div><div class="cb"><div class="hist">${hist.length ? hist.map((x) => h`<div><b>${fmtWhen(x.at)}</b> · ${x.byLabel || (x.by === DB.uid ? "Você" : x.by === "claude-seed" ? "Claude (carga inicial)" : "Outra pessoa")} · fonte: ${x.source || "-"}<br>${x.summary || ""}</div>`) : h`<p class="note">Sem histórico ainda.</p>`}</div></div></section>`);
    $("#tg-back").onclick = () => { ST.ui.targets.accId = null; saveUi(); this.render(el); renderCtrls(); };
    const calc = () => {
      const aov = parseInput($("#bc-aov").value), c = parseInput($("#bc-cost").value), ltv = parseInput($("#bc-ltv").value);
      if (!isNum(aov) || !isNum(c) || c >= 100 || c < 0) { $("#bc-out").textContent = "Preencha AOV e custo (entre 0 e 100%) para ver o resultado."; return null; }
      const m = 1 - c / 100;
      const out = { cpaBreakeven: aov * m, roasBreakeven: 1 / m, cacLtv: isNum(ltv) ? ltv * m : null, aovModel: aov };
      setHTML($("#bc-out"), h`<span>CPA breakeven = AOV x (1 - custo) = <b>${fmt.money(out.cpaBreakeven, cur)}</b></span><span>ROAS breakeven = 1 / (1 - custo) = <b>${fmt.ratio(out.roasBreakeven)}</b></span>${isNum(out.cacLtv) ? h`<span>CAC máximo pelo LTV = LTV x (1 - custo) = <b>${fmt.money(out.cacLtv, cur)}</b></span>` : ""}`);
      return out;
    };
    for (const id of ["bc-aov", "bc-cost", "bc-ltv"]) $("#" + id).oninput = calc;
    const use = $("#bc-use");
    use && (use.onclick = () => {
      const o = calc();
      if (!o) return;
      $("#tg-cpaBreakeven").value = o.cpaBreakeven.toFixed(2);
      $("#tg-roasBreakeven").value = o.roasBreakeven.toFixed(2);
      if (isNum(o.cacLtv)) $("#tg-cacLtv").value = o.cacLtv.toFixed(2);
      $("#tg-aovModel").value = o.aovModel.toFixed(2);
      $("#tg-msg").textContent = "Valores copiados. Confira e clique em Salvar metas.";
    });
    $("#tg-form").onsubmit = async (e) => {
      e.preventDefault();
      const next = {};
      const bad = [];
      for (const [k, l] of fields) {
        const n = parseInput($("#tg-" + k).value);
        if (Number.isNaN(n)) bad.push(l);
        else if (n !== null) next[k] = n;
      }
      if (!ecom) {
        const mn = parseInput($("#tg-vmin").value), mx = parseInput($("#tg-vmax").value), per = $("#tg-vper").value || null;
        if (Number.isNaN(mn) || Number.isNaN(mx)) bad.push("Meta de volume");
        else if (mn !== null) next.volume = { min: mn, max: mx !== null ? mx : mn, period: per };
      }
      const b = parseInput($("#tg-budget").value);
      if (Number.isNaN(b)) bad.push("Orçamento do mês"); else if (b !== null) next.monthlyBudget = b;
      const site = $("#tg-site").value.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
      if (site) next.site = site;
      if (bad.length) { $("#tg-msg").textContent = "Confira: " + bad.join(", "); return; }
      const temp = { ...acc, targets: next };
      const entry = { at: Date.now(), by: DB.uid || "?", source: $("#tg-src").value.trim() || "editado no painel", summary: targetSummary(temp), targets: next };
      const histNext = [...(acc.targetsHistory || []), entry].slice(-50);
      acc.targets = next;
      acc.targetsHistory = histNext;
      bus.emit("acc", acc.id);
      const ok = await DB.write("accounts", acc.id, { targets: next, targetsHistory: histNext }, "update");
      toast(ok ? "Metas salvas. As cores foram recalculadas." : "Não deu para salvar. Confira o login do Claude.", ok ? "" : "bad");
      this.render(el);
    };
    this.pace(acc);
  },
  pace(acc) {
    const box = $("#tg-pace");
    if (!box) return;
    const t = acc.targets || {};
    const cur = acc.currency || "USD";
    if (!isNum(t.monthlyBudget)) { setHTML(box, h`<p class="note">Preencha um orçamento do mês no formulário para ver o pacing.</p>`); return; }
    const today = todayIn(tzOf(acc) || SP);
    const m0 = today.slice(0, 8) + "01";
    const done = daysIn(acc, m0, addDays(today, -1)).reduce((s, d) => s + (d.spend || 0), 0);
    const td = ST.today[acc.id];
    const todaySpend = td && td.date === today ? td.row.spend || 0 : 0;
    const mtd = done + todaySpend;
    const [yy, mm] = today.split("-").map(Number);
    const dim = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
    const elapsed = Number(today.slice(8, 10)) - 1;
    const proj = elapsed > 0 ? (done / elapsed) * dim : null;
    const share = mtd / t.monthlyBudget;
    setHTML(box, h`<div class="stack"><div class="fstep"><span>Gasto no mês</span><div class="ftrack"><div class="fbar" style="width:${clamp(share * 100, 0, 100).toFixed(1)}%"></div></div><span class="fv"><b>${fmt.money(mtd, cur)}</b><small>${fmt.pct(share * 100, 0)} de ${fmt.money(t.monthlyBudget, cur)}</small></span></div>
      <p class="small">Projeção para o fim do mês pelo ritmo dos dias fechados: <b>${fmt.money(proj, cur)}</b>${isNum(proj) ? ` (${fmt.pct((proj / t.monthlyBudget) * 100, 0)} do orçamento)` : ""}.</p>
      <p class="note">Dias fechados até ontem pela série diária mais o gasto de hoje até agora.</p></div>`);
  },
  list(el) {
    const rows = ST.accounts.map((a) => ({ a, st: statusOf(a) }));
    setHTML(el, h`<p class="lead-line">Metas de cada conta. Clique numa conta para editar. Salvar recalcula as cores na hora, sem reler o Meta.</p>
      <section class="card"><div class="scroll"><table class="tbl"><thead><tr><th>Conta</th><th class="lft">Tipo</th><th class="lft">Meta</th><th class="lft">Última mudança</th><th>Status</th></tr></thead><tbody>
      ${rows.map(({ a, st }) => { const lst = (a.targetsHistory || []).slice(-1)[0]; return h`<tr class="click" data-tg="${a.id}"><td class="lft"><b>${accLabel(a)}</b><div class="acc-sub">${a.client || ""}</div></td><td class="lft nowrap">${a.type === "ecommerce" ? "E-commerce" : "Lead gen"}</td><td class="lft small">${targetSummary(a)}</td><td class="lft small">${lst ? h`${fmtWhen(lst.at)}<br><span class="muted">${lst.source || ""}</span>` : "-"}</td><td>${pill(st)}</td></tr>`; })}
      </tbody></table></div></section>
      ${this.settingsCard()}`);
    el.onclick = (e) => {
      const r = e.target.closest("[data-tg]");
      if (r) { ST.ui.targets.accId = r.dataset.tg; saveUi(); this.render(el); }
    };
    this.bindSettings(el);
  },
  // The decisions Gabriel still has to confirm (briefing 19/12, 12): defaults in use, all editable here.
  settingsCard() {
    const s = ST.settings;
    const num = (k, label, hint, unit = "") => h`<div class="fld"><label for="cfg-${k}">${label}${unit ? ` (${unit})` : ""}</label><input class="inp num" id="cfg-${k}" data-cfg="${k}" inputmode="decimal" value="${isNum(s[k]) ? String(s[k]).replace(".", ",") : ""}"><span class="hint">${hint}</span></div>`;
    return h`<section class="card" id="cfg"><div class="ch"><h3>Configurações (decisões que você ainda vai confirmar)</h3><span class="note">Padrões em uso até você confirmar. Mudar aqui recalcula a tela na hora, sem reler o Meta.</span></div><div class="cb form">
      <div class="fld"><label for="cfg-ai">IA do painel (Hive-Mind, AI Insights e a organização do Ad Builder)</label><select class="sel" id="cfg-ai" data-cfgs="aiEnabled"><option value="false" ${s.aiEnabled !== true ? "selected" : ""}>Pausada: nada gasta o seu limite do Claude</option><option value="true" ${s.aiEnabled === true ? "selected" : ""}>Ligada: cada pergunta, geração ou análise usa o seu limite</option></select><span class="hint">O resto do painel (leituras do Meta, rodada de 3 horas, tabelas e alertas) nunca usa o limite do Claude.</span></div>
      <div class="fgrid">
        <div class="fld"><label for="cfg-attr">1. Janela de atribuição esperada (padrão de todas as contas)</label><select class="sel" id="cfg-attr" data-cfgs="attrExpected">${["1d_view_7d_click", "7d_click", "1d_click", "1d_view_1d_click", "1d_view_7d_click_1d_ev", "7d_view_7d_click"].map((k) => h`<option value="${k}" ${s.attrExpected === k ? "selected" : ""}>${attrPt(k)}</option>`)}</select><span class="hint">O Meta aplica a janela de cada ad set a todas as métricas. O painel mostra a janela real e avisa quando é outra. Cada conta pode ter a sua em Clients.</span></div>
        ${num("smallLpv", "2. Amostra pequena: LPV mínimo", "Taxa de conversão com menos LPV fica cinza com o selo.")}
        ${num("smallConv", "2. Amostra pequena: conversões mínimas", "Taxa de conversão com menos conversões fica cinza com o selo.")}
        ${num("smallSharePct", "2. Amostra pequena: % do gasto", "Linha de URL ou de dia da semana abaixo disso ganha o selo.", "%")}
        ${num("bestPageSharePct", "3. Melhor página: % mínimo do gasto", "Só concorre a página com pelo menos esse % do gasto do período.", "%")}
        ${num("bestPageMinConv", "3. Melhor página: conversões mínimas", "Compras no e-commerce, leads no lead gen. Vence pelo KPI da conta.")}
        ${num("provenMinImpr", "4. Vencedor provado: impressões mínimas", "Só anúncios com pelo menos isso concorrem.")}
        ${num("provenMinConv", "4. Vencedor provado: conversões mínimas", "Compras no e-commerce, leads no lead gen. Ranking por gasto.")}
        <div class="fld"><label for="cfg-roas">5. ROAS</label><select class="sel" id="cfg-roas" data-cfgs="roasSource"><option value="calc" ${s.roasSource !== "meta" ? "selected" : ""}>Calculado: valor omni / gasto (igual em todos os níveis)</option><option value="meta" ${s.roasSource === "meta" ? "selected" : ""}>purchase_roas do Meta quando vier</option></select><span class="hint">O outro valor aparece no tooltip.</span></div>
        <div class="fld"><label for="cfg-verd">Selo de perdedor</label><select class="sel" id="cfg-verd" data-cfgs="showVerdicts"><option value="false" ${!s.showVerdicts ? "selected" : ""}>Sem selo de perdedor (padrão até você definir)</option><option value="true" ${s.showVerdicts ? "selected" : ""}>Mostrar Winner / Watch / Cut da regra antiga</option></select></div>
        ${num("finalLagHours", "Versão final do dia: horas depois de fechar", "Dia encerrado só aparece depois disso, no fuso da conta.", "h")}
      </div>
      <p class="note">6. Metas que faltam: Fair & White, Mitchell Canada, Kiaura e as metas de volume das contas de barco. Edite cada conta na tabela acima.</p>
      <div class="row"><button class="btn sm" type="button" id="cfg-reset">Voltar aos padrões</button><span class="note" id="cfg-msg"></span></div></div></section>`;
  },
  bindSettings(el) {
    const box = $("#cfg");
    if (!box) return;
    const save = debounce(async () => {
      const ok = await DB.write("settings", null, { ...ST.settings, id: undefined });
      const m = $("#cfg-msg");
      if (m) m.textContent = ok ? `salvo ${fmtWhen(Date.now())}` : "Não deu para salvar (sem o armazenamento do painel nesta visualização).";
      bus.emit("settings");
    }, 600);
    box.oninput = (e) => {
      const k = e.target.dataset.cfg;
      if (!k) return;
      const v = parseInput(e.target.value);
      if (isNum(v) && v >= 0) { ST.settings[k] = v; save(); }
    };
    box.onchange = (e) => {
      const k = e.target.dataset.cfgs;
      if (!k) return;
      ST.settings[k] = k === "showVerdicts" || k === "aiEnabled" ? e.target.value === "true" : e.target.value;
      save();
    };
    $("#cfg-reset").onclick = () => {
      for (const k of ["attrExpected", "smallLpv", "smallConv", "smallSharePct", "bestPageSharePct", "bestPageMinConv", "provenMinImpr", "provenMinConv", "roasSource", "showVerdicts", "finalLagHours"]) ST.settings[k] = DEFAULT_SETTINGS[k];
      save();
      this.render(el);
    };
  },
  onAcc(id) { if (!ST.ui.targets.accId) this.render($("#view")); else if (id === ST.ui.targets.accId) this.pace(ST.byId[id]); },
});
bus.on("acc-pick", (id) => {
  if (currentKey === "targets") { ST.ui.targets.accId = id; saveUi(); VIEWS.targets.render($("#view")); }
});
