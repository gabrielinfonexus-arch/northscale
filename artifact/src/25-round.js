/* Sync round, every 3 hours on the São Paulo clock (00:00, 03:00, 06:00...) while the dashboard is open, and on
   open when the last round is older than that. It runs in the page through the Meta connector, so it uses no
   Claude usage (a server-side schedule would be a Claude task, which spends Gabriel's limit on every run).
   Each account: today with the full tree, the daily series when yesterday's final version is ready, the
   campaigns of 7 and 28 days, and the destinations of the creatives that spent. Media is copied separately. */

const ROUND = (NS.ROUND = { running: false, last: null, next: null, timer: 0, progress: null, loaded: false });
const roundEveryMs = () => (ST.settings.roundHours || 3) * 3600000;
// next full hour in São Paulo that is a multiple of N hours
const nextRoundAt = (from = Date.now()) => {
  const n = ST.settings.roundHours || 3;
  const p = new Intl.DateTimeFormat("en-US", { timeZone: SP, hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23" }).formatToParts(new Date(from));
  const g = (t) => Number((p.find((x) => x.type === t) || {}).value || 0);
  const msIntoHour = (g("minute") * 60 + g("second")) * 1000;
  const hoursAhead = n - (g("hour") % n);
  return from - msIntoHour + hoursAhead * 3600000;
};
async function roundLoad() {
  if (ROUND.loaded || !DB.ok) return;
  ROUND.loaded = true;
  const d = await DB.get("round");
  if (d && d.last) ROUND.last = d.last;
}
async function runRound(o = {}) {
  if (ROUND.running && !o.acc) return;
  if (meta.state !== "ready") return;
  const one = !!o.acc;
  if (!one) ROUND.running = true;
  const t0 = Date.now();
  const list = (one ? [o.acc] : ST.accounts.filter((a) => a.active !== false)).filter((a) => readability(a).ok === true);
  const errors = [];
  let calls0 = meta.log.length;
  if (!one) { ROUND.progress = { done: 0, total: list.length, at: t0 }; bus.emit("round"); }
  for (const acc of list) {
    try {
      await readToday(acc, { refresh: true, pri: 0 });
      const today = rangeFor(acc, "today");
      const tr = await NS.loadTreeData(acc, today, { pri: 0, refresh: true });
      if (seriesStale(acc)) await readSeries(acc, { pri: 0 });
      await Promise.all(["7d", "28d"].map((k) => meta.readTree(acc, rangeFor(acc, k), "campaign", { pri: 0, refresh: !!o.force }).catch((e) => errors.push(`${accLabel(acc)}: campanhas ${k}: ${e.message}`))));
      if (tr && tr.ad) await ensureCrInfo(acc, tr.ad.rows.filter((a) => a.spend > 0).map((a) => a.creative_id), { pri: 0 }).catch((e) => errors.push(`${accLabel(acc)}: criativos: ${e.message}`));
      if (tr && tr.err) errors.push(`${accLabel(acc)}: ${tr.err}`);
    } catch (e) {
      errors.push(`${accLabel(acc)}: ${(e && e.message) || "erro"}`);
    }
    if (!one) { ROUND.progress.done++; bus.emit("round"); }
    bus.emit("acc", acc.id);
  }
  const rec = { at: t0, end: Date.now(), accounts: list.length, calls: Math.max(0, meta.log.length - calls0), errors: errors.slice(0, 40), one: one ? accLabel(o.acc) : null };
  if (!one) {
    ROUND.running = false;
    ROUND.progress = null;
    ROUND.last = rec;
    if (DB.ok) DB.write("round", null, { last: rec });
    if (NS.syncLog) NS.syncLog({ kind: "round", ...rec });
    bus.emit("round");
  }
  return rec;
}
NS.runRound = runRound;
function scheduleRound() {
  clearTimeout(ROUND.timer);
  ROUND.next = nextRoundAt();
  ROUND.timer = setTimeout(async () => { if (document.visibilityState === "visible") await runRound(); scheduleRound(); }, Math.max(1000, ROUND.next - Date.now()));
  bus.emit("round");
}
NS.startRounds = async () => {
  await roundLoad();
  scheduleRound();
  if (!ROUND.last || Date.now() - ROUND.last.at > roundEveryMs()) runRound();
};
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && ROUND.loaded && !ROUND.running && ROUND.last && Date.now() - ROUND.last.at > roundEveryMs()) runRound();
});
Object.assign(NS, { nextRoundAt });
