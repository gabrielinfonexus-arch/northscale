/* Sync Status: one row per account, what can be read, last reads, errors, and manual CSV import. */

// Ads Manager CSV export -> daily series (any language Ads Manager uses here, comma or semicolon).
function parseCSV(text) {
  const rows = [];
  let row = [], cell = "", q = false;
  const sep = (() => {
    const first = text.split(/\r?\n/)[0] || "";
    const c = (first.match(/,/g) || []).length, s = (first.match(/;/g) || []).length, t = (first.match(/\t/g) || []).length;
    return t > c && t > s ? "\t" : s > c ? ";" : ",";
  })();
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (ch !== "\r") cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}
const CSV_COLS = {
  date: [/^day$/i, /^dia$/i, /^date$/i, /^data$/i, /reporting starts/i, /in[ií]cio dos relat/i],
  spend: [/amount spent/i, /valor (usado|gasto)/i, /^spend$/i, /^gasto/i],
  impressions: [/^impressions$/i, /^impress[õo]es$/i],
  clicks: [/clicks \(all\)/i, /cliques \(todos\)/i],
  linkClicks: [/^link clicks$/i, /cliques no link/i],
  lpv: [/landing page views/i, /visualiza[çc][õo]es da p[áa]gina de destino/i],
  purchases: [/^purchases$/i, /^compras$/i, /website purchases/i],
  purchaseValue: [/purchases conversion value/i, /valor de convers[ãa]o das compras/i],
  leads: [/^leads$/i, /website leads/i, /^cadastros$/i],
  results: [/^results$/i, /^resultados$/i],
};
const csvNum = (s) => {
  let t = String(s || "").trim().replace(/[^\d,.\-]/g, "");
  if (!t) return 0;
  const lc = t.lastIndexOf(","), ld = t.lastIndexOf(".");
  if (lc > -1 && ld > -1) t = lc > ld ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  else if (lc > -1) t = /,\d{3}$/.test(t) && !/,\d{1,2}$/.test(t) ? t.replace(/,/g, "") : t.replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) ? n : 0;
};
const csvDate = (s) => {
  const t = String(s || "").trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (m) {
    let [a, b] = [Number(m[1]), Number(m[2])];
    const [mo, d] = a > 12 ? [b, a] : [a, b]; // US export when ambiguous
    return `${m[3]}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  return null;
};
function csvToSeries(text, acc) {
  const rows = parseCSV(text);
  if (rows.length < 2) throw new Error("O arquivo não tem linhas de dados.");
  const head = rows[0].map((c) => c.trim());
  const idx = {};
  for (const [k, rxs] of Object.entries(CSV_COLS)) idx[k] = head.findIndex((c) => rxs.some((rx) => rx.test(c)));
  if (idx.date < 0) throw new Error('Não achei a coluna de data. Exporte do Ads Manager com o detalhamento por dia (coluna "Day" ou "Reporting starts").');
  if (idx.spend < 0) throw new Error('Não achei a coluna de gasto ("Amount spent").');
  const days = {};
  for (const r of rows.slice(1)) {
    const d = csvDate(r[idx.date]);
    if (!d) continue;
    const o = (days[d] ||= { date: d });
    for (const k of ["spend", "impressions", "clicks", "linkClicks", "lpv", "purchases", "purchaseValue", "leads", "results"]) if (idx[k] >= 0) o[k] = (o[k] || 0) + csvNum(r[idx[k]]);
  }
  const dates = Object.keys(days).sort();
  if (!dates.length) throw new Error("Nenhuma data válida no arquivo.");
  for (const d of Object.values(days)) {
    if (acc.type === "ecommerce" && !d.purchases && d.results) d.purchases = d.results;
    if (acc.type !== "ecommerce" && !d.leads && d.results) d.leads = d.results;
    if (!d.results) d.results = acc.type === "ecommerce" ? d.purchases || 0 : d.leads || 0;
  }
  const since = dates[0], through = dates[dates.length - 1];
  const out = [];
  for (let d = since; d <= through; d = addDays(d, 1)) out.push([d, ...SERIES_KEYS.map((k) => Math.round(((days[d] && days[d][k]) || 0) * 100) / 100)]);
  return { since, through, rows: out, cols: Object.entries(idx).filter(([, i]) => i >= 0).map(([k]) => k) };
}
NS.csvToSeries = csvToSeries;

view("sync-status", {
  title: "Sync Status",
  ctrls: [],
  roundCard() {
    const R = NS.ROUND || {};
    const L = R.last;
    const modes = Object.entries((NS.readModes && NS.readModes.map) || {}).filter(([, v]) => v.mode !== "sorted");
    return h`<section class="card" id="sy-round"><div class="ch"><h3>Rodada de sincronização</h3><span class="note">A cada ${ST.settings.roundHours} horas, em horário cheio de São Paulo, enquanto o painel estiver aberto. Roda na página pelo conector do Meta: não usa o seu limite do Claude.</span></div><div class="cb stack small">
      <div class="row"><span class="chip">${R.running && R.progress ? `rodando: ${R.progress.done} de ${R.progress.total} contas` : "parada"}</span><span class="chip">Última: ${L ? `${fmtWhen(L.at)} · ${L.accounts} conta(s) · ${L.calls} chamada(s) · ${Math.round((L.end - L.at) / 1000)} s${L.errors.length ? ` · ${L.errors.length} erro(s)` : ""}` : "nenhuma ainda"}</span><span class="chip">Próxima: ${R.next ? fmtWhen(R.next) : "-"}</span><span class="spacer"></span><button class="btn sm" type="button" id="sy-round-now" ${R.running || meta.state !== "ready" ? "disabled" : ""}>Rodar agora</button></div>
      <p>Cada rodada: hoje de cada conta com a árvore completa (campanhas, ad sets e anúncios, paginada até o fim), a série diária quando a versão final de ontem fica pronta (fechamento do dia no fuso da conta + ${ST.settings.finalLagHours} h), as campanhas de 7 e 28 dias e o destino dos criativos que gastaram. Em erro, a última leitura boa fica na tela com o motivo e o horário.</p>
      ${L && L.errors.length ? h`<div class="warn-box"><b>Erros da última rodada</b>${L.errors.map((e) => h`<span>${e}</span>`)}</div>` : ""}
      ${modes.length ? h`<div class="info-box"><b>Leitura com fallback (conta grande)</b>${modes.map(([k, v]) => { const [id, lvl] = k.split("|"); return h`<span>${ST.byId[id] ? accLabel(ST.byId[id]) : id} · ${{ campaign: "campanhas", adset: "ad sets", ad: "anúncios" }[lvl] || lvl}: ${v.mode === "active" ? "só objetos ativos (leitura parcial)" : "sem ordenação"} desde ${fmtWhen(v.at)}</span>`; })}</div>` : ""}
      <p class="note">Mídia (thumbnail, imagem e vídeo) não entra na rodada: a página não baixa do CDN do Meta. Ela é copiada uma vez por criativo pelo botão "Baixar mídia desta conta" na tabela abaixo.</p></div></section>`;
  },
  render(el) {
    const q = meta.queue.length, r = meta.running;
    const media = NS.media || {};
    setHTML(el, h`
      <div class="row"><span class="chip ${meta.state === "ready" ? "good" : "warn"}">Conector do Meta: ${meta.state === "ready" ? "conectado" : meta.state === "auth" ? "precisa de permissão" : meta.state === "none" ? "indisponível nesta visualização" : "iniciando"}</span>
        <span class="chip">Acesso conferido: ${ST.healthAt ? fmtWhen(ST.healthAt) : "-"}</span>
        <span class="chip">${r} leitura(s) agora · ${q} na fila${meta.waitingRate ? " · esperando o limite do Meta" : ""}</span>
        <span class="spacer"></span><button class="btn" type="button" id="sy-health">${icon("refresh")}Conferir o acesso de novo</button></div>
      ${ST.healthErr ? h`<div class="err-box"><b>Não deu para listar as contas do Meta.</b><span>${ST.healthErr}</span></div>` : ""}
      ${this.roundCard()}
      <section class="card"><div class="scroll"><table class="tbl" id="sy-tbl"><thead><tr><th>Conta</th><th class="lft">Leitura pelo Meta</th><th>Hoje</th><th>Série diária</th><th>Mídia</th><th class="lft">Último erro</th><th class="lft">Ações</th></tr></thead><tbody>
      ${ST.accounts.map((a) => {
        const rd = readability(a);
        const hl = healthOf(a) || {};
        const td = ST.today[a.id];
        const se = ST.series[a.id];
        const err = meta.lastErr[a.id] || (td && td.err ? { msg: td.err, at: td.errAt } : null) || (se && se.err ? { msg: se.err, at: se.errAt } : null);
        const mc = Object.values(media).filter((m) => m.acc === a.id && (m.videoAsset || m.thumbAsset)).length;
        return h`<tr data-acc="${a.id}"><td class="lft"><a class="acc-name" href="#${NS.accHash(a)}">${accLabel(a)}</a><div class="acc-sub"><span>${a.metaName || ""}</span><span>${a.id}</span></div></td>
          <td class="lft small">${rd.ok === true ? h`<span class="chip good">legível</span>` : rd.ok === false ? h`<span class="chip bad">sem leitura</span><div>${rd.why}</div>` : h`<span class="chip">conferindo</span>`}
            <div class="muted">MCP ${hl.is_ads_mcp_enabled === false ? "desligado" : hl.is_ads_mcp_enabled ? "ligado" : "-"} · consultável ${hl.is_queryable === false ? "não" : hl.is_queryable ? "sim" : "-"} · ${hl.account_status || "-"}${hl.has_payment_method === false ? " · sem forma de pagamento" : ""}</div></td>
          <td class="small">${td && td.storedAt ? fmtWhen(td.storedAt) : "-"}${isBusy(a.id, "today") ? h`<div class="upd spin">lendo</div>` : ""}</td>
          <td class="small">${se && se.rows ? h`${se.source === "csv" ? "CSV manual" : "Meta"} até ${fmtD(se.through)}<div class="muted">${fmtWhen(se.fetchedAt)}</div>` : "-"}${isBusy(a.id, "series") ? h`<div class="upd spin">lendo</div>` : ""}</td>
          <td class="small">${mc ? `${mc} criativo(s)` : "-"}</td>
          <td class="lft small" style="max-width:260px">${err ? h`<span class="c-bad">${err.msg}</span><div class="muted">${fmtWhen(err.at)}</div>` : "-"}</td>
          <td class="lft"><div class="row"><button class="btn sm" type="button" data-read="${a.id}" ${rd.ok !== true ? "disabled" : ""}>Ler agora</button><label class="btn sm">Importar CSV<input type="file" accept=".csv,text/csv,.tsv,text/plain" data-csv="${a.id}" hidden></label><button class="btn sm" type="button" data-media="${a.id}">Baixar mídia desta conta</button></div></td></tr>`;
      })}</tbody></table></div></section>
      <details class="how"><summary>Como importar um CSV do Ads Manager</summary><div><ul>
        <li>No Ads Manager, abra a conta, escolha o período (de preferência os últimos 180 dias até ontem) e em Detalhamento escolha Por tempo > Dia.</li>
        <li>Deixe as colunas Day (ou Reporting starts), Amount spent, Impressions, Link clicks, Landing page views e Results, Leads ou Purchases (e Purchases conversion value no e-commerce).</li>
        <li>Clique em Exportar > Exportar dados da tabela (.csv) e escolha o arquivo aqui em Importar CSV.</li>
        <li>O painel marca a fonte como CSV manual com a data da importação. Quando o Meta liberar a conta, a leitura direta volta a ser usada.</li>
      </ul></div></details>`);
    $("#sy-health").onclick = async (e) => { e.currentTarget.disabled = true; await refreshHealth({ refresh: true }); refreshExpired(); this.render(el); };
    const rn = $("#sy-round-now");
    if (rn) rn.onclick = () => { NS.runRound(); setTimeout(() => this.render(el), 300); };
    el.onclick = async (e) => {
      const rb = e.target.closest("[data-read]");
      if (rb) { rb.disabled = true; await forceAccount(ST.byId[rb.dataset.read]); this.render(el); return; }
      const mb = e.target.closest("[data-media]");
      if (mb) { NS.mediaHelp(ST.byId[mb.dataset.media]); }
    };
    el.onchange = async (e) => {
      const inp = e.target.closest("[data-csv]");
      if (!inp || !inp.files || !inp.files[0]) return;
      const acc = ST.byId[inp.dataset.csv];
      const f = inp.files[0];
      try {
        const txt = await f.text();
        const s = csvToSeries(txt, acc);
        const doc = { since: s.since, through: s.through, rows: s.rows, fetchedAt: Date.now(), tz: tzOf(acc), currency: acc.currency, source: "csv", file: f.name, cols: s.cols };
        const old = ST.series[acc.id];
        if (old && old.source === "meta" && readability(acc).ok === true) {
          toast("Esta conta já lê direto pelo Meta. O CSV não foi usado.", "bad");
          return;
        }
        ST.series[acc.id] = doc;
        await DB.write("series", acc.id, doc);
        toast(`CSV importado: ${s.rows.length} dias (${fmtD(s.since)} a ${fmtD(s.through)}).`);
        bus.emit("acc", acc.id);
        this.render(el);
      } catch (err) {
        toast(err.message || "Não deu para ler o CSV.", "bad");
      } finally {
        inp.value = "";
      }
    };
  },
  onAcc() { if (!$("#sy-tbl")) return; if (!document.activeElement || !$("#view").contains(document.activeElement)) this.render($("#view")); },
});

// The page cannot download from Meta's CDN (fbcdn.net) or upload by itself: a Claude task copies
// the media into this artifact's assets once per creative. This hands over the exact request.
NS.mediaHelp = (acc) => {
  const txt = `No artifact "NorthScale Dashboard", baixe a mídia dos 20 anúncios com mais gasto nos últimos 28 dias da conta ${accLabel(acc)} (ad_account_id ${acc.id}), só leitura no Meta: leia os criativos e os vídeos (video_id do spec do criativo), baixe o MP4 e a thumbnail, comprima vídeos acima de 8 MB, suba com upload_asset no artifact e grave o mapa creative_id > asset no db privado (data/users/{meu id}/media/items/{creative_id}). Não crie nem altere nada no Meta.`;
  openModal(h`${mhead("Baixar mídia desta conta")}<div class="mbody">
    <p>A página não consegue baixar arquivos do Meta (fbcdn.net) por conta própria. Quem copia a mídia para dentro do painel é o Claude, uma vez por criativo. Cada rodada usa o seu limite do Claude, então ela só roda quando você pede.</p>
    <ol class="small" style="margin:0;padding-left:18px;display:grid;gap:4px"><li>Copie o texto abaixo.</li><li>Cole numa conversa com o Claude Code que tenha acesso a este artifact.</li><li>Depois que ele terminar, recarregue esta página: as thumbnails e os vídeos aparecem no detalhe da conta.</li></ol>
    <textarea class="inp" id="mh-txt" readonly>${txt}</textarea>
    <div class="row"><button class="btn pri" type="button" id="mh-copy">Copiar o texto</button><span class="note" id="mh-msg"></span></div></div>`);
  $("#mh-copy").onclick = async () => {
    try { await navigator.clipboard.writeText(txt); $("#mh-msg").textContent = "Copiado."; }
    catch { const t = $("#mh-txt"); t.focus(); t.select(); $("#mh-msg").textContent = "Selecionei o texto: use Ctrl+C ou Cmd+C."; }
  };
};
