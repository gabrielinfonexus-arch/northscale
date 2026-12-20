/* App state: configured accounts, last reads (kept in the private db so the screen opens with
   the last numbers at once), UI state (restored on reload), periods and the refresh scheduler. */

// Defaults of the decisions Gabriel still has to confirm (briefing 19/12): all editable in Targets > Configurações.
const DEFAULT_SETTINGS = { thresholdPct: 2, todayStaleMin: 60, smallSampleResults: 3, smallSampleSpendX: 1, newShareMin: 20, finalLagHours: 3, smallLpv: 100, smallConv: 5, smallSharePct: 3, bestPageSharePct: 3, bestPageMinConv: 10, provenMinImpr: 1000, provenMinConv: 10, roasSource: "calc", attrExpected: "1d_view_7d_click", showVerdicts: false, roundHours: 3, aiEnabled: false };
const ST = (NS.ST = {
  accounts: [],
  byId: {},
  clients: [],
  health: {},
  healthAt: null,
  healthErr: null,
  today: {},
  series: {},
  ranges: {},
  trees: {},
  busy: {},
  settings: { ...DEFAULT_SETTINGS },
  loaded: { accounts: false, reads: false },
  ui: ls.get("ns.ui.v1", null) || {},
});
const UI_DEFAULT = { view: "visao-geral", accId: null, period: "7d", cmp: "prev", custom: null, cmpCustom: null, gran: "day", ov: { q: "", client: "all", sort: "orig", filter: null }, tree: {}, scroll: {}, data: {}, targets: {}, theme: "auto" };
for (const [k, v] of Object.entries(UI_DEFAULT)) if (ST.ui[k] === undefined) ST.ui[k] = JSON.parse(JSON.stringify(v));

const saveUiRemote = debounce(() => DB.write("uistate", null, { ui: ST.ui, at: Date.now() }), 5000);
const saveUi = () => {
  ls.set("ns.ui.v1", ST.ui);
  saveUiRemote();
};

// ---------- accounts ----------
const accLabel = (a) => a.display || a.metaName || a.id;
// Access mode per account: "rw" (default) or "ro" (view only). Read-only accounts read metrics like any other,
// but nothing is created, built or published for them.
NS.isReadOnly = (accOrId) => { const a = typeof accOrId === "string" ? ST.byId[accOrId] : accOrId; return !!a && a.access === "ro"; };
const accSlug = (a) => {
  const s = slug(accLabel(a));
  const clash = ST.accounts.some((b) => b.id !== a.id && slug(accLabel(b)) === s);
  return clash ? `${s}-${a.id.slice(-4)}` : s;
};
const accByHash = (hash) => { const base = String(hash || "").split("--")[0]; return ST.accounts.find((a) => "conta-" + accSlug(a) === base) || null; };
const setAccounts = (list) => {
  ST.accounts = (list || []).filter((a) => a && a.id && a.active !== false).sort(by((a) => a.order ?? 999)).map((a) => ({ type: "leadgen", currency: "USD", targets: {}, ...a }));
  ST.allAccounts = (list || []).filter((a) => a && a.id);
  ST.byId = Object.fromEntries(ST.allAccounts.map((a) => [a.id, a]));
  ST.loaded.accounts = true;
  bus.emit("accounts");
};
const tzOf = (acc) => acc.timezone || ST.today[acc.id]?.tz || null;
// A closed day is shown only in its final version: read after the day closes in the account's time zone plus
// a few hours of consolidation (default 3). lastFinal = the last day with a final version; windows end there.
const hoursIntoDay = (tz) => {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(new Date());
  const g = (t) => Number((p.find((x) => x.type === t) || {}).value || 0);
  return g("hour") + g("minute") / 60;
};
const lastFinal = (acc) => {
  const tz = tzOf(acc) || SP;
  const y = yesterdayIn(tz);
  return hoursIntoDay(tz) >= (ST.settings.finalLagHours ?? 3) ? y : addDays(y, -1);
};
const finalAt = (acc) => `${String(ST.settings.finalLagHours ?? 3).padStart(2, "0")}:00`;
const yday = lastFinal; // every "complete days up to" window ends at the last final day
const healthOf = (acc) => ST.health[acc.id] || null;
const readability = (acc) => {
  const hl = healthOf(acc);
  if (!ST.healthAt) return { ok: null, why: "Conferindo o acesso do Meta" };
  if (!hl) return { ok: false, why: "A conta não aparece no acesso do Meta desta conta do Claude" };
  if (hl.is_ads_mcp_enabled === false) return { ok: false, why: `Ads MCP ainda não liberado para esta conta (rollout do Meta): "${hl.is_ads_mcp_disabled_reason || "sem motivo informado"}"` };
  if (hl.is_queryable === false) return { ok: false, why: `${hl.account_status || "Conta"}: ${hl.not_queryable_reason || "sem motivo informado pelo Meta"}` };
  return { ok: true, why: null };
};

// ---------- periods ----------
const PERIODS = [
  { k: "today", label: "Hoje", short: "Hoje" },
  { k: "yesterday", label: "Ontem", short: "Ontem", days: 1 },
  { k: "7d", label: "Últimos 7 dias", short: "7 dias", days: 7 },
  { k: "14d", label: "Últimos 14 dias", short: "14 dias", days: 14 },
  { k: "28d", label: "Últimos 28 dias", short: "28 dias", days: 28 },
  { k: "45d", label: "Últimos 45 dias", short: "45 dias", days: 45 },
  { k: "60d", label: "Últimos 60 dias", short: "60 dias", days: 60 },
  { k: "90d", label: "Últimos 90 dias", short: "90 dias", days: 90 },
];
const SERIES_DAYS = 180; // 90 days + room to compare 90 against the 90 before
const rangeFor = (acc, key = ST.ui.period, custom = ST.ui.custom) => {
  const y = lastFinal(acc);
  const tz = tzOf(acc) || SP;
  if (key === "today") { const t = todayIn(tz); return { key, label: "Hoje", since: t, until: t, preset: "today", partial: true }; }
  if (key === "yesterday") { const yy = yesterdayIn(tz); return { key, label: "Ontem", since: yy, until: yy, pending: yy > y }; }
  if (key === "custom" && custom && custom.since && custom.until) {
    const until = custom.until > y ? y : custom.until;
    return { key, label: `${fmtD(custom.since)} a ${fmtD(until)}`, since: custom.since, until, clamped: until !== custom.until, pending: custom.since > until };
  }
  const p = PERIODS.find((x) => x.k === key) || PERIODS[2];
  return { key: p.k, label: p.label, since: addDays(y, -(p.days - 1)), until: y };
};
const shiftYear = (s, n) => {
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y + n, m - 1, Math.min(d, 28)));
  const last = new Date(Date.UTC(y + n, m, 0)).getUTCDate();
  dt.setUTCDate(Math.min(d, last));
  return tYmd(dt.getTime());
};
const cmpRangeFor = (acc, r, mode = ST.ui.cmp, custom = ST.ui.cmpCustom) => {
  if (!r || mode === "none" || r.pending) return null;
  // Today (partial) compares with yesterday complete, only once yesterday is final.
  if (r.preset === "today") { const yy = rangeFor(acc, "yesterday"); return yy.pending ? null : { key: "yday", label: "Ontem completo", since: yy.since, until: yy.until }; }
  const len = daysBetween(r.since, r.until) + 1;
  if (mode === "yoy") return { key: "yoy", label: "Mesmo período do ano passado", since: shiftYear(r.since, -1), until: shiftYear(r.until, -1) };
  if (mode === "custom" && custom && custom.since && custom.until) return { key: "cmpc", label: `${fmtD(custom.since)} a ${fmtD(custom.until)}`, since: custom.since, until: custom.until };
  const until = addDays(r.since, -1);
  return { key: "prev", label: "Período anterior", since: addDays(until, -(len - 1)), until };
};
const rangeKey = (r) => (r.preset ? r.preset : `${r.since}_${r.until}`);

// ---------- totals ----------
const seriesCovers = (ser, r) => ser && ser.rows && ser.rows.length && ser.since <= r.since && ser.through >= r.until;
const daysIn = (acc, since, until) => {
  const ser = ST.series[acc.id];
  if (!ser) return [];
  return seriesDays(ser).filter((d) => d.date >= since && d.date <= until);
};
// Totals of a range for an account: series for complete days, today snapshot, or a range read.
const totalsFor = (acc, r) => {
  if (!r || r.pending) return null;
  if (r.preset === "today") {
    const td = ST.today[acc.id];
    if (!td || td.date !== r.since) return null;
    return { t: td.row, src: "today", storedAt: td.storedAt };
  }
  const ser = ST.series[acc.id];
  if (seriesCovers(ser, r)) {
    const t = sumRows(daysIn(acc, r.since, r.until));
    const rr = ST.ranges[acc.id + "|" + rangeKey(r)];
    if (rr) for (const k of ["reach", "frequency", "cpp", "uniqueLinkClicks", "webRoas", "outboundClicks", "postEngagement", "mediaViews"]) if (rr.row[k] !== undefined) t[k] = rr.row[k];
    return { t, src: ser.source === "csv" ? "csv" : "series", storedAt: ser.fetchedAt };
  }
  const rr = ST.ranges[acc.id + "|" + rangeKey(r)];
  return rr ? { t: rr.row, src: "range", storedAt: rr.storedAt } : null;
};
const win = (acc, days) => {
  const ser = ST.series[acc.id];
  const y = lastFinal(acc);
  const r = { since: addDays(y, -(days - 1)), until: y };
  if (!seriesCovers(ser, r)) return null;
  return sumRows(daysIn(acc, r.since, r.until));
};
const statusOf = (acc) => {
  const rd = readability(acc);
  const ser = ST.series[acc.id];
  const csv = ser && ser.source === "csv";
  if (rd.ok === false && !csv) return { ...statusFor(acc, null, { unreadable: rd.why }), unreadable: true };
  const w7 = win(acc, 7);
  if (csv && !w7) return { cls: "gray", label: "CSV desatualizado", reason: `O CSV importado não cobre os 7 dias até ${fmtD(yday(acc))}. ${rd.why || ""}`.trim(), rule: "csv" };
  const s = statusFor(acc, w7);
  if (csv) s.reason += ` (fonte: CSV manual de ${fmtWhen(ser.fetchedAt)})`;
  return s;
};

// ---------- reads + scheduler ----------
const mark = (id, what, on) => {
  const s = (ST.busy[id] ||= new Set());
  on ? s.add(what) : s.delete(what);
  bus.emit("busy", id);
};
const isBusy = (id, what) => !!ST.busy[id] && (what ? ST.busy[id].has(what) : ST.busy[id].size > 0);

async function loadSavedReads() {
  if (!DB.ok) { ST.loaded.reads = true; return; }
  try {
    const [series, today, health, settings, ui] = await Promise.all([DB.getAll("series"), DB.getAll("today"), DB.get("health"), DB.get("settings"), DB.get("uistate")]);
    for (const s of series) ST.series[s.id] = s;
    for (const t of today) ST.today[t.id] = t;
    if (health && health.accounts) { ST.health = health.accounts; ST.healthAt = health.at || null; ST.healthSaved = true; }
    if (settings) ST.settings = { ...DEFAULT_SETTINGS, ...settings, id: undefined };
    if (ui && ui.ui && !ls.get("ns.ui.v1", null)) { Object.assign(ST.ui, ui.ui); }
  } catch (e) {
    console.error("saved reads", e);
  }
  ST.loaded.reads = true;
  bus.emit("reads");
}

async function refreshHealth(o = {}) {
  if (meta.state === "none") return;
  try {
    const list = await meta.listAccounts(o);
    const map = {};
    for (const a of list) map[String(a.ad_account_id)] = a;
    const changed = JSON.stringify(Object.keys(map).sort().map((k) => [k, map[k].is_ads_mcp_enabled, map[k].is_queryable, map[k].account_status, map[k].has_payment_method])) !== JSON.stringify(Object.keys(ST.health).sort().map((k) => [k, ST.health[k].is_ads_mcp_enabled, ST.health[k].is_queryable, ST.health[k].account_status, ST.health[k].has_payment_method]));
    ST.allMeta = list;
    ST.health = map;
    ST.healthAt = Date.now();
    ST.healthErr = null;
    if (changed || !ST.healthSaved) { DB.write("health", null, { at: ST.healthAt, accounts: map }); ST.healthSaved = true; }
  } catch (e) {
    ST.healthErr = e.message || String(e);
  }
  bus.emit("health");
}

async function readToday(acc, o = {}) {
  if (readability(acc).ok !== true) return;
  mark(acc.id, "today", true);
  try {
    const { row, storedAt } = await meta.readToday(acc, o);
    const tz = row.timezone_name || tzOf(acc);
    const date = todayIn(tz || SP);
    const slim = {};
    for (const [k, v] of Object.entries(row)) if (k !== "_raw" && v !== undefined) slim[k] = v;
    ST.today[acc.id] = { date, tz, row: slim, storedAt, source: "meta" };
    DB.write("today", acc.id, ST.today[acc.id]);
    if (tz && acc.timezone !== tz) { acc.timezone = tz; DB.write("accounts", acc.id, { timezone: tz }, "update"); }
  } catch (e) {
    ST.today[acc.id] = { ...(ST.today[acc.id] || {}), err: e.message, errAt: Date.now() };
  } finally {
    mark(acc.id, "today", false);
    bus.emit("acc", acc.id);
  }
}
async function readSeries(acc, o = {}) {
  if (readability(acc).ok !== true) return;
  if (!tzOf(acc)) await readToday(acc, o);
  const until = lastFinal(acc);
  const since = addDays(until, -(SERIES_DAYS - 1));
  mark(acc.id, "series", true);
  try {
    const rows = await meta.readSeries(acc, since, until, o);
    const doc = { since, through: until, rows, fetchedAt: Date.now(), tz: tzOf(acc), currency: acc.currency, source: "meta", mode: acc.resultEvent?.mode || "default", final: true };
    ST.series[acc.id] = doc;
    DB.write("series", acc.id, doc);
  } catch (e) {
    ST.series[acc.id] = ST.series[acc.id] ? { ...ST.series[acc.id], err: e.message, errAt: Date.now() } : { err: e.message, errAt: Date.now() };
  } finally {
    mark(acc.id, "series", false);
    bus.emit("acc", acc.id);
  }
}
async function readRange(acc, r, o = {}) {
  if (readability(acc).ok !== true) return;
  if (r.pending || (!r.preset && r.until > lastFinal(acc))) return; // a closed day is read only in its final version
  const key = acc.id + "|" + rangeKey(r);
  mark(acc.id, "range:" + rangeKey(r), true);
  try {
    const { row, storedAt } = await meta.readRange(acc, r, o);
    const slim = {};
    for (const [k, v] of Object.entries(row)) if (k !== "_raw" && v !== undefined) slim[k] = v;
    ST.ranges[key] = { row: slim, storedAt };
  } catch (e) {
    ST.ranges[key] = { row: {}, err: e.message, storedAt: null };
  } finally {
    mark(acc.id, "range:" + rangeKey(r), false);
    bus.emit("acc", acc.id);
  }
}
const seriesStale = (acc) => {
  const s = ST.series[acc.id];
  if (s && s.source === "csv") return false;
  if (!s || !s.rows) return true;
  if ((s.mode || "default") !== (acc.resultEvent?.mode || "default")) return true;
  if (!s.final) return true; // read before the final-version rule: may hold a partial closed day
  return s.through < lastFinal(acc);
};
// A recent closed period opened on another day is read again in the background (late attribution).
const readOnOtherDay = (acc, ts) => !!ts && dayIn(ts, tzOf(acc) || SP) !== todayIn(tzOf(acc) || SP);
const todayStale = (acc) => {
  const t = ST.today[acc.id];
  if (!t || !t.row || t.date !== todayIn(tzOf(acc) || SP)) return true;
  return Date.now() - (t.storedAt || 0) > ST.settings.todayStaleMin * 60000;
};
// Background refresh: only what expired; the screen keeps the previous numbers meanwhile.
async function refreshExpired(o = {}) {
  if (meta.state !== "ready" && meta.state !== "auth") return;
  const first = ST.ui.accId;
  const list = ST.accounts.slice().sort((a, b) => (a.id === first ? -1 : b.id === first ? 1 : 0));
  const jobs = [];
  for (const acc of list) {
    if (readability(acc).ok !== true) continue;
    if (o.forceToday || todayStale(acc)) jobs.push(readToday(acc, { refresh: !!o.forceToday, pri: acc.id === first ? 1 : 0 }));
    if (seriesStale(acc)) jobs.push(readSeries(acc, { pri: acc.id === first ? 1 : 0 }));
  }
  await Promise.allSettled(jobs);
  bus.emit("refreshed");
}
// Force one account: today, series and the range rows of the current screen.
async function forceAccount(acc) {
  await readToday(acc, { refresh: true, pri: 1 });
  await readSeries(acc, { refresh: true, pri: 1 });
  for (const k of Object.keys(ST.ranges)) if (k.startsWith(acc.id + "|")) delete ST.ranges[k];
  for (const k of Object.keys(ST.trees)) if (k.startsWith(acc.id + "|")) delete ST.trees[k];
  bus.emit("acc", acc.id);
}

Object.assign(NS, { ST, saveUi, accLabel, accSlug, accByHash, setAccounts, tzOf, yday, lastFinal, finalAt, hoursIntoDay, readOnOtherDay, readability, PERIODS, rangeFor, cmpRangeFor, rangeKey, totalsFor, daysIn, win, statusOf, readToday, readSeries, readRange, refreshExpired, refreshHealth, forceAccount, loadSavedReads, isBusy, mark, SERIES_DAYS, DEFAULT_SETTINGS });
