/* Watchdog: alerts computed in the page from the reads already in memory (plus an optional ad scan). */

const WD_DEFAULT = { zeroSpendDays: 10, fatigueCostPct: 25, fatigueCtrPct: 20, funnelCpaPct: 15, funnelStablePct: 10, cutMult: 2, winSharePct: 5, cheapLeadX: 0.5 };
const WD = (NS.WD = { state: { resolved: {}, muted: {}, lastStatus: {} }, scan: {}, scanning: false, loaded: false });
const wdSet = () => ({ ...WD_DEFAULT, ...(ST.settings.watchdog || {}) });
const SEV = { critical: { l: "Crítico", c: "bad", o: 0 }, warning: { l: "Atenção", c: "warn", o: 1 }, info: { l: "Info", c: "info", o: 2 } };

async function wdLoad() {
  if (WD.loaded || !DB.ok) return;
  WD.loaded = true;
  const s = await DB.get("watchdog");
  if (s) WD.state = { resolved: s.resolved || {}, muted: s.muted || {}, lastStatus: s.lastStatus || {} };
  const scans = await DB.getAll("adscan");
  for (const x of scans) WD.scan[x.id] = x;
  bus.emit("watchdog");
}
const wdSave = debounce(() => DB.write("watchdog", null, WD.state), 1500);

function wdAlerts() {
  const out = [];
  const cfg = wdSet();
  const push = (a) => out.push({ ...a, key: a.base + "|" + (a.day || "") });
  for (const acc of ST.accounts) {
    const cur = acc.currency || "USD";
    const y = yday(acc);
    const st = statusOf(acc);
    const rd = readability(acc);
    const hl = healthOf(acc);
    const ah = NS.accHash(acc);
    // readability / billing
    if (rd.ok === false) push({ base: `unread|${acc.id}`, day: y, sev: "warning", acc, title: "Conta sem leitura", msg: rd.why, view: ah });
    if (hl && hl.has_payment_method === false) push({ base: `pay|${acc.id}`, day: y, sev: "critical", acc, title: "Sem forma de pagamento", msg: "O Meta informa que a conta não tem forma de pagamento.", view: ah });
    if (hl && hl.account_status && !["ACTIVE", "UNSETTLED"].includes(hl.account_status)) push({ base: `status|${acc.id}`, day: y, sev: "critical", acc, title: `Conta ${hl.account_status}`, msg: hl.not_queryable_reason || "Status da conta no Meta", view: ah });
    // target status
    const ls = WD.state.lastStatus[acc.id];
    const justLeft = ls && typeof ls === "object" && ls.cls === "red" && ls.prev && ls.prev !== "red" && Date.now() - ls.at < 3 * DAY;
    if (st.cls === "red" && !st.unreadable) push({ base: `red|${acc.id}`, day: y, sev: "critical", acc, title: justLeft ? `Saiu da meta (antes: ${STATUS_META[ls.prev] ? STATUS_META[ls.prev].name.toLowerCase() : ls.prev})` : "Fora da meta", msg: st.reason, view: ah });
    if (st.cls === "yellow") push({ base: `yellow|${acc.id}`, day: y, sev: "warning", acc, title: st.label, msg: st.reason, view: ah });
    const w7 = win(acc, 7);
    const b = badgesFor(acc, w7, ST.settings);
    if (b.some((x) => x.k === "small")) push({ base: `small|${acc.id}`, day: y, sev: "info", acc, title: "Amostra pequena", msg: "Poucos resultados ou pouco gasto em 7 dias: sinal fraco, não mova orçamento só por isso.", view: ah });
    // spend stopped
    const days = daysIn(acc, addDays(y, -14), y);
    if (days.length >= 15) {
      const prior = days.slice(0, 14);
      const spentDays = prior.filter((d) => d.spend > 0).length;
      if (spentDays >= cfg.zeroSpendDays && !(days[14].spend > 0)) push({ base: `zero|${acc.id}`, day: y, sev: "critical", acc, title: "Gasto zerou", msg: `A conta gastou em ${spentDays} dos 14 dias anteriores e ontem (${fmtD(y)}) não gastou nada.`, view: ah });
    }
    // fatigue: last 3 days vs the 4 before
    const last7 = daysIn(acc, addDays(y, -6), y);
    if (last7.length === 7) {
      const a = sumRows(last7.slice(4)), p = sumRows(last7.slice(0, 4));
      const ca = div(a.spend, resultsOf(a, acc)), cp = div(p.spend, resultsOf(p, acc));
      const ta = mval("ctrLink", a), tp = mval("ctrLink", p);
      const costUp = isNum(ca) && isNum(cp) && cp > 0 ? (ca - cp) / cp : null;
      const ctrDown = isNum(ta) && isNum(tp) && tp > 0 ? (tp - ta) / tp : null;
      if (a.spend > 0 && p.spend > 0 && ((costUp !== null && costUp * 100 >= cfg.fatigueCostPct) || (ctrDown !== null && ctrDown * 100 >= cfg.fatigueCtrPct)))
        push({ base: `fatigue|${acc.id}`, day: y, sev: "warning", acc, title: "Sinal de fadiga", msg: `Últimos 3 dias contra os 4 anteriores: ${costLabel(acc)} ${costUp !== null ? fmt.signedPct(costUp) : "-"}, CTR de link ${ctrDown !== null ? fmt.signedPct(-ctrDown) : "-"}.`, view: ah });
    }
    // funnel (e-commerce): CPA up with CPC and cost per ATC, or CPA up with both stable
    if (acc.type === "ecommerce") {
      const w = win(acc, 7), wp = (() => { const r = { since: addDays(y, -13), until: addDays(y, -7) }; const dd = daysIn(acc, r.since, r.until); return dd.length === 7 ? sumRows(dd) : null; })();
      if (w && wp && w.purchases > 0 && wp.purchases > 0) {
        const ch = (k) => { const x = mval(k, w, acc), z = mval(k, wp, acc); return isNum(x) && isNum(z) && z > 0 ? (x - z) / z : null; };
        const cpa = ch("cpa"), cpc = ch("cpcLink"), catc = ch("costAtc");
        if (cpa !== null && cpa * 100 >= cfg.funnelCpaPct) {
          if (cpc !== null && catc !== null && cpc * 100 >= cfg.funnelStablePct && catc * 100 >= cfg.funnelStablePct) push({ base: `funnel|${acc.id}`, day: y, sev: "warning", acc, title: "O funil não está absorvendo", msg: `7 dias contra os 7 anteriores: CPA ${fmt.signedPct(cpa)}, CPC ${fmt.signedPct(cpc)}, custo por ATC ${fmt.signedPct(catc)} subiram juntos.`, view: ah });
          else if (cpc !== null && catc !== null && Math.abs(cpc) * 100 < cfg.funnelStablePct && Math.abs(catc) * 100 < cfg.funnelStablePct) push({ base: `funnel|${acc.id}`, day: y, sev: "info", acc, title: "CPA subiu com o topo estável: segurar", msg: `CPA ${fmt.signedPct(cpa)} com CPC ${fmt.signedPct(cpc)} e custo por ATC ${fmt.signedPct(catc)} estáveis. Olhe checkout e site antes de mexer em anúncio.`, view: ah });
        }
      }
    }
    // cheap lead in a high-qualification account
    if (acc.type !== "ecommerce" && acc.highQual && isNum(acc.targets?.cplTarget) && w7) {
      const cpl = div(w7.spend, resultsOf(w7, acc));
      if (isNum(cpl) && cpl < acc.targets.cplTarget * cfg.cheapLeadX) push({ base: `cheap|${acc.id}`, day: y, sev: "info", acc, title: "CPL muito abaixo da meta", msg: `CPL ${fmt.money(cpl, cur)} contra a meta ${fmt.money(acc.targets.cplTarget, cur)} numa conta de qualificação alta: cheque a qualidade do lead antes de comemorar.`, view: ah });
    }
    // ad scan (optional, on demand)
    const sc = WD.scan[acc.id];
    if (sc && sc.ads) {
      const total = sc.ads.reduce((s, a) => s + (a.spend || 0), 0);
      for (const a of sc.ads) {
        if (["WITH_ISSUES", "DISAPPROVED"].includes(a.st)) push({ base: `issue|${a.id}`, sev: "critical", acc, title: `Anúncio ${a.st === "DISAPPROVED" ? "rejeitado" : "com problema"}`, msg: `${a.name} (${a.st})`, view: ah });
        const t = { spend: a.spend, purchases: a.res, leads: a.res, results: a.res };
        const vd = adVerdict(acc, t, total);
        if (vd && vd.k === "cut") push({ base: `cut|${a.id}`, day: sc.through, sev: "warning", acc, title: "Anúncio para cortar", msg: `${a.name}: ${vd.tip}`, view: ah });
        if (vd && vd.k === "win") push({ base: `win|${a.id}`, day: sc.through, sev: "info", acc, title: "Anúncio vencedor", msg: `${a.name}: ${vd.tip}. Confira a fadiga antes de escalar.`, view: ah });
      }
      for (const s of sc.adsets || []) if (s.st === "ACTIVE" && s.total > 0 && s.running < s.total && s.stuck > 0) push({ base: `stuck|${s.id}`, sev: "warning", acc, title: "Ad set ativo com anúncios parados", msg: `${s.name}: ${s.running} de ${s.total} anúncios rodando (${s.stuck} com problema ou em revisão).`, view: ah });
    }
  }
  const now = Date.now();
  return out.filter((a) => !WD.state.resolved[a.key] && !(WD.state.muted[a.base] > now)).sort(by((a) => SEV[a.sev].o * 1000 + (STATUS_ORDER[statusOf(a.acc).cls] || 0)));
}
NS.watchdogCount = () => wdAlerts().filter((a) => a.sev !== "info").length;

// Ad scan: structure (status of every ad set and ad) + 14 days of ad performance, per readable account.
async function wdScan(onProgress) {
  if (WD.scanning) return;
  WD.scanning = true;
  const list = ST.accounts.filter((a) => readability(a).ok === true);
  let done = 0;
  await Promise.allSettled(list.map(async (acc) => {
    try {
      const r = rangeFor(acc, "14d");
      // a read-only account does not sync the builder structure: only its metrics
      const [st, perf] = await Promise.all([acc.access === "ro" ? { campaigns: [], adsets: [], ads: [] } : meta.readStructure(acc, {}), meta.readTree(acc, r, "ad", {})]);
      const perfBy = Object.fromEntries(perf.rows.map((a) => [a.id, a]));
      const ads = perf.rows.map((a) => ({ id: a.id, name: a.name, st: a.effective_status, spend: a.spend || 0, res: resultsOf(a, acc) || 0, adset: a.adset_id }));
      for (const a of st.ads) if (!perfBy[a.id] && ["WITH_ISSUES", "DISAPPROVED"].includes(a.effective_status)) ads.push({ id: a.id, name: a.name, st: a.effective_status, spend: 0, res: 0, adset: a.adset_id });
      const adsBySet = groupBy(st.ads, (a) => a.adset_id);
      const adsets = st.adsets.map((s) => {
        const aa = (adsBySet[s.id] || []).filter((a) => !["ARCHIVED", "DELETED"].includes(a.effective_status));
        return { id: s.id, name: s.name, st: s.effective_status, total: aa.length, running: aa.filter((a) => a.effective_status === "ACTIVE").length, stuck: aa.filter((a) => ["WITH_ISSUES", "DISAPPROVED", "PENDING_REVIEW", "IN_PROCESS"].includes(a.effective_status)).length };
      });
      const doc = { at: Date.now(), through: r.until, ads, adsets: adsets.filter((s) => s.st === "ACTIVE") };
      WD.scan[acc.id] = { id: acc.id, ...doc };
      DB.write("adscan", acc.id, doc);
    } catch (e) {
      WD.scan[acc.id] = { id: acc.id, err: e.message, at: Date.now() };
    }
    done++;
    onProgress && onProgress(done, list.length);
  }));
  WD.scanning = false;
  bus.emit("watchdog");
}

view("watchdog", {
  title: "Watchdog",
  ctrls: [],
  render(el) {
    wdLoad();
    const f = (ST.ui.wd ||= { sev: "all", acc: "" });
    const all = wdAlerts();
    const list = all.filter((a) => (f.sev === "all" || a.sev === f.sev) && (!f.acc || a.acc.id === f.acc));
    const cnt = { critical: 0, warning: 0, info: 0 };
    for (const a of all) cnt[a.sev]++;
    const lastScan = Math.max(0, ...Object.values(WD.scan).map((x) => x.at || 0));
    const cfg = wdSet();
    setHTML(el, h`
      <p class="lead-line">Alertas calculados a cada leitura, com as metas de cada conta. "Resolver" esconde até a próxima ocorrência; "Silenciar" esconde a regra daquela conta por alguns dias.</p>
      <div class="sumcards">${["critical", "warning", "info"].map((k) => h`<button type="button" class="sumcard ${k === "critical" ? "red" : k === "warning" ? "yellow" : "gray"}" data-sev="${k}" aria-pressed="${f.sev === k}"><span class="n">${cnt[k]}</span><span class="l">${SEV[k].l}</span></button>`)}</div>
      <div class="ovbar">
        <select class="sel" id="wd-acc" aria-label="Conta"><option value="">Todas as contas</option>${ST.accounts.map((a) => h`<option value="${a.id}" ${f.acc === a.id ? "selected" : ""}>${accLabel(a)}</option>`)}</select>
        <span class="spacer"></span>
        <span class="note">${lastScan ? `Anúncios verificados ${fmtWhen(lastScan)}` : "Anúncios ainda não verificados"}</span>
        <button class="btn" type="button" id="wd-scan" ${WD.scanning ? "disabled" : ""}>${icon("refresh")}${WD.scanning ? "Verificando..." : "Verificar anúncios de todas as contas"}</button>
      </div>
      <div class="stack" id="wd-list">${list.length ? list.map((a) => h`<article class="card"><div class="cb row" style="align-items:flex-start;gap:10px 14px">
          <span class="chip ${SEV[a.sev].c}">${SEV[a.sev].l}</span>
          <div style="flex:1 1 320px" class="stack"><b>${a.title} · ${accLabel(a.acc)}</b><span class="small">${a.msg}</span><span class="note">${a.day ? `Referência: ${fmtDLong(a.day)}` : "Situação atual"} · ${a.acc.client || ""}</span></div>
          <div class="row"><a class="btn sm" href="#${a.view}">Ver dados</a><button class="btn sm" type="button" data-res="${a.key}">Resolver</button><select class="sel sel-sm" data-mute="${a.base}" aria-label="Silenciar"><option value="">Silenciar...</option><option value="1">1 dia</option><option value="3">3 dias</option><option value="7">7 dias</option><option value="30">30 dias</option></select></div>
        </div></article>`) : h`<div class="card"><div class="empty"><h3>Nenhum alerta com esse filtro</h3><p>As regras rodam de novo a cada leitura do Meta.</p></div></div>`}</div>
      <details class="how"><summary>Regras e limites (editáveis)</summary><div>
        <form id="wd-cfg" class="fgrid">
          ${[["zeroSpendDays", "Gasto zerou: dias com gasto nos 14 anteriores"], ["fatigueCostPct", "Fadiga: alta do custo (%) nos últimos 3 dias vs 4 anteriores"], ["fatigueCtrPct", "Fadiga: queda do CTR (%)"], ["funnelCpaPct", "Funil: alta do CPA (%) em 7 dias"], ["funnelStablePct", "Funil: CPC e custo por ATC estáveis até (%)"], ["cutMult", "Cortar: custo e gasto a partir de x vezes a meta"], ["winSharePct", "Vencedor: % mínima do gasto (aviso visual)"], ["cheapLeadX", "Lead barato: CPL abaixo de x vezes a meta (contas de qualificação alta)"]].map(([k, l]) => h`<div class="fld"><label for="wd-${k}">${l}</label><input class="inp num" id="wd-${k}" name="${k}" inputmode="decimal" value="${String(cfg[k])}"></div>`)}
          <div class="fld"><label for="wd-new">Audience Types: alerta quando New tiver menos de (%) do gasto</label><input class="inp num" id="wd-new" inputmode="decimal" value="${String(ST.settings.newShareMin)}"></div>
          <div class="fld"><label for="wd-small">Amostra pequena: menos de (resultados em 7 dias)</label><input class="inp num" id="wd-small" inputmode="decimal" value="${String(ST.settings.smallSampleResults)}"></div>
          <div class="fld"><label for="wd-thr">Cor de comparação: cinza quando a variação for menor que (%)</label><input class="inp num" id="wd-thr" inputmode="decimal" value="${String(ST.settings.thresholdPct)}"></div>
          <div class="fld"><label for="wd-stale">Hoje vence depois de (minutos)</label><input class="inp num" id="wd-stale" inputmode="decimal" value="${String(ST.settings.todayStaleMin)}"></div>
          <div class="row"><button class="btn pri" type="submit">Salvar limites</button></div>
        </form>
        <ul>
          <li>Conta saiu da meta ou entrou em atenção, pela regra de status de cada conta (janela de 7 dias).</li>
          <li>Conta que normalmente gasta e zerou o gasto ontem.</li>
          <li>Conta sem leitura, MCP desligado, status diferente de ativo ou sem forma de pagamento.</li>
          <li>Com "Verificar anúncios": anúncio com problema ou rejeitado, ad set ativo com anúncios parados (a fração real), anúncio para cortar e anúncio vencedor em 14 dias.</li>
          <li>Fadiga: últimos 3 dias contra os 4 anteriores. Funil: CPA subiu junto com CPC e custo por ATC (o funil não absorve) ou CPA subiu com os dois estáveis (segurar).</li>
          <li>Amostra pequena só sinaliza, não move orçamento. CPL muito abaixo da meta numa conta de qualificação alta pede checar a qualidade do lead.</li>
        </ul></div></details>`);
    el.onclick = (e) => {
      const s = e.target.closest("[data-sev]");
      if (s) { f.sev = f.sev === s.dataset.sev ? "all" : s.dataset.sev; saveUi(); this.render(el); return; }
      const r = e.target.closest("[data-res]");
      if (r) { WD.state.resolved[r.dataset.res] = Date.now(); wdSave(); this.render(el); navBadges(); return; }
      if (e.target.id === "wd-scan") {
        const b = e.target;
        b.disabled = true;
        wdScan((d2, n) => { b.textContent = `Verificando ${d2} de ${n}...`; }).then(() => { toast("Anúncios verificados."); if (currentKey === "watchdog") this.render(el); navBadges(); });
      }
    };
    el.onchange = (e) => {
      const m = e.target.closest("[data-mute]");
      if (m && m.value) { WD.state.muted[m.dataset.mute] = Date.now() + Number(m.value) * DAY; wdSave(); this.render(el); navBadges(); return; }
      if (e.target.id === "wd-acc") { f.acc = e.target.value; saveUi(); this.render(el); }
    };
    $("#wd-cfg").onsubmit = (e) => {
      e.preventDefault();
      const wcfg = {};
      for (const k of Object.keys(WD_DEFAULT)) { const n = parseInput($("#wd-" + k).value); if (isNum(n)) wcfg[k] = n; }
      const nv = (id, d0) => { const n = parseInput($(id).value); return isNum(n) ? n : d0; };
      ST.settings = { ...ST.settings, watchdog: wcfg, newShareMin: nv("#wd-new", 20), smallSampleResults: nv("#wd-small", 3), thresholdPct: nv("#wd-thr", 2), todayStaleMin: nv("#wd-stale", 60) };
      const { id, ...body } = ST.settings;
      DB.write("settings", null, body);
      toast("Limites salvos.");
      this.render(el);
      navBadges();
    };
  },
  onAcc() { if (!typing()) this.render($("#view")); },
  onHealth() { this.render($("#view")); },
});
// Remember each account's last status, to tell "saiu da meta" from "continua fora".
bus.on("refreshed", () => {
  let changed = false;
  for (const acc of ST.accounts) {
    const s0 = statusOf(acc);
    if (s0.rule === "waiting" || (s0.unreadable && readability(acc).ok === null)) continue;
    const c = s0.cls;
    const ls = WD.state.lastStatus[acc.id];
    const prevCls = ls && typeof ls === "object" ? ls.cls : ls || null;
    if (prevCls !== c) { WD.state.lastStatus[acc.id] = { cls: c, prev: prevCls, at: Date.now() }; changed = true; }
  }
  if (changed && WD.loaded) wdSave();
  navBadges();
});
bus.on("watchdog", () => { navBadges(); if (currentKey === "watchdog" && !typing()) VIEWS.watchdog.render($("#view")); });
