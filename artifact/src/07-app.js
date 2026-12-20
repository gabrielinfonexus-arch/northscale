/* App shell: routing by #hash, header controls, banner, theme, drawer, scroll restore. */
const VIEWS = (NS.VIEWS = {});
const view = (key, o) => (VIEWS[key] = { key, ...o });
let current = null;
let currentKey = null;

const viewKeyOf = (hash) => {
  if (!hash) return "visao-geral";
  if (hash.startsWith("conta-")) return "conta";
  return VIEWS[hash] ? hash : "visao-geral";
};
function route() {
  const hash = decodeURIComponent(location.hash.replace(/^#/, ""));
  // the account page writes its period and section in the address without redrawing itself
  if (NS.quietHash && hash === NS.quietHash) { NS.quietHash = null; return; }
  const key = viewKeyOf(hash);
  if (key === "conta") {
    const acc = accByHash(hash);
    if (acc) { ST.ui.accId = acc.id; if (NS.applyHashTokens) NS.applyHashTokens(hash); }
    else if (ST.loaded.accounts) { location.replace("#visao-geral"); return; }
  }
  const scrollKey = currentKey === "conta" ? "conta:" + ST.ui.accId : currentKey;
  if (currentKey) ST.ui.scroll[scrollKey] = scrollY;
  const prevKey = currentKey;
  currentKey = key;
  ST.ui.view = hash || "visao-geral";
  saveUi();
  const v = VIEWS[key];
  current = v;
  for (const a of $$("#nav a")) a.removeAttribute("aria-current");
  const navKey = v.nav || key;
  const link = $(`#nav a[data-nav="${navKey}"]`);
  link && link.setAttribute("aria-current", "page");
  $("#title").textContent = typeof v.title === "function" ? v.title() : v.title;
  document.title = `${$("#title").textContent} · NorthScale`;
  $("#app").classList.remove("drawer");
  $("#menuBtn").setAttribute("aria-expanded", "false");
  $("#shade").hidden = true;
  renderCtrls();
  const el = $("#view");
  el.onclick = null;
  el.oninput = null;
  el.onchange = null;
  try {
    v.render(el);
  } catch (e) {
    console.error(e);
    setHTML(el, h`<div class="err-box"><b>Esta tela falhou ao abrir.</b><span>${String(e && e.message)}</span><button class="btn sm" type="button" data-reload>Recarregar</button></div>`);
  }
  const sk = key === "conta" ? "conta:" + ST.ui.accId : key;
  const y = ST.ui.scroll[sk];
  if (NS.skipScroll) NS.skipScroll = false;
  else if (prevKey !== key || key === "conta") requestAnimationFrame(() => scrollTo(0, isNum(y) ? y : 0));
}
NS.go = (hash) => {
  if (location.hash === "#" + hash) route();
  else location.hash = hash;
};
NS.accHash = (acc) => "conta-" + accSlug(acc);
NS.rerender = () => current && route();
addEventListener("hashchange", route);
addEventListener("scroll", debounce(() => {
  const sk = currentKey === "conta" ? "conta:" + ST.ui.accId : currentKey;
  if (sk) { ST.ui.scroll[sk] = scrollY; saveUi(); }
}, 400), { passive: true });

// Header controls depend on the screen.
function renderCtrls() {
  const v = current;
  const box = $("#ctrls");
  const want = v && v.ctrls ? v.ctrls : [];
  const parts = [];
  if (want.includes("acc")) {
    const acc = ST.byId[ST.ui.accId];
    const allowAll = want.includes("accAll");
    const label = acc ? accLabel(acc) : allowAll ? "Todas as contas" : "Escolher conta";
    parts.push(h`<button class="pickbtn" type="button" id="c-acc" aria-haspopup="listbox" aria-expanded="false"><span>${label}</span>${acc && acc.client ? h`<small>${acc.client}</small>` : ""}</button>`);
  }
  if (want.includes("gran")) {
    const g = ST.ui.gran;
    parts.push(h`<div class="seg" role="group" aria-label="Agrupar por">${[["day", "Day"], ["week", "Week"], ["month", "Month"], ["year", "Year"]].map(([k, l]) => h`<button type="button" data-gran="${k}" aria-pressed="${g === k}">${l}</button>`)}</div>`);
  }
  if (want.includes("period")) parts.push(h`<button class="pickbtn" type="button" id="c-per" aria-haspopup="listbox" aria-expanded="false"><span>${periodLabel()}</span></button>`);
  if (want.includes("cmp")) parts.push(h`<button class="pickbtn" type="button" id="c-cmp" aria-haspopup="listbox" aria-expanded="false"><span>${cmpLabel()}</span></button>`);
  setHTML(box, parts.map(String).join(""));
  const ca = $("#c-acc");
  ca && (ca.onclick = () => accountPicker(ca, ST.ui.accId, (id) => {
    if (currentKey === "conta" && id) { NS.go(NS.accHash(ST.byId[id])); return; }
    ST.ui.accId = id;
    saveUi();
    renderCtrls();
    bus.emit("acc-pick", id);
  }, { allowAll: want.includes("accAll") }));
  const cp = $("#c-per");
  cp && (cp.onclick = () => periodPicker(cp, { noToday: v.noToday }));
  const cc = $("#c-cmp");
  cc && (cc.onclick = () => cmpPicker(cc));
  for (const b of $$("[data-gran]", box)) b.onclick = () => { ST.ui.gran = b.dataset.gran; saveUi(); renderCtrls(); bus.emit("gran"); };
}
NS.renderCtrls = renderCtrls;
bus.on("period", () => renderCtrls());

// Banner: connection and storage state, one message per condition.
function renderBanner() {
  const b = $("#banner");
  const parts = [];
  if (meta.state === "none") parts.push(h`<div class="warn-box"><b>Sem acesso ao conector do Meta nesta visualização.</b><span>Abra este painel pelo claude.ai (ou pelo app do Claude) com o conector "Facebook MCP - Meta Ads" conectado em Configurações > Conectores. Os números já salvos continuam aparecendo.</span></div>`);
  else if (meta.state === "auth") parts.push(h`<div class="warn-box"><b>O Meta precisa da sua permissão.</b><span>${meta.authMsg || ""}</span><div class="row"><button class="btn sm pri" type="button" id="bn-connect">Conectar o Meta</button></div></div>`);
  if (DB.state === "signed-out") parts.push(h`<div class="warn-box"><b>Entre na sua conta do Claude para salvar.</b><span>Sem login, metas, notas e leituras não ficam guardadas.</span></div>`);
  else if (DB.state === "none") parts.push(h`<div class="warn-box"><b>O armazenamento do painel não está disponível nesta visualização.</b><span>As leituras do Meta funcionam, mas nada fica salvo.</span></div>`);
  setHTML(b, parts.map(String).join(""));
  const c = $("#bn-connect");
  c && (c.onclick = async () => {
    c.disabled = true;
    try {
      await meta.mcp.callTool(META_SERVER, "ads_get_ad_accounts", meta.base({ limit: 5 }));
      meta.state = "ready";
      meta.authMsg = null;
      renderBanner();
      await refreshHealth({ refresh: true });
      refreshExpired();
    } catch (e) {
      toast(ERR_PT[e && e.code] || "Não deu para conectar agora.", "bad");
      c.disabled = false;
    }
  });
}
NS.renderBanner = renderBanner;
bus.on("meta:state", renderBanner);

// Theme, drawer.
const applyTheme = () => {
  const t = ST.ui.theme || "auto";
  for (const id of ["app"]) {
    const el = document.getElementById(id);
    if (t === "auto") delete el.dataset.theme; else el.dataset.theme = t;
  }
  $("#themeSel").value = t;
};
$("#themeSel").onchange = (e) => { ST.ui.theme = e.target.value; saveUi(); applyTheme(); };
$("#menuBtn").onclick = () => {
  const open = !$("#app").classList.contains("drawer");
  $("#app").classList.toggle("drawer", open);
  $("#shade").hidden = !open;
  $("#menuBtn").setAttribute("aria-expanded", String(open));
};
$("#shade").onclick = () => { $("#app").classList.remove("drawer"); $("#shade").hidden = true; };

// Sidebar badges (Watchdog count, unreadable accounts).
function navBadges() {
  const unread = ST.accounts.filter((a) => readability(a).ok === false).length;
  const nb = $("#nb-sync");
  nb.hidden = !unread;
  nb.textContent = unread;
  nb.className = "nbadge warn";
  nb.title = `${unread} conta(s) sem leitura`;
  if (NS.watchdogCount) {
    const c = NS.watchdogCount();
    const w = $("#nb-watchdog");
    w.hidden = !c;
    w.textContent = c;
  }
}
NS.navBadges = navBadges;
bus.on("health", navBadges);
bus.on("accounts", navBadges);
bus.on("refreshed", navBadges);

Object.assign(NS, { view, route, renderCtrls });
