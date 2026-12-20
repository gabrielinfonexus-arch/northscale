/* AI Insights: cards per account (or across all accounts) with what changed, the likely cause apart
   from the fact, the risk and the next action. The numbers on a card are drawn by the page from the
   saved reads (never copied from Claude's text). Saved with the date; no schedule in v1.
   Billing: how many times the AI was used. */

const INS = (NS.INS = { gens: {}, loaded: false, busy: false, status: "" });
const INS_SEV = { critico: { l: "Crítico", c: "bad", o: 0 }, atencao: { l: "Atenção", c: "warn", o: 1 }, info: { l: "Info", c: "info", o: 2 } };
async function insLoad() {
  if (INS.loaded || !DB.ok) return;
  INS.loaded = true;
  const all = await DB.getAll("insights");
  for (const g of all) INS.gens[g.id] = g;
}
const insWin = (acc, k) => {
  const r = rangeFor(acc, k);
  return { r, p: cmpRangeFor(acc, r, "prev") };
};
const insCompact = (acc, t) => {
  if (!t) return null;
  const ec = acc.type === "ecommerce";
  const keys = ec ? ["spend", "purchases", "cpa", "roas", "aov", "cpm", "ctrLink", "cpcLink", "costAtc", "costIc"] : ["spend", "results", "cpl", "cpm", "ctrLink", "cpcLink", "costLpv", "cvr"];
  return Object.fromEntries(keys.map((k) => [aiLabel(acc, k), aiFmt(acc, k, t)]));
};
const insDeltas = (acc, t1, t2) => {
  if (!t1 || !t2) return null;
  const out = {};
  for (const k of aiKeys(acc)) { const c = compare(k, mval(k, t1, acc), mval(k, t2, acc), ST.settings.thresholdPct); if (c.d !== null) out[aiLabel(acc, k)] = `${fmt.signedPct(c.d)} (${c.tone === "good" ? "melhor" : c.tone === "bad" ? "pior" : "estável ou neutra"})`; }
  return out;
};
// The data one account's cards are written from. Reads the Meta only when nothing saved covers it.
async function insPack(acc, deep) {
  const rd = readability(acc);
  const ser = ST.series[acc.id];
  const csv = ser && ser.source === "csv";
  if (rd.ok !== true && !csv) return { id: acc.id, conta: accLabel(acc), legivel: false, motivo: rd.why || "sem leitura" };
  if (rd.ok === true && (!ser || !ser.rows || seriesStale(acc))) await readSeries(acc, { pri: 2 });
  const w7 = insWin(acc, "7d"), w28 = insWin(acc, "28d");
  const t7 = totalsFor(acc, w7.r), p7 = totalsFor(acc, w7.p), t28 = totalsFor(acc, w28.r), p28 = totalsFor(acc, w28.p);
  const st = statusOf(acc);
  const b = badgesFor(acc, win(acc, 7), ST.settings).map((x) => x.label);
  const pack = {
    id: acc.id, conta: accLabel(acc), cliente: acc.client || "", tipo: acc.type === "ecommerce" ? "e-commerce" : "lead gen", moeda: acc.currency || "USD", fuso: tzOf(acc) || "-",
    metas: targetSummary(acc), status7d: `${st.label}: ${st.reason}`, selos: b,
    janelas: {
      "7d": { datas: `${dmy(w7.r.since)} a ${dmy(w7.r.until)}`, numeros: insCompact(acc, t7 && t7.t) },
      "7d_anterior": { datas: `${dmy(w7.p.since)} a ${dmy(w7.p.until)}`, numeros: insCompact(acc, p7 && p7.t) },
      "7d_vs_anterior": insDeltas(acc, t7 && t7.t, p7 && p7.t),
      "28d": { datas: `${dmy(w28.r.since)} a ${dmy(w28.r.until)}`, numeros: insCompact(acc, t28 && t28.t) },
      "28d_vs_anterior": insDeltas(acc, t28 && t28.t, p28 && p28.t),
    },
    fonte: csv ? "CSV manual" : "Meta via MCP (série diária)",
    lidoEm: ser && ser.fetchedAt ? fmtWhen(ser.fetchedAt) : "-",
  };
  if (!deep) return pack;
  const y = yday(acc);
  pack.ultimos14dias = daysIn(acc, addDays(y, -13), y).map((d) => ({ data: dmy(d.date), gasto: aiFmt(acc, "spend", d), [resLabel(acc)]: fmt.int(resultsOf(d, acc) ?? 0), custo: aiFmt(acc, acc.type === "ecommerce" ? "cpa" : "cpl", d), ...(acc.type === "ecommerce" ? { ROAS: aiFmt(acc, "roas", d) } : {}) }));
  pack.alertas = wdAlerts().filter((a) => a.acc.id === acc.id).slice(0, 12).map((a) => `${SEV[a.sev].l}: ${a.title} - ${a.msg}`);
  const since60 = addDays(y, -60);
  pack.chartNotes = ST.notes.filter((n) => n.acc === acc.id && n.date >= since60).sort(by((n) => n.date, -1)).slice(0, 12).map((n) => `${dmy(n.date)} · ${catOf(n.cat)[1]} · ${n.title}${n.desc ? ": " + n.desc.slice(0, 200) : ""}`);
  if (rd.ok === true) {
    try {
      const [c7, cp] = await Promise.all([meta.readTree(acc, w7.r, "campaign", { pri: 2 }), meta.readTree(acc, w7.p, "campaign", { pri: 2 })]);
      const prev = Object.fromEntries(cp.rows.map((x) => [x.id, x]));
      const ids = uniq([...c7.rows.map((x) => x.id), ...cp.rows.map((x) => x.id)]);
      const rows = ids.map((id) => ({ a: c7.rows.find((x) => x.id === id), p: prev[id] })).sort(by((x) => (x.a ? x.a.spend : 0) + (x.p ? x.p.spend : 0) * 0.001, -1)).slice(0, 8);
      pack.campanhas7d = rows.map(({ a, p }) => ({ campanha: (a || p).name, statusMeta: (a || p).effective_status || "-", agora: insCompact(acc, a || null) || "sem gasto", antes: insCompact(acc, p || null) || "sem gasto" }));
    } catch (e) {
      pack.campanhas7d = `não deu para ler: ${(e && e.message) || "erro"}`;
    }
  }
  return pack;
}
const insPrompt = (scope, data, keys) => `You write the AI Insights cards of the NorthScale Dashboard for Gabriel (growth strategist, co-founder of NorthScale).
${NS.I18N && NS.I18N.lang === "en" ? "The dashboard is set to English: write the cards in English (this overrides the Portuguese rule below).\n" : ""}${AI_RULES}
CARDS
- One card = one change that matters for the money. "fact": what changed, with the numbers and the dates from DATA. "cause": the most likely cause as a hypothesis, using only signals in DATA (funnel steps, CPM, CTR, CPC, campaigns that moved, Chart Notes, alerts). If DATA supports no cause, write "Sem sinal claro nos dados" with confidence "baixa". "risk": what happens if nothing is done. "action": one concrete next step Gabriel can take (check or change something in Ads Manager, or look at a screen of the dashboard). Never say you did anything.
- severity: "critico" (losing money or broken: out of goal, spend stopped, no reading), "atencao" (getting worse or near the limit), "info" (good news or context).
- metrics: up to 4 keys from ${JSON.stringify(keys)} that support the card. window: "7d" (7 days against the 7 before) or "28d" (28 against the 28 before).
- ${scope === "all" ? 'Write 3 to 8 cards across the accounts, the most important first, each with "account" = the id from DATA. Skip accounts with nothing worth saying.' : "Write 2 to 5 cards, the most important first. If nothing changed much, write 1 card that says so."}
- "campaign": the exact campaign name from DATA when the card is about one campaign, else "".
Reply with ONLY this JSON:
{"cards":[{"account":"id","severity":"critico|atencao|info","title":"até 70 caracteres","fact":"","cause":"","confidence":"alta|média|baixa","risk":"","action":"","metrics":["${keys[0]}"],"window":"7d","campaign":""}]}
DATA:
${JSON.stringify(data)}`;
const INS_KEYS_E = ["spend", "purchases", "purchaseValue", "roas", "cpa", "aov", "cpm", "ctrLink", "cpcLink", "costAtc", "costIc", "cvr"];
const INS_KEYS_L = ["spend", "results", "cpl", "cpm", "ctrLink", "cpcLink", "costLpv", "cvr"];
const insClean = (cards, scope, accIds) => (Array.isArray(cards) ? cards : []).map((c) => {
  if (!c || typeof c !== "object") return null;
  if (scope !== "all" && c.account && String(c.account) !== scope && ST.byId[String(c.account)]) return null;
  const acc = ST.byId[scope === "all" ? String(c.account || "") : scope];
  if (!acc || !accIds.includes(acc.id) || !String(c.fact || "").trim()) return null;
  const keys = acc.type === "ecommerce" ? INS_KEYS_E : INS_KEYS_L;
  const sev = INS_SEV[c.severity] ? c.severity : "info";
  const t = (s, n) => noDash(String(s || "")).slice(0, n);
  return { acc: acc.id, sev, title: t(c.title, 90) || "Sem título", fact: t(c.fact, 900), cause: t(c.cause, 700), conf: ["alta", "média", "media", "baixa"].includes(c.confidence) ? c.confidence.replace("media", "média") : "baixa", risk: t(c.risk, 500), action: t(c.action, 500), metrics: uniq((Array.isArray(c.metrics) ? c.metrics : []).filter((k) => keys.includes(k))).slice(0, 4), window: c.window === "28d" ? "28d" : "7d", campaign: t(c.campaign, 200) };
}).filter(Boolean).sort(by((c) => INS_SEV[c.sev].o));

function insCardHTML(g, c, i) {
  const acc = ST.byId[c.acc];
  if (!acc) return "";
  const w = insWin(acc, c.window);
  const cur = totalsFor(acc, w.r), prev = totalsFor(acc, w.p);
  const fb = (g.fb || {})[i];
  const sev = INS_SEV[c.sev];
  const mets = (c.metrics.length ? c.metrics : [acc.type === "ecommerce" ? "cpa" : "cpl", "spend"]).map((k) => {
    const v1 = cur ? mval(k, cur.t, acc) : null, v2 = prev ? mval(k, prev.t, acc) : null;
    return h`<div><small>${aiLabel(acc, k)}</small><b>${v1 === null ? "-" : mfmt(k, v1, acc.currency || "USD")}</b> ${deltaHTML(k, v1, v2, acc.currency || "USD", ST.settings.thresholdPct)}<small>antes: ${v2 === null ? "-" : mfmt(k, v2, acc.currency || "USD")}</small></div>`;
  });
  return h`<article class="card ins sev-${sev.c}" data-card="${i}">
    <div class="ch"><span class="chip ${sev.c}">${sev.l}</span><h3>${c.title}</h3></div>
    <div class="cb stack small">
      <div class="row"><a href="#${NS.accHash(acc)}"><b>${accLabel(acc)}</b></a><span class="muted">${c.window === "28d" ? "28 dias" : "7 dias"} (${fmtD(w.r.since)} a ${fmtD(w.r.until)}) contra os ${c.window === "28d" ? "28" : "7"} anteriores${c.campaign ? ` · campanha ${c.campaign}` : ""}</span></div>
      <div><b>O que mudou</b><p>${c.fact || "-"}</p></div>
      <div><b>Causa provável</b> <span class="chip">hipótese · confiança ${c.conf}</span><p>${c.cause || "-"}</p></div>
      <div><b>Risco</b><p>${c.risk || "-"}</p></div>
      <div><b>Próxima ação</b><p>${c.action || "-"}</p></div>
      <div class="ins-m">${mets}</div>
      <p class="note">Números do painel (${cur ? (SRC_PT[cur.src] || "Meta via MCP") : "sem leitura"}${cur && cur.storedAt ? `, lido ${fmtWhen(cur.storedAt)}` : ""}), no fuso da conta.</p>
      <div class="row"><a class="btn sm" href="#${NS.accHash(acc)}">Ver dados</a><button type="button" class="btn sm ${fb === "up" ? "pri" : ""}" data-fb="up" aria-pressed="${fb === "up"}">Útil</button><button type="button" class="btn sm ${fb === "down" ? "pri" : ""}" data-fb="down" aria-pressed="${fb === "down"}">Não útil</button><button type="button" class="btn sm ghost" data-note="1">Virar Chart Note</button></div>
    </div></article>`;
}

view("ai-insights", {
  title: "AI Insights",
  ctrls: [],
  soft: false,
  async render(el) {
    ST.ui.ins ||= { scope: "all", genId: null };
    const ui = ST.ui.ins;
    await insLoad();
    if (currentKey !== "ai-insights") return;
    INS.sample = await capUse("sample");
    if (currentKey !== "ai-insights") return;
    const gens = Object.values(INS.gens).filter((g) => g.scope === ui.scope).sort(by((g) => g.at, -1));
    const g = (ui.genId && INS.gens[ui.genId] && INS.gens[ui.genId].scope === ui.scope ? INS.gens[ui.genId] : gens[0]) || null;
    const groups = groupBy(ST.accounts, (a) => a.client || "Outros");
    setHTML(el, h`
      <div class="card"><div class="cb stack">
        <div class="row"><select class="sel" id="in-scope" aria-label="Para quem gerar"><option value="all" ${ui.scope === "all" ? "selected" : ""}>Todas as contas</option>${Object.entries(groups).map(([gn, as]) => h`<optgroup label="${gn}">${as.map((a) => h`<option value="${a.id}" ${ui.scope === a.id ? "selected" : ""}>${accLabel(a)}</option>`)}</optgroup>`)}</select>
          <button class="btn pri" type="button" id="in-go" ${INS.sample && !INS.busy && !NS.aiPaused() ? "" : "disabled"}>${icon("spark")}Gerar insights</button><span class="note" id="in-msg">${INS.busy ? INS.status : NS.aiPaused() ? "IA do painel pausada (Targets > Configurações): nada aqui gasta o seu limite do Claude." : INS.sample ? "Usa o limite de uso do Claude da sua conta. Lê os números salvos e, se precisar, o Meta (só leitura). Nada é agendado." : "O Claude não está disponível nesta visualização."}</span></div>
        ${gens.length > 1 ? h`<div class="row small"><span class="muted">Gerados antes:</span>${gens.slice(0, 8).map((x) => h`<button type="button" class="btn sm ${x === g ? "pri" : "ghost"}" data-gen="${x.id}">${fmtWhen(x.at)} · ${x.cards.length} card(s)</button>`)}</div>` : ""}
      </div></div>
      ${g ? h`<div class="row"><h2 style="font-size:16px">Gerado ${fmtWhen(g.at)} · ${g.scope === "all" ? "todas as contas" : hvScopeLabel(g.scope)}</h2><span class="spacer"></span><span class="note">Os números dos cards vêm das leituras do painel, não do texto da IA.</span><button type="button" class="btn sm danger" id="in-del">Apagar do histórico</button></div>
        ${g.cards.length ? h`<div class="grid g2" id="in-cards">${g.cards.map((c, i) => raw(insCardHTML(g, c, i)))}</div>` : h`<div class="card"><div class="empty"><h3>Nenhum card</h3><p>A IA não achou nada que valesse um card nesta geração.</p></div></div>`}`
        : h`<div class="card"><div class="empty"><h3>Nenhum insight ainda</h3><p>Escolha "Todas as contas" ou uma conta e clique em "Gerar insights". Cada card traz o que mudou, a causa provável (separada do fato), o risco e a próxima ação.</p></div></div>`}`);
    $("#in-scope").onchange = (e) => { ui.scope = e.target.value; ui.genId = null; saveUi(); this.render(el); };
    $("#in-go").onclick = () => this.generate(el);
    const del = $("#in-del");
    if (del) del.onclick = async () => {
      if (del.dataset.sure !== "1") { del.dataset.sure = "1"; del.textContent = "Clique de novo para apagar"; return; }
      await DB.remove("insights", g.id);
      delete INS.gens[g.id];
      ui.genId = null;
      saveUi();
      this.render(el);
    };
    el.onclick = (e) => {
      const gb = e.target.closest("[data-gen]");
      if (gb) { ui.genId = gb.dataset.gen; saveUi(); this.render(el); return; }
      const card = e.target.closest("[data-card]");
      if (!card || !g) return;
      const i = Number(card.dataset.card);
      const c = g.cards[i];
      const f = e.target.closest("[data-fb]");
      if (f) {
        g.fb ||= {};
        g.fb[i] = g.fb[i] === f.dataset.fb ? null : f.dataset.fb;
        DB.write("insights", g.id, g);
        this.render(el);
        return;
      }
      if (e.target.closest("[data-note]")) {
        const acc = ST.byId[c.acc];
        noteForm({ acc: c.acc, date: acc ? yday(acc) : localYmd(), cat: "outro", title: c.title.slice(0, 120), desc: `${c.fact}\n\nCausa provável (hipótese): ${c.cause}\nPróxima ação: ${c.action}`.slice(0, 2000) });
      }
    };
  },
  async generate(el) {
    if (INS.busy || !INS.sample || NS.aiPaused()) return;
    const ui = ST.ui.ins;
    const scope = ui.scope;
    const msg = (t) => { INS.status = t; const m = $("#in-msg"); if (m) m.textContent = t; };
    INS.busy = true;
    const go = $("#in-go");
    if (go) go.disabled = true;
    try {
      let data, accIds, keys;
      if (scope === "all") {
        const list = ST.accounts.filter((a) => a.active !== false);
        msg(`Lendo os números de ${list.length} contas...`);
        data = await Promise.all(list.map((a) => insPack(a, false)));
        accIds = list.map((a) => a.id);
        keys = uniq([...INS_KEYS_E, ...INS_KEYS_L]);
        data = { contas: data, alertasAbertos: wdAlerts().slice(0, 30).map((a) => `${SEV[a.sev].l} · ${accLabel(a.acc)} (${a.acc.id}): ${a.title}`) };
      } else {
        const acc = ST.byId[scope];
        if (!acc) throw new Error("Conta não encontrada.");
        msg(`Lendo os números de ${accLabel(acc)} (série, campanhas, alertas e notas)...`);
        data = await insPack(acc, true);
        accIds = [acc.id];
        keys = acc.type === "ecommerce" ? INS_KEYS_E : INS_KEYS_L;
      }
      msg("Pedindo a análise ao Claude...");
      NS.aiUse("insights");
      const res = await INS.sample.json(insPrompt(scope, data, keys), { modelTier: "default", cache: false });
      const cards = insClean(res && res.cards, scope, accIds);
      const id = "g" + Date.now().toString(36) + rid(4);
      const gen = { id, scope, at: Date.now(), cards, fb: {} };
      INS.gens[id] = gen;
      await DB.write("insights", id, gen);
      ui.genId = id;
      saveUi();
      INS.status = "";
      toast(cards.length ? `${cards.length} card(s) gerado(s).` : "A IA não trouxe cards desta vez.");
    } catch (e) {
      INS.status = (e && (SAMPLE_ERR[e.code] || e.message)) || "Não deu para gerar agora.";
      toast(INS.status, "bad");
    } finally {
      INS.busy = false;
      if (currentKey === "ai-insights") { this.render(el); if (INS.status) { const m = $("#in-msg"); if (m) m.textContent = INS.status; INS.status = ""; } }
    }
  },
});

view("billing", {
  title: "Billing",
  ctrls: [],
  async render(el) {
    await aiUseLoad();
    if (currentKey !== "billing") return;
    const days = Object.keys(AIU.days).sort().reverse().slice(0, 30);
    const tot = { hive: 0, insights: 0, builder: 0 };
    for (const d of days) for (const k of Object.keys(tot)) tot[k] += AIU.days[d][k] || 0;
    setHTML(el, h`
      <div class="info-box"><b>Cobrança e planos: em breve.</b><span>Por enquanto esta tela mostra quantas vezes a IA do painel foi usada. Cada uso conta no limite de uso do Claude da sua conta. As leituras do Meta não usam IA.</span></div>
      <div class="card"><div class="ch"><h3>Uso da IA nos últimos 30 dias</h3><span class="note">contado neste painel, por dia (horário do seu computador)</span></div><div class="cb">
        ${days.length ? h`<div class="scroll"><table class="tbl"><thead><tr><th class="lft">Dia</th><th>Hive-Mind</th><th>AI Insights</th><th>Ad Builder</th><th>Total</th></tr></thead><tbody>
          <tr class="tot"><td class="lft"><b>Total</b></td><td>${fmt.int(tot.hive)}</td><td>${fmt.int(tot.insights)}</td><td>${fmt.int(tot.builder)}</td><td><b>${fmt.int(tot.hive + tot.insights + tot.builder)}</b></td></tr>
          ${days.map((d) => { const x = AIU.days[d]; const s = (x.hive || 0) + (x.insights || 0) + (x.builder || 0); return h`<tr><td class="lft">${dmy(d)}</td><td>${fmt.int(x.hive || 0)}</td><td>${fmt.int(x.insights || 0)}</td><td>${fmt.int(x.builder || 0)}</td><td>${fmt.int(s)}</td></tr>`; })}
        </tbody></table></div>` : h`<div class="empty"><h3>Nenhum uso ainda</h3><p>Uma pergunta no Hive-Mind, uma geração de AI Insights ou uma análise do Ad Builder conta como 1 uso.</p></div>`}
      </div></div>`);
  },
});
