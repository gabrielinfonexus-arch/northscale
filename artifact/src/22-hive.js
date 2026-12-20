/* Hive-Mind: full-screen chat about any account. Claude answers with the read-only page tools of
   21-ai.js; the history is private (data/users/{id}/chats). Never writes to Meta. */

const HV = (NS.HV = { chats: {}, loaded: false, busy: false, ctrl: null, drawT: 0 });
const HV_MAX_MSGS = 40;
const hvScopeLabel = (s) => (!s || s === "all" ? "Todas as contas" : ST.byId[s] ? accLabel(ST.byId[s]) : "Conta");
const hvNew = (scope) => ({ id: "c" + Date.now().toString(36) + rid(4), title: "Nova conversa", scope: scope || "all", deep: false, createdAt: Date.now(), updatedAt: Date.now(), messages: [] });
const hvSave = (chat) => {
  const msgs = chat.messages.filter((m) => !m.pending).slice(-HV_MAX_MSGS).map((m) => ({ role: m.role, text: String(m.text || "").slice(0, 20000), at: m.at, ...(m.calls && m.calls.length ? { calls: m.calls.slice(0, 30).map((c) => ({ name: c.name, input: c.input, ms: c.ms, ok: c.ok, ...(c.err ? { err: String(c.err).slice(0, 300) } : {}) })) } : {}), ...(m.errMsg ? { errMsg: m.errMsg } : {}), ...(m.truncated ? { truncated: true } : {}) }));
  DB.write("chats", chat.id, { title: chat.title, scope: chat.scope, deep: !!chat.deep, createdAt: chat.createdAt, updatedAt: chat.updatedAt, messages: msgs });
};
async function hvLoad() {
  if (HV.loaded || !DB.ok) return;
  HV.loaded = true;
  const all = await DB.getAll("chats");
  for (const c of all) if (!HV.chats[c.id]) HV.chats[c.id] = { ...c, messages: (c.messages || []).map((m) => ({ ...m })) };
}
const hvRoster = () => ST.accounts.map((a) => { const rd = readability(a); return `${a.id} · ${accLabel(a)} (no Meta: ${a.metaName || "-"}) · ${a.client || "-"} · ${a.type === "ecommerce" ? "e-commerce" : "lead gen"} · ${a.currency || "USD"} · ${rd.ok === true ? "legível" : "sem leitura: " + (rd.why || "-")}`; }).join("\n");
const hvPrompt = (chat) => {
  const now = Date.now();
  const sc = chat.scope && chat.scope !== "all" && ST.byId[chat.scope] ? ST.byId[chat.scope] : null;
  return `You are Hive-Mind, the analyst inside the NorthScale Dashboard of Gabriel (growth strategist and co-founder of NorthScale). Today is ${fmtWhen(now)} in São Paulo time. Each account has its own time zone: the tools resolve "ontem", "7 dias" etc. as complete days in that zone.
${NS.I18N && NS.I18N.lang === "en" ? "Gabriel set the dashboard to English: answer in English (this overrides the Portuguese rule below), keeping account, campaign and ad names as they are.\n" : ""}Scope of this conversation: ${sc ? `only the account ${accLabel(sc)} (id ${sc.id}). Answer about it unless Gabriel asks about another one.` : "all accounts."}
${AI_RULES}
TOOLS
- Use the tools for every number. Call listar_contas when you need goals or status of several accounts. Prefer one good call to many.
- For "why" questions: compare periods, then look at campaigns and ads that moved, the funnel (CPC, CPM, CTR, LPV, ATC, IC), the Chart Notes and the Watchdog alerts.
FORMAT
- For "<account> + <period>" questions (for example "Lone Products 2 ontem"): first line is the key metric and the verdict, then the exact dates and time zone, then spend, purchases, ROAS, CPA and AOV when relevant (or leads and CPL in lead gen), then a short table by campaign, then the verdict against the breakeven or the goal.
- Keep answers short. Use Markdown: **bold**, lists and small tables. End with the source and read time in one short line.
ACCOUNTS (id · name · client · type · currency · readability):
${hvRoster()}`;
};
const hvInput = (chat) => {
  const hist = chat.messages.filter((m) => !m.pending && String(m.text || "").trim() && !(m.role === "assistant" && m.errMsg && !m.text));
  const merged = [];
  for (const m of hist.slice(-16)) {
    const content = m.role === "assistant" ? String(m.text).slice(0, 6000) : String(m.text);
    const last = merged[merged.length - 1];
    if (last && last.role === m.role) last.content += "\n\n" + content;
    else merged.push({ role: m.role, content });
  }
  while (merged.length && merged[0].role !== "user") merged.shift();
  if (!merged.length) return null;
  merged[0] = { role: "user", content: `${hvPrompt(chat)}\n\n---\nGabriel:\n${merged[0].content}` };
  return merged;
};
const hvSuggest = (chat) => {
  const a = chat.scope && chat.scope !== "all" ? ST.byId[chat.scope] : null;
  if (a) {
    const n = accLabel(a);
    return [`${n} ontem`, `Por que o ${costLabel(a)} da ${n} mudou nesta semana?`, `Quais anúncios da ${n} estão acima da meta nos últimos 14 dias?`, `Melhores e piores anúncios da ${n} em 7 dias`];
  }
  return ["Lone Products 2 ontem", "Por que o CPA da MitchellBrands mudou nesta semana?", "Quais anúncios estão acima da meta nos últimos 14 dias?", "Quais contas estão fora da meta agora e por quê?"];
};
const CALL_PT = { listar_contas: "contas e metas", metricas_da_conta: "números da conta", comparar_periodos: "comparação de períodos", campanhas_adsets_anuncios: "campanhas, ad sets e anúncios", anuncios_acima_da_meta: "anúncios acima da meta", serie_diaria: "série diária", copy_do_anuncio: "copy do anúncio", alertas_watchdog: "alertas do Watchdog", chart_notes: "Chart Notes" };
const callLine = (c) => {
  const args = Object.entries(c.input || {}).map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`).join(", ");
  return `${CALL_PT[c.name] || c.name}${args ? ` (${args})` : ""} · ${c.ms ? (c.ms / 1000).toFixed(1).replace(".", ",") + " s" : "..."}${c.ok === false ? ` · erro: ${c.err || "-"}` : ""}`;
};

// One message as DOM (the answer text is never markup: mdToDom builds it with textContent).
function hvMsgEl(m, idx) {
  const wrap = document.createElement("div");
  wrap.className = "msg " + (m.role === "user" ? "user" : "ai");
  wrap.dataset.idx = String(idx);
  if (m.role === "user") { wrap.textContent = m.text; return wrap; }
  const body = document.createElement("div");
  body.className = "msg-body";
  const thinking = !m.text || m.text === "Thinking...";
  if (m.pending && thinking) {
    const p = document.createElement("p");
    p.className = "upd spin";
    const lastCall = m.calls && m.calls.length ? m.calls[m.calls.length - 1] : null;
    p.textContent = lastCall && !lastCall.ms ? `Lendo ${CALL_PT[lastCall.name] || lastCall.name}...` : "Pensando...";
    body.append(p);
  } else if (!thinking) body.append(mdToDom(m.text));
  if (m.errMsg) { const e = document.createElement("div"); e.className = "err-box small"; e.textContent = m.errMsg; body.append(e); }
  if (m.truncated) { const t = document.createElement("p"); t.className = "note"; t.textContent = "A resposta foi cortada no limite de tamanho. Peça para continuar."; body.append(t); }
  wrap.append(body);
  const meta = document.createElement("div");
  meta.className = "meta";
  if (m.calls && m.calls.length) {
    const d = document.createElement("details");
    d.className = "hv-calls";
    const s = document.createElement("summary");
    s.textContent = `Consultas feitas (${m.calls.length})`;
    d.append(s);
    const ul = document.createElement("ul");
    for (const c of m.calls) { const li = document.createElement("li"); li.textContent = callLine(c); ul.append(li); }
    d.append(ul);
    meta.append(d);
  }
  const when = document.createElement("span");
  when.textContent = m.pending ? "respondendo..." : fmtWhen(m.at);
  meta.append(when);
  if (!m.pending && m.text && !thinking) {
    const cp = document.createElement("button");
    cp.type = "button";
    cp.className = "btn sm ghost";
    cp.dataset.copy = String(idx);
    cp.textContent = "Copiar";
    meta.append(cp);
  }
  wrap.append(meta);
  return wrap;
}

view("hive-mind", {
  title: "Hive-Mind",
  ctrls: [],
  soft: false,
  async render(el) {
    ST.ui.hive ||= { chatId: null, scope: "all", draft: "" };
    const ui = ST.ui.hive;
    setHTML(el, h`<div class="card"><div class="cb"><p class="upd spin">Abrindo as conversas...</p></div></div>`);
    await hvLoad();
    if (currentKey !== "hive-mind") return;
    HV.sample = await capUse("sample");
    if (currentKey !== "hive-mind") return;
    let chat = ui.chatId && HV.chats[ui.chatId];
    if (!chat) { chat = hvNew(ui.scope); HV.chats[chat.id] = chat; ui.chatId = chat.id; saveUi(); }
    HV.cur = chat;
    const list = Object.values(HV.chats).filter((c) => c.messages.length || c === chat).sort(by((c) => c.updatedAt, -1));
    const groups = groupBy(ST.accounts, (a) => a.client || "Outros");
    const scopeSel = h`<select class="sel sel-sm" id="hv-scope" aria-label="Escopo da conversa"><option value="all" ${chat.scope === "all" ? "selected" : ""}>Todas as contas</option>${Object.entries(groups).map(([g, as]) => h`<optgroup label="${g}">${as.map((a) => h`<option value="${a.id}" ${chat.scope === a.id ? "selected" : ""}>${accLabel(a)}</option>`)}</optgroup>`)}</select>`;
    setHTML(el, h`
      <div class="hive">
        <aside class="hv-side">
          <button class="btn pri" type="button" id="hv-new">${icon("plus")}Nova conversa</button>
          <select class="sel hv-pick" id="hv-pick" aria-label="Conversas">${list.map((c) => h`<option value="${c.id}" ${c === chat ? "selected" : ""}>${c.title} · ${hvScopeLabel(c.scope)}</option>`)}</select>
          <nav class="hv-list" aria-label="Conversas">${list.map((c) => h`<div class="hv-row"><button type="button" class="hv-item" data-chat="${c.id}" aria-current="${c === chat}"><b>${c.title}</b><small>${hvScopeLabel(c.scope)} · ${fmtWhen(c.updatedAt)}</small></button>${c.messages.length ? h`<button type="button" class="btn sm ghost hv-del" data-del="${c.id}" title="Apagar esta conversa" aria-label="Apagar esta conversa">${icon("x")}</button>` : ""}</div>`)}</nav>
          <p class="note">As conversas ficam salvas só para você.</p>
        </aside>
        <section class="card hv-main">
          <div class="row hv-top">${scopeSel}<label class="row small"><input type="checkbox" id="hv-deep" ${chat.deep ? "checked" : ""}> Análise mais profunda</label><span class="spacer"></span><span class="note">Usa o limite de uso do Claude da sua conta. Só lê o Meta, nunca escreve.</span></div>
          ${NS.aiPaused() ? h`<div class="info-box" style="margin:12px 16px 0"><b>IA do painel pausada</b><span>Nada aqui gasta o seu limite do Claude. Para usar o Hive-Mind, ligue a IA em Targets > Configurações.</span></div>` : HV.sample ? "" : h`<div class="warn-box" style="margin:12px 16px 0">O Claude não está disponível nesta visualização. Abra o painel pelo claude.ai ou pelo app do Claude.</div>`}
          <div class="hv-msgs" id="hv-msgs" aria-live="polite"></div>
          <form class="hv-input" id="hv-form"><label class="sr" for="hv-q">Pergunta</label><textarea class="inp" id="hv-q" rows="2" placeholder="Pergunte sobre qualquer conta. Ex.: Lone Products 2 ontem">${ui.draft || ""}</textarea><button class="btn pri" type="submit" id="hv-send" ${HV.sample && !NS.aiPaused() ? "" : "disabled"}>Enviar</button><button class="btn" type="button" id="hv-stop" hidden>Parar</button></form>
        </section>
      </div>`);
    this.drawAll();
    const q = $("#hv-q");
    const saveDraft = debounce(() => { ui.draft = q.value; saveUi(); }, 400);
    q.oninput = saveDraft;
    q.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("#hv-form").requestSubmit(); } };
    $("#hv-form").onsubmit = (e) => { e.preventDefault(); this.ask(q.value); };
    $("#hv-stop").onclick = () => { if (HV.ctrl) HV.ctrl.abort(); };
    $("#hv-new").onclick = () => { if (HV.busy) return; const c = hvNew(chat.scope); HV.chats[c.id] = c; ui.chatId = c.id; saveUi(); this.render(el); };
    $("#hv-pick").onchange = (e) => { if (HV.busy) return; ui.chatId = e.target.value; saveUi(); this.render(el); };
    $("#hv-scope").onchange = (e) => {
      ui.scope = e.target.value;
      if (chat.messages.length) { const c = hvNew(ui.scope); HV.chats[c.id] = c; ui.chatId = c.id; saveUi(); this.render(el); toast("Escopo novo, conversa nova."); return; }
      chat.scope = ui.scope; saveUi(); this.drawAll();
    };
    $("#hv-deep").onchange = (e) => { chat.deep = e.target.checked; if (chat.messages.length) hvSave(chat); };
    el.onclick = async (e) => {
      const it = e.target.closest("[data-chat]");
      if (it && !HV.busy) { ui.chatId = it.dataset.chat; saveUi(); this.render(el); return; }
      const del = e.target.closest("[data-del]");
      if (del && !HV.busy) {
        if (del.dataset.sure !== "1") { del.dataset.sure = "1"; del.title = "Clique de novo para apagar"; del.classList.add("danger"); toast("Clique de novo no x para apagar a conversa."); return; }
        await DB.remove("chats", del.dataset.del);
        delete HV.chats[del.dataset.del];
        if (ui.chatId === del.dataset.del) ui.chatId = null;
        saveUi();
        this.render(el);
        return;
      }
      const sg = e.target.closest("[data-sugg]");
      if (sg) { this.ask(sg.dataset.sugg); return; }
      const cp = e.target.closest("[data-copy]");
      if (cp) {
        const m = chat.messages[Number(cp.dataset.copy)];
        try { await navigator.clipboard.writeText(m.text); toast("Resposta copiada."); } catch { toast("Não deu para copiar aqui.", "bad"); }
      }
    };
    if (HV.busy) this.busyUi(true);
    if (!chat.messages.length) q.focus();
  },
  drawAll() {
    const box = $("#hv-msgs");
    const chat = HV.cur;
    if (!box || !chat) return;
    box.textContent = "";
    if (!chat.messages.length) {
      const e = document.createElement("div");
      e.className = "empty";
      setHTML(e, h`<h3>Pergunte sobre qualquer conta</h3><p>O Hive-Mind lê os números do painel e do Meta (só leitura) e responde com o período exato, o fuso e a fonte.</p><div class="hv-sugg">${hvSuggest(chat).map((s) => h`<button type="button" class="btn sm" data-sugg="${s}">${s}</button>`)}</div>`);
      box.append(e);
      return;
    }
    chat.messages.forEach((m, i) => box.append(hvMsgEl(m, i)));
    box.scrollTop = box.scrollHeight;
  },
  drawMsg(idx) {
    const box = $("#hv-msgs");
    const chat = HV.cur;
    if (!box || !chat) return;
    const old = box.querySelector(`.msg[data-idx="${idx}"]`);
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    const open = old && old.querySelector("details[open]");
    const nu = hvMsgEl(chat.messages[idx], idx);
    if (open) { const d = nu.querySelector("details"); if (d) d.open = true; }
    if (old) old.replaceWith(nu); else box.append(nu);
    if (atBottom) box.scrollTop = box.scrollHeight;
  },
  busyUi(on) {
    const s = $("#hv-send"), st = $("#hv-stop");
    if (s) s.disabled = on || !HV.sample || NS.aiPaused();
    if (st) st.hidden = !on;
  },
  async ask(text) {
    const q = String(text || "").trim();
    const chat = HV.cur;
    if (!q || HV.busy || !chat) return;
    if (NS.aiPaused()) { toast("A IA do painel está pausada (Targets > Configurações).", "bad"); return; }
    if (!HV.sample) { toast("O Claude não está disponível nesta visualização.", "bad"); return; }
    const box = $("#hv-msgs");
    if (box && !chat.messages.length) box.textContent = "";
    chat.messages.push({ role: "user", text: q, at: Date.now() });
    if (chat.title === "Nova conversa") chat.title = q.length > 60 ? q.slice(0, 57) + "..." : q;
    const msg = { role: "assistant", text: "", at: Date.now(), calls: [], pending: true };
    chat.messages.push(msg);
    const ui = ST.ui.hive;
    ui.draft = "";
    saveUi();
    const ta = $("#hv-q");
    if (ta) ta.value = "";
    const iu = chat.messages.length - 2, ia = chat.messages.length - 1;
    this.drawMsg(iu);
    this.drawMsg(ia);
    HV.busy = true;
    HV.ctrl = new AbortController();
    this.busyUi(true);
    NS.aiUse("hive");
    const redraw = () => { if (HV.cur === chat && currentKey === "hive-mind") this.drawMsg(ia); };
    const throttled = () => { if (HV.drawT) return; HV.drawT = setTimeout(() => { HV.drawT = 0; redraw(); }, 120); };
    try {
      const input = hvInput(chat);
      const res = await HV.sample(input, { tools: aiTools((entry) => { if (!msg.calls.includes(entry)) msg.calls.push(entry); throttled(); }), modelTier: chat.deep ? "complex" : "default", signal: HV.ctrl.signal, onText: ({ text: t }) => { msg.text = t; throttled(); } });
      msg.text = res && typeof res.text === "string" && res.text ? res.text : msg.text;
      msg.truncated = !!(res && res.truncated);
    } catch (e) {
      if (e && typeof e.text === "string" && e.text) msg.text = e.text;
      msg.errMsg = e && (e.name === "AbortError" || e.code === "aborted") ? "Você parou a resposta." : (e && (SAMPLE_ERR[e.code] || e.message)) || "A resposta parou.";
    } finally {
      if (msg.text === "Thinking...") msg.text = "";
      msg.pending = false;
      msg.at = Date.now();
      HV.busy = false;
      HV.ctrl = null;
      chat.updatedAt = Date.now();
      hvSave(chat);
      if (HV.cur === chat && currentKey === "hive-mind") { clearTimeout(HV.drawT); HV.drawT = 0; this.drawMsg(ia); this.busyUi(false); this.refreshList(); }
    }
  },
  refreshList() {
    const nav = $(".hv-list");
    const chat = HV.cur;
    if (!nav || !chat) return;
    const cur = nav.querySelector(`[data-chat="${chat.id}"]`);
    if (cur) { const b = cur.querySelector("b"); if (b) b.textContent = chat.title; const s = cur.querySelector("small"); if (s) s.textContent = `${hvScopeLabel(chat.scope)} · ${fmtWhen(chat.updatedAt)}`; }
    const opt = $(`#hv-pick option[value="${chat.id}"]`);
    if (opt) opt.textContent = `${chat.title} · ${hvScopeLabel(chat.scope)}`;
  },
});

// From an account page: open Hive-Mind with that account as the scope.
NS.askAbout = (accId) => {
  ST.ui.hive ||= { chatId: null, scope: "all", draft: "" };
  const prev = ST.ui.hive.chatId && HV.chats[ST.ui.hive.chatId];
  if (!(prev && prev.scope === accId && !prev.messages.length)) {
    const c = hvNew(accId);
    HV.chats[c.id] = c;
    ST.ui.hive.chatId = c.id;
  }
  ST.ui.hive.scope = accId;
  saveUi();
  NS.go("hive-mind");
};
