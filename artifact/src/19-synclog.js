/* Sync Overview: the log of reads (start, end, duration, calls, errors), kept one document per day. */
const SL = (NS.SL = { days: {}, dirty: new Set(), loaded: false });
bus.on("meta:log", (e) => {
  const d = localYmd(new Date(e.at));
  const day = (SL.days[d] ||= { date: d, entries: [] });
  day.entries.push({ at: e.at, end: e.end, ms: e.ms, tool: e.tool, acc: e.acc, what: e.what, ok: e.ok, cached: e.cached, err: e.err || null, msg: e.ok ? null : e.msg || null });
  if (day.entries.length > 400) day.entries.splice(0, day.entries.length - 400);
  SL.dirty.add(d);
});
// A sync round as one line of the log.
NS.syncLog = (rec) => {
  const d = localYmd(new Date(rec.at));
  const day = (SL.days[d] ||= { date: d, entries: [] });
  day.entries.push({ at: rec.at, end: rec.end, ms: rec.end - rec.at, tool: "rodada", acc: null, what: `rodada de sincronização: ${rec.accounts} conta(s), ${rec.calls} chamada(s)`, ok: !rec.errors.length, cached: false, err: rec.errors.length ? "erros" : null, msg: rec.errors.length ? rec.errors.slice(0, 5).join(" · ") : null });
  SL.dirty.add(d);
};
setInterval(() => {
  if (!DB.ok || !SL.dirty.size) return;
  for (const d of SL.dirty) DB.write("synclog", d, SL.days[d]);
  SL.dirty.clear();
}, 60000);
async function slLoad() {
  if (SL.loaded || !DB.ok) return;
  SL.loaded = true;
  const docs = await DB.getAll("synclog");
  for (const x of docs) {
    const mine = SL.days[x.id];
    SL.days[x.id] = { date: x.id, entries: [...(x.entries || []), ...(mine ? mine.entries.filter((e) => !(x.entries || []).some((y) => y.at === e.at && y.what === e.what)) : [])].sort(by((e) => e.at)) };
  }
}

view("sync-overview", {
  title: "Sync Overview",
  ctrls: [],
  async render(el) {
    setHTML(el, h`<p class="upd spin">Carregando o log...</p>`);
    await slLoad();
    if (currentKey !== "sync-overview") return;
    const days = Object.keys(SL.days).sort().reverse();
    const pick = (ST.ui.slDay && SL.days[ST.ui.slDay]) ? ST.ui.slDay : days[0];
    const ent = pick ? SL.days[pick].entries.slice().reverse() : [];
    const calls = ent.length, errs = ent.filter((e) => !e.ok).length, cached = ent.filter((e) => e.cached).length;
    const avg = calls ? ent.reduce((s, e) => s + (e.ms || 0), 0) / calls : null;
    const q = meta.queue.length;
    setHTML(el, h`
      <div class="row"><select class="sel" id="sl-day" aria-label="Dia">${days.map((d) => h`<option value="${d}" ${d === pick ? "selected" : ""}>${fmtDLong(d)}</option>`)}</select>
        <span class="chip">${calls} chamada(s)</span><span class="chip ${errs ? "bad" : "good"}">${errs} erro(s)</span><span class="chip">${cached} do cache</span><span class="chip">média ${avg === null ? "-" : fmt.dec(avg / 1000, 1) + " s"}</span><span class="chip">${meta.running} rodando · ${q} na fila</span></div>
      <div class="card"><div class="scroll"><table class="tbl"><thead><tr><th>Início</th><th>Fim</th><th>Duração</th><th class="lft">Ferramenta</th><th class="lft">Conta</th><th class="lft">O quê</th><th class="lft">Resultado</th></tr></thead><tbody>
        ${ent.length ? ent.slice(0, 400).map((e) => h`<tr><td class="lft nowrap">${fmtWhen(e.at)}</td><td class="nowrap">${e.end ? fmtWhen(e.end).replace(/^\S+ /, "") : "-"}</td><td>${isNum(e.ms) ? fmt.dec(e.ms / 1000, 1) + " s" : "-"}</td><td class="lft small">${e.tool}</td><td class="lft small">${e.acc && ST.byId[e.acc] ? accLabel(ST.byId[e.acc]) : e.acc || "-"}</td><td class="lft small">${e.what || ""}</td><td class="lft small">${e.ok ? h`<span class="c-good">ok</span>${e.cached ? " (cache)" : ""}` : h`<span class="c-bad">${e.err || "erro"}</span> ${e.msg || ""}`}</td></tr>`) : h`<tr><td colspan="7" class="lft muted">Nenhuma leitura registrada neste dia.</td></tr>`}
      </tbody></table></div></div>
      <p class="note">Cada leitura do Meta feita por esta página entra aqui. O log de cada dia guarda as últimas 400 chamadas no seu espaço privado do painel.</p>`);
    $("#sl-day").onchange = (e) => { ST.ui.slDay = e.target.value; saveUi(); this.render(el); };
  },
});
