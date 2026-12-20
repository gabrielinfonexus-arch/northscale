/* Connector layer. Every platform implements the same reads:
   listAccounts, readToday, readSeries, readRange, readTree, readStructure, readCreatives, readVideos,
   readBreakdown, health. Meta is the first; Google Ads, Shopify and Northbeam plug in later.
   READ ONLY: this file never calls a Meta tool that creates, changes or deletes anything. */

const META_SERVER = "Facebook MCP - Meta Ads";
const META_REQ = "pegando as campanhas, ad sets e anúncios direto do meta";
const READ_TOOLS = ["ads_get_ad_accounts", "ads_get_ad_entities", "ads_get_creatives", "ads_get_ad_videos", "ads_get_ad_images", "ads_get_field_context", "ads_get_ad_account_pages", "ads_get_ig_accounts"];

const ATTR_SENT = ["default"];
const ATTR_PT = { "1d_click": "1 dia clique", "7d_click": "7 dias clique", "28d_click": "28 dias clique", "1d_view_1d_click": "1 dia clique ou 1 dia visualização", "1d_view_7d_click": "7 dias clique ou 1 dia visualização", "7d_view_7d_click": "7 dias clique ou 7 dias visualização", "1d_view_28d_click": "28 dias clique ou 1 dia visualização", "7d_view_28d_click": "28 dias clique ou 7 dias visualização", "28d_view_28d_click": "28 dias clique ou 28 dias visualização", "1d_click_1d_ev": "1 dia clique ou 1 dia visualização engajada", "1d_view_1d_click_1d_ev": "1 dia clique, 1 dia visualização ou 1 dia visualização engajada", "7d_click_1d_ev": "7 dias clique ou 1 dia visualização engajada", "1d_view_7d_click_1d_ev": "7 dias clique, 1 dia visualização ou 1 dia visualização engajada", multiple: "vários (os ad sets não concordam)", na: "sem janela", custom: "personalizada", skan: "SKAdNetwork", incrementality: "incremental" };
const attrPt = (v) => (v ? ATTR_PT[v] || v : "-");
// Which tree read mode worked last per account and level (sorted / active / unsorted), kept in the private db.
const readModes = (NS.readModes = {
  map: {},
  loaded: false,
  async load() { if (this.loaded || !DB.ok) return; this.loaded = true; const d = await DB.get("readmodes"); if (d && d.map) this.map = { ...d.map, ...this.map }; },
  get(acc, level) { return this.map[acc + "|" + level] || null; },
  set(acc, level, mode) { const k = acc + "|" + level; const prev = this.map[k]; if (prev && prev.mode === mode && Date.now() - prev.at < 3600000) return; this.map[k] = { mode, at: Date.now() }; this.save(); },
  save: debounce(function () { if (DB.ok) DB.write("readmodes", null, { map: readModes.map, at: Date.now() }); }, 3000),
});
const F = {
  ecomRow: ["amount_spent", "impressions", "reach", "frequency", "cpp", "clicks", "ctr", "cpc", "cpm", "link_click", "cost_per_link_click", "unique_link_click", "unique_link_clicks_ctr", "outbound_clicks", "outbound_clicks_ctr", "website_ctr", "omni_landing_page_view", "omni_view_content", "omni_add_to_cart", "cost_per_omni_add_to_cart", "omni_initiated_checkout", "cost_per_omni_initiated_checkout", "omni_purchase", "omni_purchase_values", "purchase_roas", "website_purchase_roas", "lead", "media_views", "post_engagement", "page_engagement", "post_reaction", "comment", "post_save", "like"],
  leadRow: ["amount_spent", "impressions", "reach", "frequency", "cpp", "clicks", "ctr", "cpc", "cpm", "link_click", "cost_per_link_click", "unique_link_click", "website_ctr", "outbound_clicks", "omni_landing_page_view", "lead", "post_engagement", "media_views"],
  series: ["amount_spent", "impressions", "clicks", "link_click", "omni_landing_page_view", "omni_view_content", "omni_add_to_cart", "omni_initiated_checkout", "omni_purchase", "omni_purchase_values", "lead"],
  video: ["video_play_actions", "cost_per_video_view", "cost_per_thruplay", "video_avg_time_watched_actions", "video_continuous_2_sec_watched_actions", "video_p25_watched_actions", "video_p50_watched_actions", "video_p75_watched_actions", "video_p95_watched_actions", "video_p100_watched_actions", "video_thruplay_watched_actions"],
  resultsF: ["results", "result_values", "result_roas", "cost_per_result"],
  creative: ["id", "name", "object_type", "body", "title", "description", "link_url", "url_tags", "call_to_action_type", "asset_feed_spec", "object_story_spec", "effective_object_story_id", "page_id", "instagram_user_id", "thumbnail_url", "image_url", "video_id", "partnership_ad_format", "facebook_branded_content", "instagram_branded_content", "product_set_id"],
};
const treeFields = (acc, level) => {
  const ecom = acc.type === "ecommerce";
  const base = level === "ad"
    ? (ecom ? ["amount_spent", "impressions", "reach", "frequency", "cpm", "clicks", "ctr", "link_click", "cost_per_link_click", "website_ctr", "unique_link_click", "unique_link_clicks_ctr", "outbound_clicks", "outbound_clicks_ctr", "omni_landing_page_view", "omni_view_content", "omni_add_to_cart", "cost_per_omni_add_to_cart", "omni_initiated_checkout", "cost_per_omni_initiated_checkout", "omni_purchase", "omni_purchase_values", "purchase_roas", "post_engagement", "post_reaction", "comment", "post_save"] : ["amount_spent", "impressions", "reach", "frequency", "cpm", "clicks", "ctr", "link_click", "cost_per_link_click", "website_ctr", "unique_link_click", "outbound_clicks", "omni_landing_page_view", "lead", "post_engagement"])
    : (ecom ? F.ecomRow : F.leadRow);
  const ids = { campaign: ["id", "name", "effective_status", "objective", "daily_budget", "lifetime_budget", "attribution_setting", "post_shares"], adset: ["id", "name", "campaign_id", "effective_status", "daily_budget", "lifetime_budget", "daily_min_spend_target", "attribution_setting", "post_shares"], ad: ["id", "name", "campaign_id", "adset_id", "creative_id", "effective_status", "attribution_setting"] }[level];
  return uniq([...ids, ...base, ...F.resultsF, ...(level === "ad" ? F.video : [])]);
};

const MAP = { amount_spent: "spend", impressions: "impressions", reach: "reach", frequency: "frequency", cpp: "cpp", clicks: "clicks", ctr: "metaCtr", cpc: "metaCpc", cpm: "metaCpm", link_click: "linkClicks", cost_per_link_click: "metaCpcLink", unique_link_click: "uniqueLinkClicks", unique_link_clicks_ctr: "uniqueCtr", outbound_clicks: "outboundClicks", outbound_clicks_ctr: "outboundCtr", website_ctr: "metaCtrLink", omni_landing_page_view: "lpv", omni_view_content: "viewContent", omni_add_to_cart: "atc", cost_per_omni_add_to_cart: "metaCostAtc", omni_initiated_checkout: "ic", cost_per_omni_initiated_checkout: "metaCostIc", omni_purchase: "purchases", omni_purchase_values: "purchaseValue", purchase_roas: "metaRoas", website_purchase_roas: "webRoas", lead: "leads", media_views: "mediaViews", post_engagement: "postEngagement", page_engagement: "pageEngagement", post_reaction: "postReactions", comment: "comments", post_save: "postSaves", like: "likes", video_play_actions: "videoPlays", video_thruplay_watched_actions: "thruplays", video_p25_watched_actions: "p25", video_p50_watched_actions: "p50", video_p75_watched_actions: "p75", video_p95_watched_actions: "p95", video_p100_watched_actions: "p100", video_avg_time_watched_actions: "avgWatch", video_continuous_2_sec_watched_actions: "cont2s", cost_per_thruplay: "costThruplay", cost_per_video_view: "metaCp3s", "3_second_video_plays": "plays3s", post_shares: "postShares", daily_budget: "dailyBudget", lifetime_budget: "lifetimeBudget", daily_min_spend_target: "minSpend", result_roas: "resultRoas" };
// Counters that, when requested and empty, mean "no events" (0). Video counters stay empty ("-").
const ZERO = new Set(["spend", "impressions", "clicks", "linkClicks", "lpv", "viewContent", "atc", "ic", "purchases", "purchaseValue", "leads", "outboundClicks", "postEngagement", "mediaViews"]);

function parseRow(r, requested) {
  const o = { _raw: r };
  for (const [k, v] of Object.entries(r)) {
    const key = MAP[k];
    if (key) o[key] = num(v);
  }
  if (requested) for (const f of requested) { const key = MAP[f]; if (key && ZERO.has(key) && (o[key] === null || o[key] === undefined)) o[key] = 0; }
  // Ad level has no 3-second plays field: derive it from the cost per 3-second play (rounded to cents by Meta, so approximate).
  if (!isNum(o.plays3s) && isNum(o.metaCp3s) && o.metaCp3s > 0 && isNum(o.spend) && o.spend > 0) { o.plays3s = Math.round(o.spend / o.metaCp3s); o.plays3sDerived = true; }
  if (r.results && typeof r.results === "object") {
    o.resultIndicator = r.results.indicator || null;
    const vals = Array.isArray(r.results.values) ? r.results.values : null;
    const dv = vals ? vals.find((x) => (x.attribution_windows || []).includes("default")) || vals[0] : null;
    o.results = dv ? num(dv.value) : null;
  }
  if (r.cost_per_result && typeof r.cost_per_result === "object") {
    o.metaCpr = num(r.cost_per_result.value);
    o.metaCprType = r.cost_per_result.conversion_type || (/\((.*)\)/.exec(String(r.cost_per_result.value || ""))?.[1] ?? null);
  }
  if (r.result_values && typeof r.result_values === "object") o.resultValue = num(r.result_values.value);
  for (const k of ["id", "name", "campaign_id", "adset_id", "creative_id", "effective_status", "objective", "attribution_setting", "timezone_name", "date_start", "date_stop", "delivery"]) if (r[k] !== undefined && r[k] !== null) o[k] = String(r[k]);
  return o;
}

const parsePayload = (res) => {
  let p = res && res.payload !== undefined ? res.payload : res;
  if (typeof p === "string") { try { p = jparse(p); } catch { /* keep text */ } }
  return p;
};
const entitiesOf = (p) => {
  let e = p && p.ad_entities;
  if (typeof e === "string") { try { e = jparse(e); } catch { e = []; } }
  return Array.isArray(e) ? e : [];
};
const RATE_RX = /rate.?limit|too many|throttl|request limit|reached.*limit|user request limit|#17\b|#4\b|#32\b|#613\b|80004|80000|call volume/i;
const AUTH_CODES = new Set(["needs_reauth", "server_not_connected", "selection_required", "not_in_manifest", "blocked_by_policy", "approval_required", "not_granted", "capability_disabled", "capability_removed", "held_export", "consent_required"]);
const ERR_PT = {
  needs_reauth: "O conector do Meta precisa ser reconectado (claude.ai > Configurações > Conectores).",
  server_not_connected: "O conector \"Facebook MCP - Meta Ads\" não está conectado nesta conta do Claude (claude.ai > Configurações > Conectores).",
  selection_required: "Há mais de um conector do Meta com esse nome. Escolha qual usar no aviso do Claude.",
  not_in_manifest: "O acesso ao Meta não foi permitido para esta página. Abra o menu de permissões do artifact e permita o conector do Meta.",
  blocked_by_policy: "Esta ferramenta do Meta não está disponível para esta página.",
  approval_required: "O Claude precisa da sua aprovação para ler o Meta. Clique em Conectar o Meta.",
  not_granted: "Esta visualização não tem acesso a conectores.",
  capability_disabled: "Esta visualização não tem acesso a conectores.",
  held_export: "Nenhum conector pode rodar nesta cópia da página.",
  server_unavailable: "O Meta não respondeu a tempo.",
  response_too_large: "A resposta do Meta veio grande demais para a página.",
  upstream_error: "Falha de comunicação com o Meta.",
};

const meta = (NS.meta = {
  mcp: null,
  state: "starting", // starting | ready | none | auth
  authMsg: null,
  cid: rid(20),
  queue: [],
  running: 0,
  max: 3,
  log: [],
  lastErr: {}, // accId -> {at, msg}
  waitingRate: 0,
  async init() {
    try {
      this.mcp = await capUse("mcp");
    } catch {
      this.mcp = null;
    }
    this.state = this.mcp ? "ready" : "none";
    return !!this.mcp;
  },
  base(extra) {
    return { client_conversation_id: this.cid, advertiser_job: "report_measure_or_look_up", advertiser_request: META_REQ, scheduled_task_run: false, ...extra };
  },
  // Queue: at most 3 calls at once; "hi" priority jumps the line (what is on screen first).
  call(tool, input, o = {}) {
    if (!READ_TOOLS.includes(tool)) return Promise.reject({ kind: "blocked", message: "Ferramenta fora da lista de leitura" });
    return new Promise((resolve, reject) => {
      const job = { tool, input, o, resolve, reject, pri: o.pri || 0, at: Date.now() };
      if (o.pri) this.queue.unshift(job); else this.queue.push(job);
      this.pump();
    });
  },
  pump() {
    while (this.running < this.max && this.queue.length) {
      const job = this.queue.shift();
      this.running++;
      this.exec(job).finally(() => { this.running--; this.pump(); bus.emit("meta:queue"); });
    }
    bus.emit("meta:queue");
  },
  async exec(job, attempt = 0) {
    const t0 = Date.now();
    const entry = { at: t0, tool: job.tool, acc: job.o.acc || null, what: job.o.what || "", ok: false, cached: false };
    try {
      if (!this.mcp) throw { code: "not_granted", message: "mcp indisponível" };
      const opts = {};
      if (job.o.cache) opts.cache = job.o.cache;
      const res = await this.mcp.callTool(META_SERVER, job.tool, job.input, opts);
      const p = parsePayload(res);
      if (p && typeof p === "object" && typeof p.client_conversation_id === "string" && /^[A-Za-z0-9]{20}$/.test(p.client_conversation_id)) this.cid = p.client_conversation_id;
      entry.ok = true;
      entry.cached = !!res.cache;
      entry.storedAt = res.cache ? res.cache.storedAt : Date.now();
      if (this.state === "auth") { this.state = "ready"; this.authMsg = null; bus.emit("meta:state"); }
      if (job.o.acc) delete this.lastErr[job.o.acc];
      job.resolve({ payload: p, storedAt: entry.storedAt, cached: entry.cached });
    } catch (e) {
      const code = e && e.code;
      const msg = String((e && e.message) || "erro");
      entry.err = code || "erro";
      entry.msg = msg.slice(0, 300);
      if (AUTH_CODES.has(code)) {
        this.state = "auth";
        this.authMsg = ERR_PT[code] || msg;
        bus.emit("meta:state");
        job.reject({ kind: "auth", code, message: this.authMsg });
      } else if (attempt === 0 && (code === "rate_limited" || (code === "tool_error" && RATE_RX.test(msg)))) {
        entry.msg = "limite de chamadas do Meta: nova tentativa em 60 s";
        this.waitingRate++;
        bus.emit("meta:queue");
        await sleep(60000);
        this.waitingRate--;
        this.log.push(entry);
        return this.exec(job, 1);
      } else if (attempt === 0 && e && e.retryable) {
        await sleep(Math.max(e.retryAfterMs || 0, 1500 + Math.random() * 2500));
        this.log.push(entry);
        return this.exec(job, 1);
      } else {
        const friendly = code === "tool_error" ? `O Meta recusou a leitura: ${msg.slice(0, 220)}` : ERR_PT[code] || msg;
        if (job.o.acc) this.lastErr[job.o.acc] = { at: Date.now(), msg: friendly, what: job.o.what };
        job.reject({ kind: code === "response_too_large" ? "too_large" : RATE_RX.test(msg) ? "rate" : "tool", code, message: friendly });
      }
    } finally {
      entry.end = Date.now();
      entry.ms = entry.end - t0;
      if (!this.log.includes(entry)) this.log.push(entry);
      if (this.log.length > 400) this.log.splice(0, this.log.length - 400);
      bus.emit("meta:log", entry);
    }
  },
  // ---- reads ----
  async listAccounts(o = {}) {
    const all = [];
    let cursor;
    for (let page = 0; page < 6; page++) {
      const input = this.base({ limit: 200 });
      if (cursor) input.cursor = cursor;
      const { payload } = await this.call("ads_get_ad_accounts", input, { what: "contas", pri: 1, cache: o.refresh ? { refresh: true, staleTime: 600000, gcTime: 86400000 } : { staleTime: 600000, gcTime: 86400000 } });
      for (const a of payload.ad_accounts || []) all.push(a);
      cursor = payload.next_cursor;
      if (!cursor) break;
    }
    return all;
  },
  // Every insights read names its attribution window: "default" = the ad set's own setting, which Meta applies to
  // every metric (an extra window would only add entries to results and cost_per_result).
  async entities(acc, args, o = {}) {
    const input = this.base({ ad_account_id: acc.id, reporting_purpose: ["metric_lookup"], include_additional_context: false, action_attribution_windows: ATTR_SENT, ...args });
    const rows = [];
    let cursor = null, pages = 0;
    const maxPages = o.maxPages ?? 1;
    do {
      const inp = cursor ? { ...input, cursor } : input;
      const { payload, storedAt, cached } = await this.call("ads_get_ad_entities", inp, { acc: acc.id, what: o.what, pri: o.pri, cache: o.cache });
      for (const r of entitiesOf(payload)) rows.push(parseRow(r, args.fields));
      cursor = payload && payload.pagination && payload.pagination.next_cursor;
      pages++;
      o.storedAt = Math.min(o.storedAt || storedAt, storedAt);
      o.cached = cached;
      if (cursor && o.deadline && Date.now() > o.deadline) { o.cutByTime = true; break; }
    } while (cursor && pages < maxPages);
    return { rows, more: !!cursor, cutByTime: !!o.cutByTime, pages, storedAt: o.storedAt };
  },
  cacheFor(ms, refresh) { return refresh ? { refresh: true, staleTime: ms, gcTime: Math.max(ms, 86400000) } : { staleTime: ms, gcTime: Math.max(ms, 86400000) }; },
  async readToday(acc, o = {}) {
    const fields = uniq(["name", "timezone_name", ...(acc.type === "ecommerce" ? F.ecomRow : F.leadRow), "3_second_video_plays", "post_shares"]);
    const r = await this.entities(acc, { level: "ad_account", date_preset: "today", fields }, { what: "hoje", pri: o.pri, cache: this.cacheFor(o.staleMs ?? 15 * 60000, o.refresh) });
    const row = r.rows[0] || parseRow({}, fields);
    if (acc.resultEvent?.mode === "campaign_results") {
      const c = await this.entities(acc, { level: "campaign", date_preset: "today", fields: ["id", "amount_spent", "results"], filtering: [{ field: "amount_spent", operator: "GREATER_THAN", value: ["0"] }], limit: 200 }, { what: "hoje (resultados por campanha)", pri: o.pri, cache: this.cacheFor(o.staleMs ?? 15 * 60000, o.refresh) });
      row.results = sumResults(c.rows, acc.resultEvent.indicator);
    }
    return { row, storedAt: r.storedAt };
  },
  // Daily series (complete days) for [since, until]: one compact row per day, missing days = 0.
  async readSeries(acc, since, until, o = {}) {
    const tr = JSON.stringify({ since, until });
    let days = {};
    if (acc.resultEvent?.mode === "campaign_results") {
      const r = await this.entities(acc, { level: "campaign", time_range: tr, time_increment: "1", fields: ["id", ...F.series, "results"], filtering: [{ field: "amount_spent", operator: "GREATER_THAN", value: ["0"] }], limit: 5000 }, { what: "série diária (por campanha)", pri: o.pri, maxPages: 3, cache: this.cacheFor(o.staleMs ?? 6 * 3600000, o.refresh) });
      for (const row of r.rows) {
        const d = row.date_start;
        if (!d) continue;
        const day = (days[d] ||= { date: d });
        for (const k of SERIES_KEYS) if (k !== "results") day[k] = (day[k] || 0) + (row[k] || 0);
        if (!acc.resultEvent.indicator || row.resultIndicator === acc.resultEvent.indicator) day.results = (day.results || 0) + (row.results || 0);
      }
      o.more = r.more;
    } else {
      const r = await this.entities(acc, { level: "ad_account", time_range: tr, time_increment: "1", fields: F.series, limit: 400 }, { what: "série diária", pri: o.pri, maxPages: 3, cache: this.cacheFor(o.staleMs ?? 6 * 3600000, o.refresh) });
      for (const row of r.rows) if (row.date_start) days[row.date_start] = row;
      o.more = r.more;
    }
    const out = [];
    for (let d = since; d <= until; d = addDays(d, 1)) {
      const row = days[d];
      out.push([d, ...SERIES_KEYS.map((k) => (row && isNum(row[k]) ? Math.round(row[k] * 100) / 100 : 0))]);
    }
    return out;
  },
  async readRange(acc, range, o = {}) {
    const fields = uniq(["name", ...(acc.type === "ecommerce" ? F.ecomRow : F.leadRow), "3_second_video_plays", "post_shares"]);
    const args = { level: "ad_account", fields };
    if (range.preset) args.date_preset = range.preset; else args.time_range = JSON.stringify({ since: range.since, until: range.until });
    const r = await this.entities(acc, args, { what: `período ${range.label || ""}`.trim(), pri: o.pri, cache: this.cacheFor(o.staleMs ?? (range.preset === "today" ? 15 * 60000 : 24 * 3600000), o.refresh) });
    const row = r.rows[0] || parseRow({}, fields);
    if (acc.resultEvent?.mode === "campaign_results") {
      const c = await this.entities(acc, { level: "campaign", ...(range.preset ? { date_preset: range.preset } : { time_range: args.time_range }), fields: ["id", "amount_spent", "results"], filtering: [{ field: "amount_spent", operator: "GREATER_THAN", value: ["0"] }], limit: 200 }, { what: "resultados por campanha", pri: o.pri, cache: this.cacheFor(o.staleMs ?? 24 * 3600000, o.refresh) });
      row.results = sumResults(c.rows, acc.resultEvent.indicator);
    }
    return { row, storedAt: r.storedAt };
  },
  // Tree of one level for a period, paged to the end. Big accounts can make Meta answer HTTP 500 when sorting by
  // spend: then read only active objects (still sorted), then unsorted. The mode that worked is kept per account
  // and level (tried again from the top after a day).
  async readTree(acc, range, level, o = {}) {
    const pageSize = { campaign: 100, adset: 200, ad: 200 }[level];
    const modes = ["sorted", "active", "unsorted"];
    const saved = readModes.get(acc.id, level);
    let i = saved && saved.mode !== "sorted" && Date.now() - saved.at < 86400000 ? Math.max(0, modes.indexOf(saved.mode)) : 0;
    let limit = o.limit || pageSize;
    let lastErr = null;
    while (i < modes.length) {
      const mode = modes[i];
      const args = { level, fields: treeFields(acc, level), limit };
      if (mode !== "unsorted") args.sort = "amount_spent_descending";
      if (range.preset) args.date_preset = range.preset; else args.time_range = JSON.stringify({ since: range.since, until: range.until });
      const filt = [];
      if (!o.withZero) filt.push({ field: "amount_spent", operator: "GREATER_THAN", value: ["0"] });
      if (mode === "active") filt.push({ field: "effective_status", operator: "IN", value: ["ACTIVE"] });
      if (filt.length) args.filtering = filt;
      try {
        const r = await this.entities(acc, args, { what: `árvore ${level}${mode === "active" ? " (só ativos)" : mode === "unsorted" ? " (sem ordenação)" : ""}`, pri: o.pri, maxPages: o.maxPages ?? 30, deadline: Date.now() + (o.budgetMs ?? 90000), cache: this.cacheFor(o.staleMs ?? (range.preset === "today" ? 3600000 : 24 * 3600000), o.refresh) });
        if (mode === "unsorted") r.rows.sort(by((x) => x.spend || 0, -1));
        r.mode = mode;
        readModes.set(acc.id, level, mode);
        return r;
      } catch (e) {
        if (e && (e.kind === "auth" || e.kind === "rate")) throw e;
        if (e && e.kind === "too_large" && limit > 25) { limit = Math.floor(limit / 2); continue; }
        lastErr = e;
        i++;
        limit = o.limit || pageSize;
      }
    }
    throw lastErr || { kind: "tool", message: "Falha ao ler" };
  },
  async readStructure(acc, o = {}) {
    const c = this.cacheFor(o.staleMs ?? 3 * 3600000, o.refresh);
    const [camps, adsets, ads] = await Promise.all([
      this.entities(acc, { level: "campaign", fields: ["id", "name", "effective_status", "objective", "daily_budget", "lifetime_budget", "amount_spent"], limit: 60 }, { what: "estrutura: campanhas", pri: o.pri, cache: c }),
      this.entities(acc, { level: "adset", fields: ["id", "name", "campaign_id", "effective_status", "daily_budget", "daily_min_spend_target", "amount_spent"], limit: 150 }, { what: "estrutura: ad sets", pri: o.pri, cache: c }),
      this.entities(acc, { level: "ad", fields: ["id", "name", "campaign_id", "adset_id", "effective_status", "creative_id", "amount_spent"], limit: 200 }, { what: "estrutura: anúncios", pri: o.pri, cache: c }),
    ]);
    return { campaigns: camps.rows, adsets: adsets.rows, ads: ads.rows, more: { campaigns: camps.more, adsets: adsets.more, ads: ads.more } };
  },
  async readCreatives(ids, o = {}) {
    const out = [];
    const size = o.batch || 50;
    for (let i = 0; i < ids.length; i += size) {
      const chunk = ids.slice(i, i + size);
      try {
        const { payload } = await this.call("ads_get_creatives", this.base({ creative_ids: chunk, fields: o.fields || F.creative }), { what: o.what || "criativos", acc: o.acc, pri: o.pri, cache: this.cacheFor(o.staleMs ?? 3 * 3600000, o.refresh) });
        for (const c of payload.ad_creatives || []) out.push(c);
      } catch (e) {
        if (e && e.kind === "too_large" && chunk.length > 5) { out.push(...(await this.readCreatives(chunk, { ...o, batch: Math.ceil(chunk.length / 2) }))); continue; }
        throw e;
      }
    }
    return out;
  },
  async readVideos(accId, ids, o = {}) {
    const out = [];
    for (let i = 0; i < ids.length; i += 100) {
      const { payload } = await this.call("ads_get_ad_videos", this.base({ ad_account_id: accId, video_ids: ids.slice(i, i + 100), fields: ["id", "length", "permalink_url", "picture", "status"].concat(o.download ? ["download_hd_url"] : []) }), { what: "vídeos", acc: accId, pri: o.pri, cache: this.cacheFor(o.staleMs ?? 3600000) });
      for (const v of payload.ad_videos || []) out.push(v);
    }
    return out;
  },
  async readBreakdown(acc, range, breakdowns, fields, o = {}) {
    const args = { level: "ad_account", breakdowns, fields: uniq(fields), limit: 2000 };
    if (o.daily) args.time_increment = "1";
    if (range.preset) args.date_preset = range.preset; else args.time_range = JSON.stringify({ since: range.since, until: range.until });
    return this.entities(acc, args, { what: `breakdown ${breakdowns.join("+")}`, pri: o.pri, maxPages: 3, cache: this.cacheFor(o.staleMs ?? 24 * 3600000, o.refresh) });
  },
  async health(acc) {
    return this.entities(acc, { level: "ad_account", date_preset: "today", fields: ["name", "timezone_name", "amount_spent"] }, { what: "teste", pri: 1, cache: false });
  },
});
const sumResults = (rows, indicator) => {
  let s = 0, any = false;
  for (const r of rows) if (!indicator || r.resultIndicator === indicator) { s += r.results || 0; any = true; }
  return any ? s : 0;
};
// Expand a stored compact series into day objects.
const seriesDays = (ser) => (ser && Array.isArray(ser.rows) ? ser.rows.map((a) => { const o = { date: a[0] }; SERIES_KEYS.forEach((k, i) => (o[k] = a[i + 1])); return o; }) : []);

NS.connectors = {
  meta: { label: "Meta Ads", live: true, impl: meta },
  google: { label: "Google Ads", live: false },
  shopify: { label: "Shopify", live: false },
  other: { label: "Other Revenue", live: false },
  northbeam: { label: "Northbeam / atribuição", live: false },
};
Object.assign(NS, { META_SERVER, READ_TOOLS, parseRow, seriesDays, treeFields, F, ATTR_SENT, attrPt });
