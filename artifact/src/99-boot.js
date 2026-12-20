/* Boot: draw at once from what this browser remembers, then the private db, then the Meta. */
const typing = () => {
  const a = document.activeElement;
  return a && $("#view").contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName);
};
// views with soft:false (the Ad Builder, Hive-Mind) keep their own state and never redraw for background reads
const softRerender = () => { if (!typing() && !NS.modalOpen && !(current && current.soft === false)) route(); };

bus.on("acc", (id) => { if (current && current.onAcc) current.onAcc(id); });
bus.on("busy", (id) => { if (current && current.onAcc && !NS.modalOpen) current.onAcc(id); });
bus.on("period", () => { if (current && current.onPeriod) current.onPeriod(); else softRerender(); });
bus.on("gran", () => { if (current && current.onGran) current.onGran(); else softRerender(); });
bus.on("accounts", () => { renderCtrls(); softRerender(); });
bus.on("reads", softRerender);
bus.on("health", () => { if (current && current.onHealth) current.onHealth(); else softRerender(); });
bus.on("round", debounce(() => { if (currentKey === "sync-status" && $("#sy-round")) { const n = document.createElement("div"); setHTML(n, VIEWS["sync-status"].roundCard()); $("#sy-round").replaceWith(n.firstElementChild); const b = $("#sy-round-now"); if (b) b.onclick = () => NS.runRound(); } }, 400));
bus.on("settings", () => softRerender());
bus.on("meta:queue", debounce(() => { if (currentKey === "visao-geral" && VIEWS["visao-geral"].meta && $("#ov-meta")) VIEWS["visao-geral"].meta(VIEWS["visao-geral"].data()); }, 300));

(async function boot() {
  applyTheme();
  renderBanner();
  route();
  const dbOk = await DB.init();
  renderBanner();
  if (dbOk) {
    DB.watch("accounts", (list, info) => {
      if (list) setAccounts(list);
      else if (info && info.error) { ST.loaded.accounts = true; bus.emit("accounts"); }
    });
    DB.watch("clients", (list) => { if (list) { ST.clients = list; bus.emit("clients"); } });
    DB.watch("notes", (list) => { if (list) { ST.notes = list; bus.emit("notes"); } });
    await loadSavedReads();
    wdLoad().catch(() => {});
    NS.readModes.load().catch(() => {});
    criLoad().catch(() => {});
    DB.getAll("media").then((m) => { NS.media = Object.fromEntries(m.map((x) => [x.id, x])); }).catch(() => {});
  } else {
    ST.loaded.accounts = true;
    bus.emit("accounts");
  }
  const mcpOk = await meta.init();
  renderBanner();
  if (mcpOk) {
    await refreshHealth();
    await refreshExpired();
    NS.startRounds().catch((e) => console.error("round", e));
  }
  // Keep "today" fresh while the page is open and visible; nothing runs when it is closed.
  setInterval(() => { if (document.visibilityState === "visible") refreshExpired(); }, 10 * 60000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refreshExpired(); });
})();
