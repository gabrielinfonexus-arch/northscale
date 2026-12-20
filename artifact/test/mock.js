// Stand-in for the artifact runtime (db, user, mcp, sample...) so the page can be exercised locally.
// NOT shipped: only test/look.mjs injects it.
(() => {
  const store = new Map();
  const listeners = new Set();
  const snap = (path) => {
    const v = store.get(path);
    return { id: path.split("/").pop(), exists: v !== undefined, data: () => (v ? JSON.parse(JSON.stringify(v)) : undefined), metadata: { fromCache: false, hasPendingWrites: false } };
  };
  const notify = () => setTimeout(() => listeners.forEach((f) => f()), 0);
  const docRef = (path) => ({
    path, id: path.split("/").pop(),
    get: async () => snap(path),
    set: async (d) => { store.set(path, JSON.parse(JSON.stringify(d))); notify(); },
    update: async (d) => { if (!store.has(path)) throw { code: "invalid_argument" }; store.set(path, deepMerge(store.get(path), d)); notify(); },
    delete: async () => { store.delete(path); notify(); },
    onSnapshot: (next) => { const f = () => next(snap(path)); listeners.add(f); f(); return () => listeners.delete(f); },
    collection: (p) => colRef(path + "/" + p),
  });
  const deepMerge = (a, b) => { const o = { ...a }; for (const [k, v] of Object.entries(b)) o[k] = v && typeof v === "object" && !Array.isArray(v) && a[k] && typeof a[k] === "object" ? deepMerge(a[k], v) : v; return o; };
  const colRef = (path) => {
    const q = {
      path,
      doc: (id) => docRef(path + "/" + (id || Math.random().toString(36).slice(2))),
      get: async () => { const docs = [...store.keys()].filter((k) => k.startsWith(path + "/") && k.split("/").length === path.split("/").length + 1).map(snap); return { docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false } }; },
      onSnapshot: (next) => { const f = async () => next(await q.get()); listeners.add(f); f(); return () => listeners.delete(f); },
      add: async (d) => { const r = q.doc(); await r.set(d); return r; },
      where: () => q, orderBy: () => q, limit: () => q,
    };
    return q;
  };
  const db = { doc: docRef, collection: colRef };
  window.__mockStore = store;
  // ---- fake Meta ----
  const ACC = window.__MOCK_ACCOUNTS || [];
  const money = (v) => ({ value: String(v), unit: "USD", formatted: "$" + v });
  const rnd = (seed) => { let s = seed; return () => (s = (s * 9301 + 49297) % 233280) / 233280; };
  const dayRow = (accId, d, i) => {
    // Lone Products 2 on 18/12/2026: the real counts read from Meta on 20/12 (acceptance test 1)
    if (accId === "3865079910300378" && d === "2026-12-18") return { date_start: d, date_stop: d, amount_spent: money(236.81), impressions: "14568", clicks: "300", link_click: "134", omni_landing_page_view: "114", omni_view_content: "78", omni_add_to_cart: "8", omni_initiated_checkout: "28", omni_purchase: "5", omni_purchase_values: money(286.83), lead: null, id: accId, name: "x" };
    const r = rnd(Number(accId.slice(-5)) + i * 7);
    const sp = Math.round((40 + r() * 120) * 100) / 100;
    const imp = Math.round(sp * 60);
    const ecom = (window.__MOCK_ECOM || []).includes(accId);
    return { date_start: d, date_stop: d, amount_spent: money(sp), impressions: String(imp), clicks: String(Math.round(imp * 0.02)), link_click: String(Math.round(imp * 0.012)), omni_landing_page_view: String(Math.round(imp * 0.009)), omni_view_content: ecom ? String(Math.round(imp * 0.008)) : null, omni_add_to_cart: ecom ? String(Math.round(imp * 0.002)) : null, omni_initiated_checkout: ecom ? String(Math.round(imp * 0.0015)) : null, omni_purchase: ecom ? String(Math.round(sp / 30)) : null, omni_purchase_values: ecom ? money(Math.round(sp * 2.4)) : null, lead: ecom ? null : (r() > 0.6 ? String(1 + Math.floor(r() * 2)) : null), id: accId, name: "x" };
  };
  const addDays = (s, n) => { const [y, m, d] = s.split("-").map(Number); const t = new Date(Date.UTC(y, m - 1, d) + n * 86400000); return t.toISOString().slice(0, 10); };
  const mcp = {
    async callTool(server, tool, input) {
      (window.__calls ||= []).push({ tool, input: JSON.parse(JSON.stringify(input)) });
      await new Promise((r) => setTimeout(r, 30));
      if (tool === "ads_get_ad_accounts") return { payload: { ad_accounts: ACC.map((a) => ({ ad_account_id: a.id, ad_account_name: a.metaName, is_ads_mcp_enabled: a.mcp !== false, is_queryable: a.q !== false, account_status: a.q === false ? "UNSETTLED" : "ACTIVE", has_payment_method: true, currency: "USD", is_ads_mcp_disabled_reason: a.mcp === false ? "Ads MCP is gradually being rolled out." : null, not_queryable_reason: a.q === false ? "Unknown error" : null })), next_cursor: null } };
      if (tool === "ads_get_ad_entities") {
        const id = input.ad_account_id;
        if (input.level === "ad_account") {
          if (input.time_increment === "1") {
            const tr = JSON.parse(input.time_range);
            const rows = [];
            let i = 0;
            for (let d = tr.since; d <= tr.until; d = addDays(d, 1)) rows.push(dayRow(id, d, i++));
            return { payload: { ad_entities: JSON.stringify(rows) } };
          }
          const base = dayRow(id, "2026-12-16", 3);
          return { payload: { ad_entities: JSON.stringify([{ ...base, timezone_name: "America/Los_Angeles", reach: "5000", frequency: "2.1", cpp: money(12.3) }]) } };
        }
        const lvl = input.level;
        // a big account (Kiaura): sorted ad reads fail like Meta's 500, active-only works, 650 ads in pages
        if (id === "593876931223242" && lvl === "ad") {
          const activeOnly = (input.filtering || []).some((f) => f.field === "effective_status");
          if (input.sort && !activeOnly) throw { code: "upstream_error", message: "Bad Gateway" };
          const total = 650, start = input.cursor ? Number(String(input.cursor).slice(1)) : 0, n = Math.min(input.limit || 200, total - start);
          const rows = Array.from({ length: n }, (_, j) => { const i = start + j; return { id: "kad" + i, name: "Kiaura ad " + i, campaign_id: "campaign0", adset_id: "adset" + (i % 3), creative_id: "kcr" + i, effective_status: "ACTIVE", attribution_setting: "1d_view_7d_click_1d_ev", amount_spent: money((1000 / (i + 1)).toFixed(2)), impressions: String(5000 - i), link_click: "20", omni_landing_page_view: "15", omni_add_to_cart: "2", omni_initiated_checkout: "1", omni_purchase: i < 30 ? "12" : "0", omni_purchase_values: money(500) }; });
          return { payload: { ad_entities: JSON.stringify(rows), pagination: start + n < total ? { next_cursor: "c" + (start + n) } : {} } };
        }
        const mk = (n, extra) => Array.from({ length: n }, (_, i) => ({ id: `${lvl}${i}`, name: `${lvl} ${i}`, effective_status: "ACTIVE", amount_spent: money(100 - i * 10), impressions: "5000", link_click: "60", omni_landing_page_view: "45", omni_add_to_cart: "6", omni_initiated_checkout: "4", lead: "2", omni_purchase: "3", omni_purchase_values: money(180), purchase_roas: "1.8", results: { indicator: "actions:offsite_conversion.fb_pixel_lead", values: [{ attribution_windows: ["default"], value: "2" }] }, cost_per_result: { value: "50", unit: "USD", formatted: "$50", conversion_type: "Website leads" }, attribution_setting: id === "593876931223242" ? "1d_view_7d_click_1d_ev" : "1d_view_7d_click", ...extra(i) }));
        if (lvl === "campaign") return { payload: { ad_entities: JSON.stringify(mk(2, () => ({}))) } };
        if (lvl === "adset") return { payload: { ad_entities: JSON.stringify(mk(3, (i) => ({ campaign_id: `campaign${i % 2}` }))) } };
        if (lvl === "ad") return { payload: { ad_entities: JSON.stringify(mk(4, (i) => ({ campaign_id: `campaign${i % 2}`, adset_id: `adset${i % 3}`, creative_id: `cr${i}`, video_play_actions: "1200", video_thruplay_watched_actions: "200", video_p25_watched_actions: "600", video_p50_watched_actions: "400", video_p75_watched_actions: "250", video_p95_watched_actions: "190", video_p100_watched_actions: "180" }))) } };
      }
      if (tool === "ads_get_creatives") {
        const URLS = {
          cr0: { link_url: "https://www.mitchellbrands.com/?utm_source=fb&utm_campaign=a" },
          cr1: { object_story_spec: { link_data: { link: "http://mitchellbrands.com/?utm_source=ig" } } },
          cr2: { asset_feed_spec: { link_urls: [{ website_url: "https://mitchellbrands.com/products/x/" }, { website_url: "https://mitchellbrands.com/products/y" }] } },
          cr3: { object_story_spec: { link_data: { call_to_action: { type: "SIGN_UP", value: { lead_gen_form_id: "1" } } } } },
        };
        return { payload: { ad_creatives: input.creative_ids.map((c) => ({ id: c, object_type: "VIDEO", body: "Texto do anúncio", title: "Headline", call_to_action_type: "SHOP_NOW", effective_object_story_id: "1021706131031753_456", page_id: "1021706131031753", instagram_user_id: "17841424587175775", ...(URLS[c] || { link_url: "https://kiauraeyewear.com/collections/sun?fbclid=x1" }) })) } };
      }
      if (tool === "ads_get_ad_account_pages") return { payload: { pages: [{ page_id: "1021706131031753", page_name: "Lone Pouches", leadgen_tos_accepted: false }] } };
      if (tool === "ads_get_ig_accounts") return { payload: input.cursor ? { ig_accounts: '[{"id":17841424587175775,"username":"lonepouches","page_id":1021706131031753}]', next_cursor: null } : { ig_accounts: '[{"id":17841404767100257,"username":"outra.conta","page_id":100564885598026}]', next_cursor: "C2" } };
      throw { code: "tool_error", message: "mock: tool not mocked " + tool };
    },
  };
  const user = { id: async () => "u_test", isOwner: async () => true, canEdit: async () => true, can: async () => true, me: async () => ({ id: "u_test", name: "Teste" }) };
  let up = 0;
  const assets = { upload: async (blob) => { up++; const id = "asset" + up + "x".repeat(26 - String(up).length); return { id, url: "/_blob/" + id, sizeBytes: blob.size, contentType: blob.type }; }, list: async () => ({ assets: [], usage: {} }), delete: async () => ({ deleted: true }) };
  const sample = async (input, o = {}) => {
    window.__sampleCalls = (window.__sampleCalls || 0) + 1;
    if (o.tools) {
      window.__lastInput = input;
      const t = o.tools.find((x) => x.name === "metricas_da_conta");
      const out = await t.execute({ conta: "Lone Products 2", periodo: "yesterday" });
      const t2 = o.tools.find((x) => x.name === "anuncios_acima_da_meta");
      const out2 = await t2.execute({ periodo: "14d" });
      window.__lastToolOut = [out, out2];
      const text = "**ROAS " + (out.metricas ? out.metricas["ROAS"] : "-") + "** ontem.\n\n| Campanha | Gasto |\n|---|---|\n| A | " + (out.metricas ? out.metricas["Gasto"] : "-") + " |\n\n- item <img src=x onerror=\"window.__xss=1\">\n- dois\n\n[link](https://example.com) e [ruim](javascript:alert(1))";
      if (o.onText) { o.onText({ text: "Thinking...", delta: "" }); await new Promise((r) => setTimeout(r, 60)); o.onText({ text: text.slice(0, 20), delta: "" }); await new Promise((r) => setTimeout(r, 60)); o.onText({ text, delta: "" }); }
      return { text, truncated: false };
    }
    return { text: '{"facts":[{"fact":"Six ingredients","url":"https://example.org/about"}],"offers":[],"warnings":[]}', truncated: false, sources: [{ url: "https://example.org/about", title: "About" }] };
  };
  sample.limits = async () => ({ maxPromptBytes: 262144, images: { maxCount: 4, maxInputBytes: 5e6, mediaTypes: ["image/jpeg", "image/png"] }, webSearch: true });
  sample.json = async (input) => {
    const s = typeof input === "string" ? input : input.map((x) => x.content).join("\n");
    if (/Analyze ONE creative/.test(s)) return { persona: "homem 25-40 que usa pouch", angle: "ingredientes simples", concept: "usuário + transparência", hook: "Only six ingredients", onScreenText: "Only six ingredients", visualMessage: "lata na mão", stage: "TOF", confidence: "média", aiPersonSuspect: false, avatarPascal: "PouchUsers", anglePascal: "SimpleIngredients", flags: [], spokenChanges: [] };
    if (/AI Insights cards/.test(s)) { window.__insPrompt = s; return { cards: [{ account: "3865079910300378", severity: "atencao", title: "ROAS caiu — abaixo da meta; conferir", fact: "ROAS de 7 dias caiu.", cause: "CPM subiu.", confidence: "média", risk: "Gastar abaixo do breakeven.", action: "Conferir os anúncios com custo acima da meta.", metrics: ["roas", "cpa", "bogus"], window: "7d", campaign: "" }, { account: "999", severity: "critico", title: "conta que não existe" }] }; }
    if (/Write Meta ad copy/.test(s)) return { primary: ["P1 line\n\nP1 second — paragraph", "P2\n\nb", "P3\n\nc", "P4\n\nd", "P5\n\ne"], headlines: ["H1", "H2", "H3", "H4", "H5"], description: "Desc", claims: [{ claim: "Six ingredients", source: "https://example.org/about", status: "VERIFIED" }], flags: [] };
    return {};
  };
  window.claude = { use: async (n) => ({ db, user, mcp, assets, sample })[n] || null };
})();
