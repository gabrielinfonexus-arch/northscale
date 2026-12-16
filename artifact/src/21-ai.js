/* AI shared parts: usage counter (Billing), Markdown built with textContent only, account and period
   lookup, and the READ-ONLY data tools that Hive-Mind and AI Insights hand to Claude.
   No tool here writes to Meta: they read the saved series, the Meta reads of the page (ads_get_* only),
   the Watchdog and the Chart Notes. */

// ---------- usage counter (shown in Billing) ----------
const AIU = (NS.AIU = { days: {}, loading: null });
const aiUseLoad = () => (AIU.loading ||= (async () => {
  if (!DB.ok) return;
  const d = await DB.get("aiusage");
  if (d && d.days) AIU.days = { ...d.days };
})());
const aiUseSave = debounce(() => {
  const keep = Object.keys(AIU.days).sort().slice(-120);
  const days = {};
  for (const k of keep) days[k] = AIU.days[k];
  AIU.days = days;
  DB.write("aiusage", null, { days, at: Date.now() });
}, 2000);
NS.aiUse = async (kind) => {
  try {
    await aiUseLoad();
    const d = (AIU.days[localYmd()] ||= {});
    d[kind] = (d[kind] || 0) + 1;
    aiUseSave();
  } catch { /* counting never blocks the AI */ }
};

// ---------- Markdown to DOM: only our own elements, every piece of text set as text ----------
const mdEl = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };
const mdInline = (parent, text) => {
  const rx = /\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g;
  let last = 0, m;
  while ((m = rx.exec(text))) {
    if (m.index > last) parent.append(text.slice(last, m.index));
    if (m[1] !== undefined) { const b = mdEl("b"); b.textContent = m[1]; parent.append(b); }
    else if (m[2] !== undefined) { const c = mdEl("code"); c.textContent = m[2]; parent.append(c); }
    else {
      const u = safeUrl(m[4]);
      const a = mdEl(u ? "a" : "span");
      a.textContent = m[3];
      if (u) { a.href = u; a.target = "_blank"; a.rel = "noopener noreferrer"; }
      parent.append(a);
    }
    last = rx.lastIndex;
  }
  if (last < text.length) parent.append(text.slice(last));
};
const MD_ROW = /^\s*\|.*\|\s*$/;
const MD_LI = /^\s*([-*•])\s+/;
const MD_OL = /^\s*\d+[.)]\s+/;
const mdCells = (r) => r.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
const mdIsSep = (r) => mdCells(r).every((c) => /^:?-{2,}:?$/.test(c));
const mdToDom = (text) => {
  const root = mdEl("div", "md");
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  let i = 0;
  while (i < lines.length) {
    const ln = lines[i];
    if (!ln.trim()) { i++; continue; }
    let m;
    if (/^```/.test(ln.trim())) {
      const buf = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i].trim())) buf.push(lines[i++]);
      i++;
      const pre = mdEl("pre");
      pre.textContent = buf.join("\n");
      root.append(pre);
      continue;
    }
    if ((m = /^(#{1,6})\s+(.*)$/.exec(ln))) {
      const hh = mdEl(m[1].length <= 2 ? "h3" : "h4");
      mdInline(hh, m[2].replace(/\s*#+\s*$/, ""));
      root.append(hh);
      i++;
      continue;
    }
    if (MD_ROW.test(ln)) {
      const rows = [];
      while (i < lines.length && MD_ROW.test(lines[i])) rows.push(lines[i++]);
      const head = rows.length > 1 && mdIsSep(rows[1]);
      const wrap = mdEl("div", "scroll");
      const tb = mdEl("table", "tbl md-tbl");
      rows.filter((r) => !mdIsSep(r)).forEach((r, ri) => {
        const tr = mdEl("tr");
        for (const c of mdCells(r)) { const td = mdEl(ri === 0 && head ? "th" : "td"); mdInline(td, c); tr.append(td); }
        (ri === 0 && head ? tb.tHead || tb.createTHead() : tb.tBodies[0] || tb.createTBody()).append(tr);
      });
      wrap.append(tb);
      root.append(wrap);
      continue;
    }
    if (MD_LI.test(ln) || MD_OL.test(ln)) {
      const ordered = MD_OL.test(ln);
      const rx = ordered ? MD_OL : MD_LI;
      const list = mdEl(ordered ? "ol" : "ul");
      while (i < lines.length && rx.test(lines[i])) { const li = mdEl("li"); mdInline(li, lines[i].replace(rx, "")); list.append(li); i++; }
      root.append(list);
      continue;
    }
    const p = mdEl("p");
    let first = true;
    while (i < lines.length && lines[i].trim() && !/^#{1,6}\s|^\s*```/.test(lines[i]) && !MD_ROW.test(lines[i]) && !MD_LI.test(lines[i]) && !MD_OL.test(lines[i])) {
      if (!first) p.append(mdEl("br"));
      mdInline(p, lines[i]);
      first = false;
      i++;
    }
    root.append(p);
  }
  return root;
};
NS.mdToDom = mdToDom;

// ---------- lookups ----------
const normTxt = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const findAcc = (q) => {
  if (!q) return { err: "Diga qual conta." };
  const s = String(q).trim();
  const direct = ST.byId[s] || ST.byId[s.replace(/^act_/, "")];
  if (direct) return { acc: direct };
  const n = normTxt(s);
  if (!n) return { err: "Diga qual conta." };
  const scored = ST.accounts.map((a) => {
    const names = [a.display, a.metaName, a.domain, accSlug(a).replace(/-/g, " ")].map(normTxt).filter(Boolean);
    const sc = names.some((x) => x === n) ? 3 : names.some((x) => x.startsWith(n) || n.startsWith(x)) ? 2 : names.some((x) => x.includes(n) || n.includes(x)) ? 1 : 0;
    return { a, sc };
  }).filter((x) => x.sc > 0).sort((x, y) => y.sc - x.sc);
  if (!scored.length) return { err: `Conta "${s}" não encontrada. Contas do painel: ${ST.accounts.map(accLabel).join(", ")}.` };
  const top = scored.filter((x) => x.sc === scored[0].sc);
  if (top.length > 1) return { err: `Mais de uma conta parece com "${s}": ${top.map((x) => accLabel(x.a)).join(", ")}. Diga qual.` };
  return { acc: scored[0].a };
};
const dmy = (s) => (s ? s.split("-").reverse().join("/") : "-");
const PKEYS = PERIODS.map((p) => p.k);
const rangeOf = (acc, a = {}) => {
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  if (a.inicio || a.fim) {
    if (!iso.test(a.inicio || "") || !iso.test(a.fim || "") || a.inicio > a.fim) return { err: "Use inicio e fim no formato AAAA-MM-DD, com o início antes do fim." };
    return { r: rangeFor(acc, "custom", { since: a.inicio, until: a.fim }) };
  }
  const k = a.periodo || "7d";
  if (!PKEYS.includes(k)) return { err: `Período inválido. Use ${PKEYS.join(", ")} ou inicio e fim.` };
  return { r: rangeFor(acc, k) };
};
// Totals of a range, reading the Meta (read-only) when nothing saved covers it.
async function totalsEnsure(acc, r) {
  let tt = totalsFor(acc, r);
  if (tt) return tt;
  const rd = readability(acc);
  const csv = ST.series[acc.id] && ST.series[acc.id].source === "csv";
  if (rd.ok !== true) return { err: csv ? "O CSV importado não cobre este período." : `Conta sem leitura pelo Meta: ${rd.why || "motivo não informado"}` };
  if (r.preset === "today") await readToday(acc, { pri: 2 });
  else if (!ST.series[acc.id] || !ST.series[acc.id].rows) await readSeries(acc, { pri: 2 });
  tt = totalsFor(acc, r);
  if (!tt && r.preset !== "today") { await readRange(acc, r, { pri: 2 }); tt = totalsFor(acc, r); }
  if (tt && tt.src === "range" && ST.ranges[acc.id + "|" + rangeKey(r)]?.err) return { err: ST.ranges[acc.id + "|" + rangeKey(r)].err };
  return tt || { err: "Não deu para ler este período agora." };
}
const SRC_PT = { today: "Meta via MCP (hoje, dia ainda em andamento)", series: "Meta via MCP (série diária)", range: "Meta via MCP (leitura do período)", csv: "CSV manual importado do Ads Manager" };
const periodInfo = (acc, r, tt) => ({ conta: accLabel(acc), id: acc.id, periodo: r.label, datas: `${dmy(r.since)} a ${dmy(r.until)}`, fuso: tzOf(acc) || "fuso ainda não lido", fonte: SRC_PT[tt && tt.src] || "Meta via MCP", lidoEm: tt && tt.storedAt ? fmtWhen(tt.storedAt) : "-" });
const AI_KEYS_E = ["spend", "purchases", "purchaseValue", "roas", "cpa", "aov", "impressions", "cpm", "linkClicks", "ctrLink", "cpcLink", "lpv", "costLpv", "atc", "costAtc", "ic", "costIc", "cvr"];
const AI_KEYS_L = ["spend", "results", "cpl", "impressions", "cpm", "linkClicks", "ctrLink", "cpcLink", "lpv", "costLpv", "cvr"];
const aiKeys = (acc) => (acc.type === "ecommerce" ? AI_KEYS_E : AI_KEYS_L);
const aiLabel = (acc, k) => (k === "results" ? resLabel(acc) : k === "cpl" ? costLabel(acc) : M[k] ? M[k].pt : k);
const aiFmt = (acc, k, t) => { const v = t ? mval(k, t, acc) : null; return v === null ? "-" : mfmt(k, v, acc.currency || "USD"); };
const aiMetrics = (acc, t) => Object.fromEntries(aiKeys(acc).map((k) => [aiLabel(acc, k), aiFmt(acc, k, t)]));
const accInfo = (acc) => {
  const rd = readability(acc);
  const st = statusOf(acc);
  return { id: acc.id, conta: accLabel(acc), nomeNoMeta: acc.metaName || "", cliente: acc.client || "", tipo: acc.type === "ecommerce" ? "e-commerce" : "lead gen", resultado: resLabel(acc), moeda: acc.currency || "USD", fuso: tzOf(acc) || "ainda não lido", legivel: rd.ok === true, motivoSemLeitura: rd.ok === true ? "" : rd.why || "", metas: targetSummary(acc), status7d: `${st.label}: ${st.reason}` };
};
const costGoalOf = (acc) => {
  const t = acc.targets || {};
  if (acc.type === "ecommerce") return isNum(t.cpaTarget) ? t.cpaTarget : isNum(t.cpaBreakeven) ? t.cpaBreakeven : isNum(t.cppTarget) ? t.cppTarget : null;
  return isNum(t.cplTarget) ? t.cplTarget : null;
};
const adCreativeId = (acc, adId) => {
  for (const [k, tr] of Object.entries(ST.trees)) {
    if (!k.startsWith(acc.id + "|") || !tr || !tr.ad || !tr.ad.rows) continue;
    const x = tr.ad.rows.find((a) => a.id === adId);
    if (x) return x;
  }
  const st = B.structure[acc.id];
  return (st && st.ads.find((a) => a.id === adId)) || null;
};
const rowOut = (acc, x, lvl, total, names) => {
  const cur = acc.currency || "USD";
  const res = resultsOf(x, acc);
  const cost = div(x.spend, res);
  const goal = costGoalOf(acc);
  const o = { id: x.id, nome: x.name || x.id, statusMeta: x.effective_status || "-" };
  if (lvl !== "campaign" && x.campaign_id) o.campanha = names.c[x.campaign_id] || x.campaign_id;
  if (lvl === "ad" && x.adset_id) o.adset = names.s[x.adset_id] || x.adset_id;
  o.gasto = fmt.money(x.spend || 0, cur);
  o.pctDoGasto = total > 0 ? fmt.pct(((x.spend || 0) / total) * 100, 1) : "-";
  o[resLabel(acc)] = isNum(res) ? fmt.int(res) : "-";
  o[costLabel(acc)] = cost === null ? (x.spend > 0 ? "sem resultado" : "-") : fmt.money(cost, cur);
  if (acc.type === "ecommerce") { o.ROAS = aiFmt(acc, "roas", x); o.valor = aiFmt(acc, "purchaseValue", x); }
  o.ctrLink = aiFmt(acc, "ctrLink", x);
  o.cpm = aiFmt(acc, "cpm", x);
  if (isNum(goal)) o.contraMeta = cost === null ? (x.spend >= goal ? "gastou 1x a meta sem resultado" : "sem resultado ainda") : cost <= goal ? "dentro da meta" : `acima da meta (${fmt.ratio(cost / goal)}x)`;
  if (lvl === "ad") {
    const v = adVerdict(acc, x, total);
    o.selo = v ? `${v.label}: ${v.tip}` : "-";
    const hk = mval("hookRate", x), hd = mval("holdRate", x);
    if (hk !== null) o.hookRate = fmt.pct(hk);
    if (hd !== null) o.holdRate = fmt.pct(hd);
  }
  return o;
};

// ---------- the tools (all read-only) ----------
const T_ACC = { type: "string", description: "Conta como o Gabriel fala (ex.: Lone Pouches, Lone Products 2, MitchellBrands, Bradford) ou o ad_account_id" };
const T_PER = { type: "string", enum: PKEYS, description: "today (hoje, parcial), yesterday, 7d, 14d, 28d, 45d, 60d ou 90d: dias completos até ontem no fuso da conta" };
const T_DATE = { type: "string", description: "AAAA-MM-DD, no fuso da conta" };
function aiTools(log) {
  const tool = (name, description, properties, required, fn) => ({
    name,
    description,
    inputSchema: { type: "object", properties, required, additionalProperties: false },
    async execute(input) {
      const t0 = performance.now();
      const entry = { name, input: input || {}, at: Date.now(), ok: true, ms: 0 };
      if (log) log(entry, "start");
      try {
        const out = await fn(input || {});
        if (out && out.erro) { entry.ok = false; entry.err = out.erro; }
        return out;
      } catch (e) {
        entry.ok = false;
        entry.err = (e && e.message) || "erro";
        return { erro: entry.err };
      } finally {
        entry.ms = Math.round(performance.now() - t0);
        if (log) log(entry, "end");
      }
    },
  });
  const accOr = (a) => { const f = findAcc(a.conta); return f.err ? { e: { erro: f.err } } : { acc: f.acc }; };
  return [
    tool("listar_contas", "Lista as contas do painel: cliente, tipo, moeda, fuso, se o Meta deixa ler (e o motivo), metas e status de 7 dias contra a meta.", { cliente: { type: "string", description: "Opcional: Copper Rock ou Mitchell" } }, [], async (a) => {
      const list = ST.accounts.filter((x) => !a.cliente || normTxt(x.client).includes(normTxt(a.cliente)));
      return { contas: list.map(accInfo), nota: "Status pela janela de 7 dias completos até ontem no fuso de cada conta. Conta sem leitura nunca entra como zero." };
    }),
    tool("metricas_da_conta", "Números de uma conta num período (gasto, resultados, custo, ROAS, AOV, funil), com as datas exatas, o fuso, a fonte e o horário da leitura.", { conta: T_ACC, periodo: T_PER, inicio: T_DATE, fim: T_DATE }, ["conta"], async (a) => {
      const { acc, e } = accOr(a); if (e) return e;
      const rr = rangeOf(acc, a); if (rr.err) return { erro: rr.err };
      const tt = await totalsEnsure(acc, rr.r);
      if (tt.err) return { conta: accLabel(acc), erro: tt.err };
      const st = statusOf(acc);
      return { ...periodInfo(acc, rr.r, tt), metricas: aiMetrics(acc, tt.t), metas: targetSummary(acc), status7d: `${st.label}: ${st.reason}` };
    }),
    tool("comparar_periodos", "Compara um período com o anterior de mesma duração (padrão) ou com o mesmo período do ano passado, métrica por métrica, dizendo se melhorou ou piorou pela direção de cada uma.", { conta: T_ACC, periodo: T_PER, inicio: T_DATE, fim: T_DATE, comparar_com: { type: "string", enum: ["anterior", "ano_passado"] } }, ["conta"], async (a) => {
      const { acc, e } = accOr(a); if (e) return e;
      const rr = rangeOf(acc, a); if (rr.err) return { erro: rr.err };
      const cr = cmpRangeFor(acc, rr.r, a.comparar_com === "ano_passado" ? "yoy" : "prev");
      if (!cr) return { erro: "Hoje não tem comparação: o dia ainda está em andamento. Use yesterday ou um período fechado." };
      const t1 = await totalsEnsure(acc, rr.r), t2 = await totalsEnsure(acc, cr);
      if (t1.err || t2.err) return { conta: accLabel(acc), erro: t1.err || t2.err };
      const thr = ST.settings.thresholdPct;
      const linhas = aiKeys(acc).map((k) => {
        const c = compare(k, mval(k, t1.t, acc), mval(k, t2.t, acc), thr);
        return { metrica: aiLabel(acc, k), atual: aiFmt(acc, k, t1.t), anterior: aiFmt(acc, k, t2.t), variacao: c.d === null ? "-" : fmt.signedPct(c.d), leitura: c.tone === "good" ? "melhorou" : c.tone === "bad" ? "piorou" : M[k] && M[k].dir === "neutral" ? "neutra" : "estável" };
      });
      return { atual: periodInfo(acc, rr.r, t1), anterior: periodInfo(acc, cr, t2), linhas, regra: `Variação menor que ${thr}% conta como estável. Gasto e impressões são neutros.` };
    }),
    tool("campanhas_adsets_anuncios", "Linhas por campanha, ad set ou anúncio num período (só quem gastou), ordenadas por gasto: status do Meta, resultados, custo, ROAS, CTR, comparação com a meta e, nos anúncios, o selo Winner, Watch ou Cut e hook e hold rate.", { conta: T_ACC, periodo: T_PER, inicio: T_DATE, fim: T_DATE, nivel: { type: "string", enum: ["campaign", "adset", "ad"] }, limite: { type: "integer", minimum: 1, maximum: 25 } }, ["conta", "nivel"], async (a) => {
      const { acc, e } = accOr(a); if (e) return e;
      const rd = readability(acc);
      if (rd.ok !== true) return { conta: accLabel(acc), erro: `Conta sem leitura pelo Meta: ${rd.why || "motivo não informado"}` };
      const rr = rangeOf(acc, a); if (rr.err) return { erro: rr.err };
      const lvl = ["campaign", "adset", "ad"].includes(a.nivel) ? a.nivel : "campaign";
      const [res, cs, ss] = await Promise.all([
        meta.readTree(acc, rr.r, lvl, { pri: 2 }),
        lvl !== "campaign" ? meta.readTree(acc, rr.r, "campaign", { pri: 2 }) : null,
        lvl === "ad" ? meta.readTree(acc, rr.r, "adset", { pri: 2 }) : null,
      ]);
      const names = { c: Object.fromEntries(((cs && cs.rows) || []).map((x) => [x.id, x.name])), s: Object.fromEntries(((ss && ss.rows) || []).map((x) => [x.id, x.name])) };
      const rows = res.rows.slice().sort(by((x) => x.spend || 0, -1));
      const total = rows.reduce((s, x) => s + (x.spend || 0), 0);
      const lim = Math.min(Math.max(a.limite || 12, 1), 25);
      return { ...periodInfo(acc, rr.r, { src: "range", storedAt: res.storedAt }), nivel: lvl, mostrando: `${Math.min(lim, rows.length)} de ${rows.length}${res.more ? " (o Meta tem mais linhas além destas)" : ""}`, metaDeCusto: isNum(costGoalOf(acc)) ? `${costLabel(acc)} ${fmt.money(costGoalOf(acc), acc.currency || "USD")}` : "sem meta de custo", linhas: rows.slice(0, lim).map((x) => rowOut(acc, x, lvl, total, names)) };
    }),
    tool("anuncios_acima_da_meta", "Anúncios cujo custo por resultado passou da meta de custo da conta no período (e que já gastaram pelo menos 1 vez a meta), numa conta ou em todas as contas com meta de custo.", { conta: { ...T_ACC, description: "Opcional. Sem conta = todas as contas com meta de custo (CPA ou CPL)." }, periodo: T_PER }, [], async (a) => {
      const per = PKEYS.includes(a.periodo) && a.periodo !== "today" ? a.periodo : "14d";
      let list = ST.accounts;
      if (a.conta) { const f = findAcc(a.conta); if (f.err) return { erro: f.err }; list = [f.acc]; }
      const skipped = [];
      const work = list.map(async (acc) => {
        const goal = costGoalOf(acc);
        if (!isNum(goal)) { skipped.push({ conta: accLabel(acc), motivo: "sem meta de custo (CPA ou CPL)" }); return null; }
        const rd = readability(acc);
        if (rd.ok !== true) { skipped.push({ conta: accLabel(acc), motivo: `sem leitura: ${rd.why || ""}` }); return null; }
        const r = rangeFor(acc, per);
        const tt = totalsFor(acc, r);
        if (tt && !(tt.t.spend > 0)) { skipped.push({ conta: accLabel(acc), motivo: "sem gasto no período" }); return null; }
        try {
          const res = await meta.readTree(acc, r, "ad", { pri: 2 });
          const total = res.rows.reduce((s, x) => s + (x.spend || 0), 0);
          const cur = acc.currency || "USD";
          const bad = res.rows.filter((x) => (x.spend || 0) >= goal).map((x) => ({ x, cost: div(x.spend, resultsOf(x, acc)) })).filter(({ cost }) => cost === null || cost > goal).sort(by(({ x }) => x.spend || 0, -1));
          if (!bad.length) return null;
          return { conta: accLabel(acc), metaUsada: `${costLabel(acc)} ${fmt.money(goal, cur)}`, datas: `${dmy(r.since)} a ${dmy(r.until)} (${tzOf(acc) || "fuso não lido"})`, total: bad.length, anuncios: bad.slice(0, 6).map(({ x, cost }) => ({ id: x.id, nome: x.name, statusMeta: x.effective_status || "-", gasto: fmt.money(x.spend, cur), [resLabel(acc)]: fmt.int(resultsOf(x, acc) || 0), custo: cost === null ? "sem resultado" : fmt.money(cost, cur), vezesAMeta: cost === null ? "-" : fmt.ratio(cost / goal) + "x", selo: adVerdict(acc, x, total)?.label || "-" })) };
        } catch (er) {
          skipped.push({ conta: accLabel(acc), motivo: `leitura falhou: ${(er && er.message) || "erro"}` });
          return null;
        }
      });
      const all = (await Promise.all(work)).filter(Boolean).sort(by((c) => c.total, -1));
      const contas = all.slice(0, 15);
      return { periodo: PERIODS.find((p) => p.k === per).label, contas, ...(all.length > contas.length ? { maisContas: all.slice(15).map((c) => `${c.conta} (${c.total})`) } : {}), puladas: skipped, regra: "Entra o anúncio que gastou pelo menos 1 vez a meta de custo e tem custo acima dela ou nenhum resultado. Na MitchellBrands a meta usada é o CPA breakeven; o CAC LTV é o teto." };
    }),
    tool("serie_diaria", "Série dia a dia de uma conta (até 90 dias completos até ontem): gasto, resultados, custo e, em e-commerce, ROAS e valor.", { conta: T_ACC, dias: { type: "integer", minimum: 1, maximum: 90 } }, ["conta"], async (a) => {
      const { acc, e } = accOr(a); if (e) return e;
      const ser0 = ST.series[acc.id];
      if ((!ser0 || !ser0.rows) && readability(acc).ok === true) await readSeries(acc, { pri: 2 });
      const ser = ST.series[acc.id];
      if (!ser || !ser.rows) return { conta: accLabel(acc), erro: readability(acc).ok === true ? "A série diária ainda não foi lida." : `Conta sem leitura pelo Meta: ${readability(acc).why || ""}` };
      const y = yday(acc);
      const n = clamp(a.dias || 28, 1, 90);
      const ec = acc.type === "ecommerce";
      const dias = daysIn(acc, addDays(y, -(n - 1)), y).map((d) => ({ data: dmy(d.date), gasto: aiFmt(acc, "spend", d), [resLabel(acc)]: fmt.int(resultsOf(d, acc) ?? 0), custo: aiFmt(acc, ec ? "cpa" : "cpl", d), ...(ec ? { ROAS: aiFmt(acc, "roas", d), valor: aiFmt(acc, "purchaseValue", d) } : {}) }));
      return { conta: accLabel(acc), fuso: tzOf(acc) || "-", fonte: SRC_PT[ser.source === "csv" ? "csv" : "series"], lidoEm: fmtWhen(ser.fetchedAt), dias };
    }),
    tool("copy_do_anuncio", "Copy de um anúncio (primary texts, headlines, description, URL, UTMs e CTA) e o link View Post. Use o id do anúncio que outra ferramenta devolveu.", { conta: T_ACC, anuncio_id: { type: "string" } }, ["conta", "anuncio_id"], async (a) => {
      const { acc, e } = accOr(a); if (e) return e;
      let ad = adCreativeId(acc, String(a.anuncio_id));
      if (!ad) { await structFor(acc); ad = adCreativeId(acc, String(a.anuncio_id)); }
      if (!ad || !ad.creative_id) return { erro: "Não achei esse anúncio nas leituras desta conta. Leia antes os anúncios com campanhas_adsets_anuncios." };
      await VIEWS.conta.loadCreatives(acc, [ad.creative_id]);
      const cr = NS.creatives && NS.creatives[ad.creative_id];
      const cp = copyOfCreative(cr);
      if (!cp) return { erro: "[MISSING: copy do anúncio não lida]" };
      return { conta: accLabel(acc), anuncio: ad.name || ad.id, creative_id: ad.creative_id, primaryTexts: cp.primary, headlines: cp.headlines, description: cp.description || "-", url: cp.url || "-", utms: cp.utm || "-", cta: cp.cta || "-", viewPost: viewPostUrl(cr) || "-" };
    }),
    tool("alertas_watchdog", "Alertas abertos do Watchdog (os não resolvidos nem silenciados), com severidade, conta e motivo.", { conta: { ...T_ACC, description: "Opcional" } }, [], async (a) => {
      let list = wdAlerts();
      if (a.conta) { const f = findAcc(a.conta); if (f.err) return { erro: f.err }; list = list.filter((x) => x.acc.id === f.acc.id); }
      return { total: list.length, alertas: list.slice(0, 40).map((x) => ({ severidade: SEV[x.sev].l, conta: accLabel(x.acc), titulo: x.title, detalhe: x.msg })) };
    }),
    tool("chart_notes", "Chart Notes: anotações do Gabriel por conta e data (oferta, criativo novo, orçamento, promoção, tracking, site, sazonalidade).", { conta: { ...T_ACC, description: "Opcional" }, desde: T_DATE }, [], async (a) => {
      let list = ST.notes.slice();
      if (a.conta) { const f = findAcc(a.conta); if (f.err) return { erro: f.err }; list = list.filter((n) => n.acc === f.acc.id); }
      if (a.desde) list = list.filter((n) => n.date >= a.desde);
      return { total: list.length, notas: list.sort(by((n) => n.date, -1)).slice(0, 40).map((n) => ({ data: dmy(n.date), conta: ST.byId[n.acc] ? accLabel(ST.byId[n.acc]) : n.acc, categoria: catOf(n.cat)[1], titulo: n.title, descricao: n.desc || "" })) };
    }),
  ];
}
NS.aiTools = aiTools;

// The house rules both AI screens share (Gabriel's rules from the briefing and the skills).
const AI_RULES = `Answer in Brazilian Portuguese, simple and direct, the way a person talks. Never write the long dashes "—" or "–": use "-". No semicolons.
DATA RULES
- Every number comes from the tools or DATA. Copy numbers exactly as given (already formatted, with currency). Never estimate, recompute, round differently or invent a number, goal, cause, campaign, ad or URL.
- A value "-" stays "-", never 0. An account that is not readable is "sem leitura", never zero.
- Always say the exact dates, the account's time zone, the source and the read time you were given.
- If something could not be read, say what and why. Do not fill the gap.
GABRIEL'S RULES
- E-commerce: lead with ROAS, CPA and AOV. Never use "EV/ROAS".
- Hook rate, hold rate and retention exist only per ad, never for an account, campaign or ad set.
- Breakeven and CAC LTV are ceilings, not goals. MitchellBrands US: CPA up to the CPA breakeven pays on the first purchase, between the breakeven and the CAC LTV it only pays with repurchase, above the CAC LTV it loses money. Lone Pouches: the status follows ROAS against the breakeven 2,22 and the goal 3,0, and the cost-per-purchase target is only a badge.
- Each account has its own goals. Never use one account's goals for another.
- Separate facts (numbers) from likely causes (hypotheses), and call hypotheses hypotheses.
- A small sample (few results or little spend) is a weak signal: say so and do not suggest moving budget only on it.
- A very cheap lead in a high-qualification account (for example Striv) means check lead quality, not celebrate.
- You only read. Nothing here can change Meta. If Gabriel asks for a change, say you only read and point to Ads Manager, or to the Ad Builder, which in this version only plans without writing to Meta.`;
NS.AI_RULES = AI_RULES;
