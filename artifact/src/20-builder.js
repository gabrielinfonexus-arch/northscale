/* Ad Builder "Adicionar novos anúncios": lots per account, steps 1 to 5. NO WRITE TO META:
   "Construir pausado" and "Publicar" stay off until Gabriel approves the write phase. */

const RATIO_TOKENS = /(^|[\s_\-.])(1x1|4x5|9x16|16x9|1080x1080|1080x1350|1080x1920|1920x1080|square|story|stories|feed|reels?|portrait|landscape|vertical|horizontal)(?=$|[\s_\-.])/gi;
const groupKeyOf = (name) => String(name || "").replace(/\.[a-z0-9]{2,5}$/i, "").replace(RATIO_TOKENS, " ").replace(/[\s_\-.]+/g, " ").trim().toLowerCase() || "criativo";
const ratioOf = (w, h) => {
  if (!w || !h) return "?";
  const r = w / h;
  const opts = [["1:1", 1], ["4:5", 0.8], ["9:16", 0.5625], ["16:9", 1.7778], ["1.91:1", 1.91]];
  return opts.reduce((b, o) => (Math.abs(o[1] - r) < Math.abs(b[1] - r) ? o : b))[0];
};
const pascal = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 ]+/g, " ").split(/\s+/).filter(Boolean).slice(0, 4).map((w) => w[0].toUpperCase() + w.slice(1)).join("") || "Pack";
const noDash = (s) => String(s || "").replace(/[—–]/g, "-").replace(/;/g, ",");
const LOT_STATUS = { rascunho: "Rascunho", organizando: "Organizando", pronto: "Pronto", construindo: "Construindo", construido_pausado: "Construído pausado", publicando: "Publicando", publicado: "Publicado", erro: "Erro" };
const CTAS = ["SHOP_NOW", "LEARN_MORE", "SEE_DETAILS", "SIGN_UP", "GET_QUOTE", "BOOK_TRAVEL", "CONTACT_US", "APPLY_NOW", "GET_OFFER", "SUBSCRIBE", "DOWNLOAD", "ORDER_NOW", "BOOK_NOW", "CALL_NOW", "SEND_MESSAGE", "NO_BUTTON"];
const B = (NS.B = { lots: {}, lot: null, structure: {}, structErr: {}, busy: false, assets: null, sample: null, dict: null });

// Saves are per lot (never "whatever B.lot is now") and the in-memory lot wins over an older db copy,
// so a background reload can never swap the lot being edited for a stale one.
const dirtyLots = new Set();
const lotFlush = debounce(() => {
  for (const id of dirtyLots) { const l = B.lots[id]; if (l) DB.write("lots", id, l); }
  dirtyLots.clear();
}, 900);
const lotTouch = (l = B.lot) => {
  if (!l) return;
  l.updatedAt = Date.now();
  B.lots[l.id] = l;
  dirtyLots.add(l.id);
  lotFlush();
};
const lotSave = () => lotTouch();

async function lotsLoad() {
  const all = await DB.getAll("lots");
  const seen = new Set();
  for (const l of all) {
    seen.add(l.id);
    const cur = B.lots[l.id];
    if (!cur || (l.updatedAt || 0) > (cur.updatedAt || 0)) B.lots[l.id] = l;
  }
  for (const id of Object.keys(B.lots)) if (!seen.has(id) && !dirtyLots.has(id) && B.lot?.id !== id) delete B.lots[id];
}
async function structFor(acc, force) {
  const k = acc.id;
  if (acc.access === "ro") { B.structErr[k] = "Conta somente leitura: a estrutura do construtor não é lida."; return null; }
  if (B.structure[k] && !force && Date.now() - B.structure[k].at < 3 * 3600000) return B.structure[k];
  if (!B.structure[k]) { const saved = await DB.get("structure", acc.id); if (saved && !force) B.structure[k] = saved; }
  if (B.structure[k] && !force && Date.now() - B.structure[k].at < 3 * 3600000) return B.structure[k];
  let lastErr = null;
  for (let i = 0; i < 3; i++) {
    try {
      const s = await meta.readStructure(acc, { pri: 1, refresh: !!force });
      const slimR = (r) => { const o = {}; for (const [k2, v] of Object.entries(r)) if (k2 !== "_raw" && v !== undefined && v !== null) o[k2] = v; return o; };
      const doc = { at: Date.now(), campaigns: s.campaigns.map(slimR), adsets: s.adsets.map(slimR), ads: s.ads.map(slimR), more: s.more };
      B.structure[k] = doc;
      delete B.structErr[k];
      DB.write("structure", acc.id, doc);
      return doc;
    } catch (e) {
      lastErr = e;
      if (e && e.kind === "auth") break;
      await sleep(1500 * (i + 1));
    }
  }
  B.structErr[k] = (lastErr && lastErr.message) || "Falha ao ler a estrutura";
  return B.structure[k] || null;
}
const nextPackNumber = (st) => {
  let mx = 0;
  for (const s of (st && st.adsets) || []) { const m = /pack\s*#\s*(\d+)/i.exec(s.name || ""); if (m) mx = Math.max(mx, Number(m[1])); }
  return mx + 1;
};
const copyOfCreative = (cr) => {
  if (!cr) return null;
  const afs = cr.asset_feed_spec || {};
  const osp = cr.object_story_spec || {};
  const ld = osp.link_data || {}, vd = osp.video_data || {}, td = osp.template_data || {};
  const bodies = afs.bodies && afs.bodies.length ? afs.bodies.map((b) => b.text) : [cr.body || ld.message || vd.message || td.message].filter(Boolean);
  const titles = afs.titles && afs.titles.length ? afs.titles.map((b) => b.text) : [cr.title || ld.name || vd.title || td.name].filter(Boolean);
  const descs = afs.descriptions && afs.descriptions.length ? afs.descriptions.map((b) => b.text) : [cr.description || ld.description || vd.link_description].filter(Boolean);
  const link = cr.link_url || ld.link || (vd.call_to_action && vd.call_to_action.value && vd.call_to_action.value.link) || td.link || "";
  return { primary: bodies.slice(0, 5), headlines: titles.slice(0, 5), description: descs[0] || "", url: link, utm: cr.url_tags || "", cta: cr.call_to_action_type || (ld.call_to_action && ld.call_to_action.type) || "" };
};
// Creating a lot for a read-only account is refused here and again in the db layer (DB.write).
const newLot = (acc) => { if (NS.isReadOnly(acc)) throw { code: "read_only", message: "Conta somente leitura: nenhum lote, construção ou publicação." }; return newLotOf(acc); };
NS.createLot = (acc) => { const l = newLot(acc); B.lots[l.id] = l; return DB.write("lots", l.id, l).then((ok) => (ok ? l : null)); };
const newLotOf = (acc) => ({ id: "l" + Date.now().toString(36) + rid(4), acc: acc.id, title: `Lote ${fmtD(localYmd())}`, status: "rascunho", createdAt: Date.now(), updatedAt: Date.now(), step: 1, files: [], aiMode: null, brief: { text: "", link: acc.domain ? "https://" + acc.domain : "", voice: [], copySource: "framework", pasted: "", lang: "English" }, facts: null, analysis: {}, packs: [], creatives: {}, dest: { path: "new_adset", campaignId: "", adsetId: "", copyFromAdset: "", copyFromAd: "", minDaily: {}, budget: {}, urlMode: "keep", url: "", utm: "", cta: "", pageId: "", igId: "", partnership: "", beneficiary: acc.client === "Copper Rock" ? "Copper Rock Marketing" : "", payer: acc.client === "Copper Rock" ? "Copper Rock Marketing" : "" }, flags: [] });
const groupsOf = (lot) => groupBy(lot.files, (f) => f.groupKey);

// ---------- media helpers (browser only) ----------
const mediaInfo = (file) => new Promise((resolve) => {
  const url = URL.createObjectURL(file);
  if (file.type.startsWith("video/")) {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.muted = true;
    v.onloadedmetadata = () => { resolve({ w: v.videoWidth, h: v.videoHeight, dur: v.duration }); URL.revokeObjectURL(url); };
    v.onerror = () => { resolve({}); URL.revokeObjectURL(url); };
    v.src = url;
  } else {
    const im = new Image();
    im.onload = () => { resolve({ w: im.naturalWidth, h: im.naturalHeight }); URL.revokeObjectURL(url); };
    im.onerror = () => { resolve({}); URL.revokeObjectURL(url); };
    im.src = url;
  }
});
// Frames of a video for Claude to look at (it cannot hear the audio).
const videoFrames = (src, n = 4) => new Promise((resolve) => {
  const v = document.createElement("video");
  v.muted = true; v.preload = "auto"; v.crossOrigin = "anonymous"; v.src = src;
  const out = [];
  v.onerror = () => resolve(out);
  v.onloadedmetadata = async () => {
    const d = v.duration || 1;
    const times = [Math.min(0.5, d / 10), d * 0.25, d * 0.5, d * 0.75].slice(0, n);
    const c = document.createElement("canvas");
    const scale = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
    c.width = Math.round(v.videoWidth * scale); c.height = Math.round(v.videoHeight * scale);
    for (const t of times) {
      await new Promise((r) => { v.onseeked = r; v.currentTime = t; setTimeout(r, 4000); });
      c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
      const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.8));
      if (blob) out.push(blob);
    }
    resolve(out);
  };
});

// ---------- the AI (sample): one creative at a time ----------
const SAMPLE_ERR = { ai_paused: "A IA do painel está pausada (Targets > Configurações). Nada aqui gasta o seu limite do Claude.", not_granted: "O Claude não foi permitido nesta página.", rate_limited: "Limite de uso do Claude atingido agora. Tente mais tarde.", sampling_disabled: "O Claude não está disponível nesta conta.", images_unavailable: "Esta visualização não envia imagens ao Claude.", refused: "O Claude recusou este pedido.", invalid_json: "A resposta veio fora do formato. Tente de novo.", prompt_too_large: "Briefing grande demais. Encurte o texto." };
async function analyzeGroup(lot, acc, gk, files) {
  const sample = B.sample;
  const images = [];
  for (const f of files.slice(0, 3)) {
    try {
      if (f.type === "video") images.push(...(await videoFrames("/_blob/" + f.id, 4)));
      else { const r = await fetch("/_blob/" + f.id); if (r.ok) images.push(await r.blob()); }
    } catch { /* keep going */ }
  }
  const lim = await sample.limits().catch(() => ({}));
  const imgs = lim.images ? images.slice(0, lim.images.maxCount || 4) : [];
  const voice = lot.brief.voice.map((v) => v.text).join("\n");
  const prompt = `You help Gabriel (a growth strategist) organize new Meta ads into packs. Analyze ONE creative.
Account: ${accLabel(acc)} (${acc.type === "ecommerce" ? "e-commerce" : "lead gen"}), site ${acc.domain || "-"}.
Written brief: ${lot.brief.text || "-"}
Spoken brief (transcribed, NOT verified): ${voice || "-"}
Fact sheet from the official site (with sources, may be empty): ${JSON.stringify((lot.facts && lot.facts.facts) || []).slice(0, 4000)}
Creative files: ${files.map((f) => `${f.name} (${f.type}, ${f.ratio}${f.dur ? `, ${Math.round(f.dur)} s` : ""})`).join("; ")}.
Attached images: ${imgs.length ? (files[0].type === "video" ? "frames of the video at about 0.5 s, 25%, 50% and 75%" : "the static image") : "none (describe only from the file names and mark gaps)"}. You cannot hear audio: if the hook is spoken, write [MISSING: hook falado].
Rules: use only what you see, the file names and the brief. Never invent product facts, offers, prices, reviews, results or numbers. When something is missing write [MISSING: what]. A spoken fact is not a verified fact. If a person on screen looks AI generated, set aiPersonSuspect true (do not decide the AI declaration). Stage: TOF (problem/avatar, new people), BOF (answers one objection for people who already want it), RET (pure discount, bundle, upsell, for existing customers).
Reply with ONLY this JSON (labels in simple Portuguese; quotes from the creative stay in its own language):
{"persona":"situação ou problema, quem, idade ou lugar opcional","angle":"principal razão para comprar","concept":"avatar + ângulo","hook":"texto na tela dos primeiros segundos, literal, ou [MISSING: hook falado]","onScreenText":"","visualMessage":"","stage":"TOF|BOF|RET","confidence":"alta|média|baixa","aiPersonSuspect":false,"avatarPascal":"DuasAQuatroPalavras","anglePascal":"DuasAQuatroPalavras","flags":["..."],"spokenChanges":["o que o briefing falado mudou, se mudou"]}`;
  NS.aiUse("builder");
  const res = await sample.json(prompt, { images: imgs.length ? imgs : undefined, modelTier: "default", cache: false });
  return res && typeof res === "object" ? res : {};
}
async function researchSite(lot, acc) {
  const sample = B.sample;
  const lim = await sample.limits().catch(() => ({}));
  if (!lim.webSearch) throw { code: "no_search", message: "A pesquisa na web não está disponível nesta visualização." };
  const site = lot.brief.link || (acc.domain ? "https://" + acc.domain : "");
  NS.aiUse("builder");
  const res = await sample(`Research the official website ${site} of the brand behind the Meta ad account "${accLabel(acc)}". Collect only facts stated on the official site: what it sells or does, products and services, current offers (price, discount, free shipping thresholds, guarantees, trial or free call), specs or ingredients, proof (reviews, cases, numbers) and anything restricted. Every fact needs the exact URL where it appears. Do not use competitor sites or third-party claims as proof.
Reply with ONLY JSON: {"facts":[{"fact":"...","url":"https://..."}],"offers":[{"offer":"...","url":"https://...","note":"date or condition"}],"warnings":["inconsistencies between pages, things to confirm"]}`, { webSearch: true, modelTier: "default", cache: false });
  let data = {};
  try { const t = res.text; data = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); } catch { data = { facts: [], warnings: ["A pesquisa não voltou no formato esperado."] }; }
  return { ...data, sources: (res.sources || []).filter((s) => safeUrl(s.url)).slice(0, 20), at: Date.now() };
}
async function writeCopy(lot, acc, gk) {
  const sample = B.sample;
  const an = lot.analysis[gk] || {};
  const c = lot.creatives[gk] || {};
  const skincare = /mitchell|fair|omic/i.test(accLabel(acc) + " " + (acc.client || ""));
  const prompt = `Write Meta ad copy for ONE creative, with Gabriel's framework. Language of the copy: ${lot.brief.lang || "English"}.
Account: ${accLabel(acc)} (${acc.type}), site ${acc.domain || "-"}. Destination URL: ${lot.dest.url || "(same as the destination ad set)"}.
Creative analysis: ${JSON.stringify({ persona: c.persona || an.persona, angle: c.angle || an.angle, concept: c.concept || an.concept, hook: c.hook || an.hook, onScreenText: an.onScreenText, visualMessage: an.visualMessage, stage: c.stage || an.stage })}
Written brief: ${lot.brief.text || "-"}
Spoken brief (NOT verified: any offer, price, shipping, guarantee, deadline, number or result in it must be marked REQUIRES CONFIRMATION unless the fact sheet confirms it): ${lot.brief.voice.map((v) => v.text).join(" ") || "-"}
Fact sheet from the official site, with sources: ${JSON.stringify((lot.facts && lot.facts.facts) || []).slice(0, 5000)}
Offers found on the site: ${JSON.stringify((lot.facts && lot.facts.offers) || []).slice(0, 2000)}
Rules (all of them): exactly 5 primary texts, each with at least 2 paragraphs separated by a blank line, with 5 genuinely different approaches (1 direct benefit, 2 problem or challenge, 3 differentiation, 4 customer experience or proof, 5 aspirational or strategic), adapted to what the creative supports. Changing only the first sentence is not a variation. Paragraph 1 = hook tied to the creative (10 to 15 words), paragraph 2 = why it matters and how the brand solves it, paragraph 3 only with a real offer as CTA. Exactly 5 headlines, one message each, complementary to the text. Exactly 1 description that supports the offer or next step. One main angle. The persona qualifier must be in every variation, the description too. Precision beats persuasion: only claims supported by the creative, the fact sheet or the brief. Not verifiable = leave it out or mark it REQUIRES CONFIRMATION in the claims table. Never put an UNSUPPORTED claim in the copy. Never invent offers, prices, discounts, guarantees, urgency, scarcity, reviews or numbers. "Free" only if verified. No "you/your" sentence that leaves a negative impression about the reader. Never use em dash or en dash (use "-"), never semicolons. Plain bar language, start from the problem the person lives now, sell the final result.${skincare ? ' Skincare: use "fades the look of", "helps", never "cures", "erases", "whitens", "removes"; hooks in first person or neutral, never point at the viewer\'s skin flaw, no "your" tied to skin.' : ""}
Reply with ONLY JSON: {"primary":["p1","p2","p3","p4","p5"],"headlines":["h1","h2","h3","h4","h5"],"description":"...","claims":[{"claim":"...","source":"exact source (URL, creative, brief)","status":"VERIFIED|PARTIALLY VERIFIED|REQUIRES CONFIRMATION|UNSUPPORTED"}],"flags":["..."]}`;
  NS.aiUse("builder");
  const res = await sample.json(prompt, { modelTier: "default", cache: false });
  return res && typeof res === "object" ? res : {};
}
// Pasted or spoken copy: distribute WITHOUT rewriting.
function distributePasted(text) {
  const t = String(text || "").replace(/\r/g, "");
  const out = { primary: [], headlines: [], description: "", flags: [] };
  const lines = t.split("\n");
  const rest = [];
  for (const ln of lines) {
    const m = /^\s*(headline|título|titulo|title)s?\s*\d*\s*[:\-]\s*(.+)$/i.exec(ln);
    const d = /^\s*(description|descrição|descricao)\s*[:\-]\s*(.+)$/i.exec(ln);
    if (m) out.headlines.push(m[2].trim());
    else if (d) out.description = d[2].trim();
    else rest.push(ln);
  }
  const blocks = rest.join("\n").split(/\n\s*\n\s*\n|\n-{3,}\n|\n(?=\s*(?:primary text|texto)\s*\d*\s*[:\-])/i).map((b) => b.replace(/^\s*(primary text|texto)\s*\d*\s*[:\-]\s*/i, "").trim()).filter(Boolean);
  out.primary = blocks.slice(0, 5);
  if (blocks.length > 5) out.flags.push(`Vieram ${blocks.length} blocos de texto: usei os 5 primeiros.`);
  if (!out.headlines.length) out.flags.push("[MISSING: headline] nenhuma headline explícita na copy colada.");
  if (!out.description) out.flags.push("[MISSING: description] nenhuma description explícita.");
  return out;
}

view("ad-builder", {
  title: "Ad Builder",
  ctrls: ["acc"],
  soft: false,
  async render(el) {
    if (!B.assets) B.assets = await capUse("assets");
    if (!B.sample) B.sample = await capUse("sample");
    const accId = (ST.ui.builder && ST.ui.builder.accId) || ST.ui.accId;
    const acc = ST.byId[accId];
    if (!acc) { setHTML(el, h`<div class="card"><div class="empty"><h3>Escolha uma conta</h3><p>Use o seletor de conta no topo, ou o botão "+ Ads" da Visão Geral.</p></div></div>`); return; }
    ST.ui.builder = { ...(ST.ui.builder || {}), accId: acc.id };
    ST.ui.accId = acc.id;
    if (acc.access === "ro") { renderCtrls(); setHTML(el, h`<div class="card"><div class="empty"><h3>${accLabel(acc)}: somente leitura</h3><p>O acesso a esta conta é só de visualização. O construtor não abre para ela: nenhum lote, construção ou publicação. As métricas aparecem normalmente no Dashboard.</p><a class="btn" href="#${NS.accHash(acc)}">Ver a conta</a></div></div>`); return; }
    renderCtrls();
    await lotsLoad();
    const lotId = ST.ui.builder.lotId;
    if (lotId && B.lots[lotId] && B.lots[lotId].acc === acc.id) { B.lot = B.lots[lotId]; return this.lotView(el, acc); }
    B.lot = null;
    const lots = Object.values(B.lots).filter((l) => l.acc === acc.id).sort(by((l) => l.updatedAt, -1));
    setHTML(el, h`
      <div class="warn-box"><b>Sem escrita no Meta nesta versão.</b><span>O construtor organiza o lote inteiro (criativos, packs, copy, destino e checklist) e exporta o plano. "Construir pausado" e "Publicar" ficam desligados até a fase de escrita, com aprovação do Gabriel.</span></div>
      <div class="row"><h2 style="font-size:20px">${accLabel(acc)}</h2><span class="spacer"></span><button class="btn pri" type="button" id="ab-new">${icon("plus")}Novo lote</button></div>
      ${lots.length ? h`<div class="card"><div class="scroll"><table class="tbl"><thead><tr><th>Lote</th><th class="lft">Status</th><th>Arquivos</th><th>Packs</th><th class="lft">Última atualização</th><th></th></tr></thead><tbody>${lots.map((l) => h`<tr class="click" data-open="${l.id}"><td class="lft"><b>${l.title}</b></td><td class="lft"><span class="chip">${LOT_STATUS[l.status] || l.status}</span></td><td>${(l.files || []).length}</td><td>${(l.packs || []).length}</td><td class="lft">${fmtWhen(l.updatedAt)}</td><td><button class="btn sm danger" type="button" data-del="${l.id}">Apagar do histórico</button></td></tr>`)}</tbody></table></div></div>
        <p class="note">Apagar um lote apaga só o histórico no painel. Nunca mexe no Meta.</p>` : h`<div class="card"><div class="empty"><h3>Nenhum lote nesta conta ainda</h3><p>Crie um lote, solte os criativos e o painel organiza packs, copy e destino.</p></div></div>`}`);
    $("#ab-new").onclick = async () => {
      const l = newLot(acc);
      B.lots[l.id] = l;
      await DB.write("lots", l.id, l);
      ST.ui.builder.lotId = l.id;
      saveUi();
      this.render(el);
    };
    el.onclick = async (e) => {
      const d = e.target.closest("[data-del]");
      if (d) {
        e.stopPropagation();
        if (d.dataset.sure !== "1") { d.dataset.sure = "1"; d.textContent = "Clique de novo para apagar"; return; }
        await DB.remove("lots", d.dataset.del);
        delete B.lots[d.dataset.del];
        this.render(el);
        return;
      }
      const o = e.target.closest("[data-open]");
      if (o) { ST.ui.builder.lotId = o.dataset.open; saveUi(); this.render(el); }
    };
  },
  lotView(el, acc) {
    const lot = B.lot;
    const steps = [[1, "Criativos e briefing"], [2, "Packs"], [3, "Copy"], [4, "Destino"], [5, "Revisão"]];
    setHTML(el, h`
      <div class="row"><button class="btn ghost sm" type="button" id="lv-back">${icon("back")}Lotes de ${accLabel(acc)}</button><span class="spacer"></span><span class="chip">${LOT_STATUS[lot.status] || lot.status}</span><span class="note" id="lv-saved">salvo ${fmtWhen(lot.updatedAt)}</span></div>
      <div class="fld"><label for="lt-title">Título do lote</label><input class="inp" id="lt-title" value="${lot.title}"></div>
      <nav class="seg scroll" aria-label="Passos" style="max-width:100%">${steps.map(([n, l]) => h`<button type="button" data-step="${n}" aria-pressed="${lot.step === n}">${n}. ${l}</button>`)}</nav>
      <div id="lv-step" class="stack"></div>`);
    $("#lv-back").onclick = () => { ST.ui.builder.lotId = null; saveUi(); this.render(el); };
    $("#lt-title").oninput = (e) => { lot.title = e.target.value; lotTouch(lot); };
    for (const b of $$("[data-step]", el)) b.onclick = () => { lot.step = Number(b.dataset.step); lotTouch(lot); this.lotView(el, acc); };
    const box = $("#lv-step");
    const fn = [null, this.s1, this.s2, this.s3, this.s4, this.s5][lot.step] || this.s1;
    fn.call(this, box, acc, lot);
    if (lot.step >= 3) structFor(acc).then(() => { if (B.lot === lot && lot.step === 4) this.s4($("#lv-step"), acc, lot); });
  },
  // ---------- Step 1 ----------
  s1(box, acc, lot) {
    const groups = groupsOf(lot);
    const canUp = !!B.assets;
    setHTML(box, h`
      <section class="card"><div class="ch"><h3>Criativos</h3><span class="note">Imagens e vídeos até 30 MB por arquivo. Variantes do mesmo criativo (1x1, 4x5, 9x16...) são agrupadas pelo nome.</span></div><div class="cb stack">
        ${canUp ? h`<label class="drop" id="dz" style="display:grid;place-items:center;gap:6px;padding:26px;border:2px dashed var(--line2);border-radius:12px;cursor:pointer;text-align:center"><b>Solte os arquivos aqui ou clique para escolher</b><span class="note">JPG, PNG, WebP, GIF, MP4 ou WebM</span><input type="file" id="fi" multiple accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" hidden></label>` : h`<div class="warn-box">Só quem pode editar este artifact sobe arquivos (capacidade assets indisponível nesta visualização).</div>`}
        <div id="up-msg" class="note"></div>
        ${Object.keys(groups).length ? h`<div class="grid g3">${Object.entries(groups).map(([gk, fs]) => h`<div class="card flat"><div class="cb stack" style="gap:6px"><b class="small">${fs[0].name.replace(/\.[^.]+$/, "")}</b><span class="note">grupo "${gk}" · ${fs.length} variante(s): ${fs.map((f) => f.ratio).join(", ")}</span>
          <div class="row">${fs.map((f) => h`<span class="thumb" style="width:72px;aspect-ratio:${f.w && f.h ? `${f.w}/${f.h}` : "1/1"}">${f.type === "image" ? h`<img src="/_blob/${f.id}" alt="${f.name}">` : h`<video src="/_blob/${f.id}" muted preload="metadata"></video>`}</span>`)}</div>
          ${lot.aiMode === "per_file" ? fs.map((f) => h`<label class="row small"><select class="sel sel-sm" data-ai="${f.id}"><option value="">IA neste arquivo?</option><option value="no" ${f.ai === false ? "selected" : ""}>Sem IA</option><option value="yes" ${f.ai === true ? "selected" : ""}>Com IA</option></select>${f.name}</label>`) : ""}
          <button class="btn sm danger" type="button" data-rmg="${gk}">Remover do lote</button></div></div>`)}</div>` : ""}
      </div></section>
      <section class="card"><div class="ch"><h3>Declaração de IA do lote</h3></div><div class="cb stack small">
        <p>Obrigatória. Nunca supomos pelo estilo do criativo.</p>
        <div class="row">${[["none", "Nenhum com IA"], ["all", "Todos com IA"], ["per_file", "Arquivo por arquivo"]].map(([k, l]) => h`<label class="row"><input type="radio" name="aimode" value="${k}" ${lot.aiMode === k ? "checked" : ""}> ${l}</label>`)}</div>
      </div></section>
      <section class="card"><div class="ch"><h3>Briefing</h3></div><div class="cb form">
        <div class="fld"><label for="br-text">Briefing em texto</label><textarea class="inp" id="br-text" placeholder="Persona, ângulo, oferta, o que evitar, numeração de pack, instruções">${lot.brief.text}</textarea></div>
        <div class="fgrid"><div class="fld"><label for="br-link">Link da marca ou site</label><input class="inp" id="br-link" value="${lot.brief.link}"></div>
          <div class="fld"><label for="br-lang">Idioma da copy</label><select class="sel" id="br-lang">${["English", "Português", "Español"].map((x) => h`<option ${lot.brief.lang === x ? "selected" : ""}>${x}</option>`)}</select></div></div>
        <div class="stack"><div class="row"><b class="small">Briefing falado</b><button class="btn sm" type="button" id="br-mic" hidden>${icon("mic")}Falar</button><span class="note" id="br-mstate"></span></div>
          <div class="stack small" id="br-voice">${lot.brief.voice.map((v, i) => h`<div class="copy-box">${v.text}<div class="row"><span class="note">${fmtWhen(v.at)}</span><button class="btn sm ghost" type="button" data-rmv="${i}">Remover</button></div></div>`)}</div>
          <p class="note">Fato falado não é fato verificado: oferta, preço, frete, garantia, prazo, número ou resultado do áudio só entra na copy depois de conferido; senão vira REQUIRES CONFIRMATION.</p></div>
        <div class="fld"><span class="lab">Fonte da copy</span><div class="row small">${[["framework", "Gerada pelo framework"], ["pasted", "Colada ou falada"], ["duplicate", "Duplicada de um anúncio (escolha no passo 4)"]].map(([k, l]) => h`<label class="row"><input type="radio" name="csrc" value="${k}" ${lot.brief.copySource === k ? "checked" : ""}> ${l}</label>`)}</div></div>
        <div class="fld" ${lot.brief.copySource === "pasted" ? "" : "hidden"} id="br-pasted-w"><label for="br-pasted">Copy colada</label><textarea class="inp" id="br-pasted" placeholder="Separe os primary texts com duas linhas em branco. Use 'Headline:' e 'Description:' para marcar.">${lot.brief.pasted}</textarea></div>
        <div class="stack"><div class="row"><b class="small">Fatos do site (pesquisa na web, com fonte)</b><button class="btn sm" type="button" id="br-research" ${NS.aiPaused() ? "disabled" : ""}>Pesquisar o site</button><span class="note" id="br-rmsg">${lot.facts ? `pesquisado ${fmtWhen(lot.facts.at)}` : "Usa o seu limite do Claude."}</span></div>
          ${lot.facts ? h`<div class="copy-box small">${(lot.facts.facts || []).slice(0, 30).map((f) => h`<div>${f.fact} ${safeUrl(f.url) ? h`<a href="${f.url}" target="_blank" rel="noopener">fonte</a>` : ""}</div>`)}${(lot.facts.offers || []).length ? h`<div><b>Ofertas:</b> ${(lot.facts.offers || []).map((o) => `${o.offer}${o.note ? ` (${o.note})` : ""}`).join(" · ")}</div>` : ""}${(lot.facts.warnings || []).length ? h`<div class="c-warn">${lot.facts.warnings.join(" · ")}</div>` : ""}</div>` : ""}</div>
        <div class="row"><button class="btn pri" type="button" id="s1-go" ${B.sample && !NS.aiPaused() ? "" : "disabled"}>Organizar packs e copy</button><button class="btn" type="button" id="s1-save">Salvar sem organizar</button><span class="note" id="s1-msg">${NS.aiPaused() ? "IA do painel pausada (Targets > Configurações): monte os packs à mão no passo 2, sem gastar o seu limite." : B.sample ? "A IA analisa cada criativo separado e usa o seu limite do Claude." : "O Claude não está disponível nesta visualização: monte os packs à mão no passo 2."}</span></div>
      </div></section>`);
    const fi = $("#fi"), dz = $("#dz");
    const upload = async (files) => {
      const msg = $("#up-msg");
      let n = 0;
      for (const f of files) {
        if (!/^(image\/(jpeg|png|webp|gif)|video\/(mp4|webm))$/.test(f.type)) { toast(`${f.name}: formato não aceito.`, "bad"); continue; }
        if (f.size > 30 * 1024 * 1024) { toast(`${f.name}: acima de 30 MB.`, "bad"); continue; }
        msg.textContent = `Subindo ${f.name} (${fmt.dec(f.size / 1048576, 1)} MB)...`;
        try {
          const info = await mediaInfo(f);
          const up = await B.assets.upload(f, { type: f.type });
          lot.files.push({ id: up.id, name: f.name, type: f.type.startsWith("video/") ? "video" : "image", mime: f.type, size: up.sizeBytes, w: info.w || null, h: info.h || null, dur: info.dur || null, ratio: ratioOf(info.w, info.h), groupKey: groupKeyOf(f.name), ai: lot.aiMode === "all" ? true : lot.aiMode === "none" ? false : null, at: Date.now() });
          n++;
        } catch (e) {
          toast(`${f.name}: ${e && e.code === "too_large" ? "grande demais" : e && e.code === "quota_or_state" ? "o espaço de arquivos do artifact acabou" : "não subiu"}`, "bad");
        }
      }
      msg.textContent = n ? `${n} arquivo(s) no lote.` : "";
      lotTouch(lot);
      this.s1(box, acc, lot);
    };
    if (fi) {
      fi.onchange = () => upload([...fi.files]);
      dz.ondragover = (e) => { e.preventDefault(); dz.style.borderColor = "var(--brand)"; };
      dz.ondragleave = () => { dz.style.borderColor = ""; };
      dz.ondrop = (e) => { e.preventDefault(); dz.style.borderColor = ""; upload([...e.dataTransfer.files]); };
    }
    box.onchange = (e) => {
      const t = e.target;
      if (t.name === "aimode") { lot.aiMode = t.value; for (const f of lot.files) f.ai = t.value === "all" ? true : t.value === "none" ? false : f.ai ?? null; lotTouch(lot); this.s1(box, acc, lot); }
      if (t.name === "csrc") { lot.brief.copySource = t.value; lotTouch(lot); $("#br-pasted-w").hidden = t.value !== "pasted"; }
      if (t.dataset.ai) { const f = lot.files.find((x) => x.id === t.dataset.ai); f.ai = t.value === "yes" ? true : t.value === "no" ? false : null; lotTouch(lot); }
      if (t.id === "br-lang") { lot.brief.lang = t.value; lotTouch(lot); }
    };
    box.oninput = (e) => {
      const t = e.target;
      if (t.id === "br-text") lot.brief.text = t.value;
      if (t.id === "br-link") lot.brief.link = t.value;
      if (t.id === "br-pasted") lot.brief.pasted = t.value;
      lotTouch(lot);
    };
    box.onclick = async (e) => {
      const rg = e.target.closest("[data-rmg]");
      if (rg) { lot.files = lot.files.filter((f) => f.groupKey !== rg.dataset.rmg); for (const p of lot.packs) p.groups = p.groups.filter((g) => g !== rg.dataset.rmg); lotTouch(lot); this.s1(box, acc, lot); return; }
      const rv = e.target.closest("[data-rmv]");
      if (rv) { lot.brief.voice.splice(Number(rv.dataset.rmv), 1); lotTouch(lot); this.s1(box, acc, lot); return; }
      if (e.target.id === "s1-save") { lotSave(); toast("Lote salvo."); return; }
      if (e.target.id === "br-research") {
        const m = $("#br-rmsg");
        m.textContent = "Pesquisando o site...";
        try { lot.facts = await researchSite(lot, acc); lotTouch(lot); this.s1(box, acc, lot); }
        catch (er) { m.textContent = (er && (SAMPLE_ERR[er.code] || er.message)) || "Não deu para pesquisar."; }
        return;
      }
      if (e.target.id === "s1-go") this.organize(box, acc, lot);
    };
    // dictation (only inside the Claude app / Chromium main window)
    capUse("dictation").then((d) => {
      const mic = $("#br-mic");
      if (!d || !mic) return;
      B.dict = d;
      mic.hidden = false;
      let buf = "";
      d.onFinal(({ text }) => { buf += text; });
      d.onPartial(({ text }) => { const s = $("#br-mstate"); if (s) s.textContent = text ? "ouvindo: " + text : "ouvindo..."; });
      d.onState(({ state, reason }) => {
        const s = $("#br-mstate");
        if (state === "idle") {
          if (buf.trim()) { lot.brief.voice.push({ at: Date.now(), text: buf.trim() }); buf = ""; lotTouch(lot); if (B.lot === lot && lot.step === 1) this.s1(box, acc, lot); }
          if (s) s.textContent = reason && !["stopped", "viewer_stopped"].includes(reason) ? `parou: ${reason}` : "";
          if ($("#br-mic")) $("#br-mic").lastChild.textContent = "Falar";
        } else if ($("#br-mic")) { $("#br-mic").lastChild.textContent = "Parar"; }
      });
      mic.onclick = () => { if (d.active()) d.stop(); else d.start().catch((er) => { const s = $("#br-mstate"); if (s) s.textContent = er && er.code === "not_granted" ? "O ditado não foi permitido." : "O ditado não começou."; }); };
    });
  },
  async organize(box, acc, lot) {
    const msg = $("#s1-msg");
    if (!lot.files.length) { msg.textContent = "Solte pelo menos um criativo."; return; }
    if (!lot.aiMode || (lot.aiMode === "per_file" && lot.files.some((f) => f.ai === null || f.ai === undefined))) { msg.textContent = "Falta a declaração de IA (do lote ou de cada arquivo)."; return; }
    lot.status = "organizando";
    lotTouch(lot);
    const groups = groupsOf(lot);
    const keys = Object.keys(groups);
    let i = 0;
    try {
      for (const gk of keys) {
        i++;
        msg.textContent = `Analisando o criativo ${i} de ${keys.length}...`;
        lot.analysis[gk] = await analyzeGroup(lot, acc, gk, groups[gk]);
        lotTouch(lot);
      }
      // packs: 1 avatar + 1 angle + 1 stage; numbers continue after the account's highest Pack#
      const st = await structFor(acc);
      let n = nextPackNumber(st);
      const byKey = {};
      for (const gk of keys) {
        const a = lot.analysis[gk] || {};
        const key = `${pascal(a.avatarPascal || a.persona)}|${pascal(a.anglePascal || a.angle)}|${a.stage || "TOF"}`;
        (byKey[key] ||= []).push(gk);
      }
      const isMitchell = /mitchell/i.test(acc.client || "");
      lot.packs = Object.entries(byKey).map(([key, gks]) => {
        const [av, an, stage] = key.split("|");
        const size = gks.length;
        const min = isMitchell ? 3 : 4, max = isMitchell ? 5 : 8;
        return { id: "p" + rid(5), name: `${av}_${an}_Pack#${n++}`, avatar: av, angle: an, stage, groups: gks, thin: size < 3, note: size < 3 ? "thin pack: sugerir 2 ou 3 hooks novos do mesmo corpo" : size > max ? `mais de ${max}: dividir por estética` : size < min ? `abaixo do tamanho usual (${min} a ${max})` : "" };
      });
      if (!st) lot.flags = uniq([...(lot.flags || []), "Não deu para ler os ad sets da conta: confira a numeração dos packs (Pack#N)."]);
      for (const gk of keys) {
        const a = lot.analysis[gk] || {};
        lot.creatives[gk] = { ...(lot.creatives[gk] || {}), persona: a.persona || "", angle: a.angle || "", concept: a.concept || "", hook: a.hook || "", stage: a.stage || "TOF", confidence: a.confidence || "", notes: (a.flags || []).join(" · "), adName: lot.creatives[gk]?.adName || "" };
      }
      if (lot.brief.copySource === "pasted") {
        const d0 = distributePasted(lot.brief.pasted);
        for (const gk of keys) lot.creatives[gk] = { ...lot.creatives[gk], primary: d0.primary.slice(), headlines: d0.headlines.slice(), description: d0.description, copyFlags: d0.flags };
      } else if (lot.brief.copySource === "framework") {
        let j = 0;
        for (const gk of keys) {
          j++;
          msg.textContent = `Escrevendo a copy ${j} de ${keys.length}...`;
          const cp = await writeCopy(lot, acc, gk);
          lot.creatives[gk] = { ...lot.creatives[gk], primary: (cp.primary || []).map(noDash).slice(0, 5), headlines: (cp.headlines || []).map(noDash).slice(0, 5), description: noDash(cp.description || ""), claims: Array.isArray(cp.claims) ? cp.claims : [], copyFlags: cp.flags || [] };
          lotTouch(lot);
        }
      }
      lot.status = "rascunho";
      lot.step = 2;
      lotTouch(lot);
      toast("Packs e copy organizados. Revise e edite.");
      this.lotView($("#view"), acc);
    } catch (e) {
      lot.status = "rascunho";
      lotTouch(lot);
      msg.textContent = (e && (SAMPLE_ERR[e.code] || e.message)) || "A organização parou.";
    }
  },
  // ---------- Step 2: packs ----------
  s2(box, acc, lot) {
    const groups = groupsOf(lot);
    const inPack = new Set(lot.packs.flatMap((p) => p.groups));
    const loose = Object.keys(groups).filter((g) => !inPack.has(g));
    const gName = (gk) => (groups[gk] ? groups[gk][0].name.replace(/\.[^.]+$/, "") : gk);
    setHTML(box, h`
      <p class="note">1 pack = 1 avatar + 1 ângulo + 1 estágio. RET fica fora de prospecting. Nome {Avatar}_{Angle}_Pack#{N}, com N continuando depois do maior Pack# da conta (ativos, pausados e arquivados lidos). Tamanho usual: Mitchell 3 a 5, genérico 4 a 8.</p>
      ${loose.length ? h`<div class="warn-box"><b>${loose.length} criativo(s) fora de pack</b><span>Todo criativo precisa estar num pack.</span></div>` : ""}
      ${lot.packs.map((p, i) => h`<section class="card"><div class="cb stack">
        <div class="fgrid"><div class="fld"><label>Nome do pack</label><input class="inp" data-pk="${i}" data-f="name" value="${p.name}"></div><div class="fld"><label>Avatar</label><input class="inp" data-pk="${i}" data-f="avatar" value="${p.avatar}"></div><div class="fld"><label>Ângulo</label><input class="inp" data-pk="${i}" data-f="angle" value="${p.angle}"></div><div class="fld"><label>Estágio</label><select class="sel" data-pk="${i}" data-f="stage">${["TOF", "BOF", "RET"].map((s) => h`<option ${p.stage === s ? "selected" : ""}>${s}</option>`)}</select></div></div>
        ${p.stage === "RET" ? h`<span class="chip warn">RET: vai para Retention, fora de prospecting</span>` : ""}${p.note ? h`<span class="chip">${p.note}</span>` : ""}
        <div class="stack small">${p.groups.map((gk) => h`<div class="row"><b>${gName(gk)}</b><span class="note">${lot.analysis[gk] ? `${lot.analysis[gk].persona || ""} · ${lot.analysis[gk].angle || ""} · confiança ${lot.analysis[gk].confidence || "-"}` : ""}</span><select class="sel sel-sm" data-move="${gk}" aria-label="Mover para"><option value="">Mover para...</option>${lot.packs.map((q, j) => (j !== i ? h`<option value="${j}">${q.name}</option>` : ""))}<option value="new">Novo pack</option></select></div>`)}</div>
        <div class="row"><button class="btn sm danger" type="button" data-rmp="${i}">Remover pack (criativos ficam soltos)</button></div></div></section>`)}
      ${loose.length ? h`<section class="card"><div class="ch"><h3>Criativos soltos</h3></div><div class="cb stack small">${loose.map((gk) => h`<div class="row"><b>${gName(gk)}</b><select class="sel sel-sm" data-move="${gk}"><option value="">Colocar em...</option>${lot.packs.map((q, j) => h`<option value="${j}">${q.name}</option>`)}<option value="new">Novo pack</option></select></div>`)}</div></section>` : ""}
      <div class="row"><button class="btn" type="button" id="pk-add">${icon("plus")}Novo pack vazio</button><span class="spacer"></span><button class="btn pri" type="button" data-goto="3">Ir para a copy</button></div>`);
    const nextN = () => { const nums = lot.packs.map((p) => Number((/#(\d+)/.exec(p.name) || [])[1] || 0)); return Math.max(nextPackNumber(B.structure[acc.id]) - 1, ...nums, 0) + 1; };
    box.oninput = (e) => { const t = e.target; if (t.dataset.pk !== undefined && t.tagName === "INPUT") { lot.packs[Number(t.dataset.pk)][t.dataset.f] = t.dataset.f === "name" ? t.value.replace(/\s+/g, "") : t.value; lotTouch(lot); } };
    box.onchange = (e) => {
      const t = e.target;
      if (t.dataset.pk !== undefined && t.tagName === "SELECT") { lot.packs[Number(t.dataset.pk)].stage = t.value; lotTouch(lot); this.s2(box, acc, lot); return; }
      if (t.dataset.move && t.value) {
        for (const p of lot.packs) p.groups = p.groups.filter((g) => g !== t.dataset.move);
        if (t.value === "new") lot.packs.push({ id: "p" + rid(5), name: `Avatar_Angle_Pack#${nextN()}`, avatar: "Avatar", angle: "Angle", stage: "TOF", groups: [t.dataset.move], thin: true, note: "thin pack" });
        else lot.packs[Number(t.value)].groups.push(t.dataset.move);
        for (const p of lot.packs) p.thin = p.groups.length < 3;
        lotTouch(lot);
        this.s2(box, acc, lot);
      }
    };
    box.onclick = (e) => {
      const r = e.target.closest("[data-rmp]");
      if (r) { lot.packs.splice(Number(r.dataset.rmp), 1); lotTouch(lot); this.s2(box, acc, lot); return; }
      if (e.target.id === "pk-add") { lot.packs.push({ id: "p" + rid(5), name: `Avatar_Angle_Pack#${nextN()}`, avatar: "Avatar", angle: "Angle", stage: "TOF", groups: [], thin: true, note: "" }); lotTouch(lot); this.s2(box, acc, lot); return; }
      const g = e.target.closest("[data-goto]");
      if (g) { lot.step = Number(g.dataset.goto); lotTouch(lot); this.lotView($("#view"), acc); }
    };
  },
  // ---------- Step 3: copy per creative ----------
  s3(box, acc, lot) {
    const groups = groupsOf(lot);
    const keys = Object.keys(groups);
    const src = lot.brief.copySource;
    const ta = (gk, f, i, v) => h`<textarea class="inp" data-gk="${gk}" data-cf="${f}" data-ci="${i}" style="min-height:${f === "primary" ? 110 : 44}px">${v || ""}</textarea>`;
    setHTML(box, h`
      <p class="note">Fonte da copy: <b>${{ framework: "framework (5 primary texts, 5 headlines, 1 description por criativo)", pasted: "colada ou falada, distribuída sem reescrever", duplicate: "duplicada de um anúncio específico (escolha no passo 4)" }[src]}</b>. Tudo é editável. Claim UNSUPPORTED não entra; REQUIRES CONFIRMATION precisa de confirmação antes de publicar.</p>
      ${keys.map((gk) => {
        const c = (lot.creatives[gk] ||= {});
        const pr = c.primary || [], hd = c.headlines || [];
        return h`<section class="card"><div class="ch"><h3>${groups[gk][0].name.replace(/\.[^.]+$/, "")}</h3><span class="chip">${groups[gk].map((f) => f.ratio).join(" · ")}</span>${B.sample && src === "framework" && !NS.aiPaused() ? h`<button class="btn sm" type="button" data-regen="${gk}">Reescrever com a IA</button>` : ""}</div><div class="cb stack">
          <div class="fgrid">${[["adName", "Nome do anúncio"], ["persona", "Persona"], ["angle", "Ângulo"], ["concept", "Conceito"], ["hook", "Hook ou texto na tela"], ["confidence", "Confiança"]].map(([f, l]) => h`<div class="fld"><label>${l}</label><input class="inp" data-gk="${gk}" data-cf="${f}" value="${c[f] || ""}"></div>`)}<div class="fld"><label>Estágio</label><select class="sel" data-gk="${gk}" data-cf="stage">${["TOF", "BOF", "RET"].map((s) => h`<option ${c.stage === s ? "selected" : ""}>${s}</option>`)}</select></div></div>
          <div class="fld"><label>Notas</label><input class="inp" data-gk="${gk}" data-cf="notes" value="${c.notes || ""}"></div>
          <b class="small">Primary texts (${pr.length})</b>${pr.map((p, i) => ta(gk, "primary", i, p))}<button class="btn sm" type="button" data-addf="primary" data-g="${gk}">${icon("plus")}Primary text</button>
          <b class="small">Headlines (${hd.length})</b>${hd.map((p, i) => ta(gk, "headlines", i, p))}<button class="btn sm" type="button" data-addf="headlines" data-g="${gk}">${icon("plus")}Headline</button>
          <div class="fld"><label>Description</label><input class="inp" data-gk="${gk}" data-cf="description" value="${c.description || ""}"></div>
          ${(c.copyFlags || []).length ? h`<div class="warn-box small">${c.copyFlags.map((f) => h`<span>${f}</span>`)}</div>` : ""}
          <details class="how"><summary>Tabela QC de claims (${(c.claims || []).length})</summary><div><div class="scroll"><table class="tbl"><thead><tr><th class="lft">Claim</th><th class="lft">Fonte</th><th class="lft">Status</th></tr></thead><tbody>${(c.claims || []).map((cl) => h`<tr><td class="lft">${cl.claim}</td><td class="lft small">${cl.source}</td><td class="lft"><span class="chip ${cl.status === "VERIFIED" ? "good" : cl.status === "UNSUPPORTED" ? "bad" : "warn"}">${cl.status}</span></td></tr>`)}</tbody></table></div>${!(c.claims || []).length ? h`<p class="note">Sem tabela QC: vira aviso na revisão.</p>` : ""}</div></details>
          ${src === "framework" && (pr.length !== 5 || hd.length !== 5 || !c.description) ? h`<span class="chip warn">O framework pede 5 / 5 / 1: aqui há ${pr.length} / ${hd.length} / ${c.description ? 1 : 0}</span>` : ""}
        </div></section>`;
      })}
      <div class="row"><span class="spacer"></span><button class="btn pri" type="button" data-goto="4">Ir para o destino</button></div>`);
    box.oninput = (e) => {
      const t = e.target;
      const gk = t.dataset.gk;
      if (!gk) return;
      const c = (lot.creatives[gk] ||= {});
      if (t.dataset.ci !== undefined) { (c[t.dataset.cf] ||= [])[Number(t.dataset.ci)] = noDash(t.value) === t.value ? t.value : t.value; }
      else c[t.dataset.cf] = t.value;
      lotTouch(lot);
    };
    box.onchange = (e) => { const t = e.target; if (t.tagName === "SELECT" && t.dataset.gk) { lot.creatives[t.dataset.gk][t.dataset.cf] = t.value; lotTouch(lot); } };
    box.onclick = async (e) => {
      const a = e.target.closest("[data-addf]");
      if (a) { const c = (lot.creatives[a.dataset.g] ||= {}); (c[a.dataset.addf] ||= []).push(""); lotTouch(lot); this.s3(box, acc, lot); return; }
      const r = e.target.closest("[data-regen]");
      if (r) {
        r.disabled = true; r.textContent = "Escrevendo...";
        try { const cp = await writeCopy(lot, acc, r.dataset.regen); Object.assign(lot.creatives[r.dataset.regen], { primary: (cp.primary || []).map(noDash).slice(0, 5), headlines: (cp.headlines || []).map(noDash).slice(0, 5), description: noDash(cp.description || ""), claims: cp.claims || [], copyFlags: cp.flags || [] }); lotTouch(lot); }
        catch (er) { toast((er && (SAMPLE_ERR[er.code] || er.message)) || "Não deu para reescrever.", "bad"); }
        this.s3(box, acc, lot);
        return;
      }
      const g = e.target.closest("[data-goto]");
      if (g) { lot.step = Number(g.dataset.goto); lotTouch(lot); this.lotView($("#view"), acc); }
    };
  },
  // ---------- Step 4: destination ----------
  async s4(box, acc, lot) {
    if (!box) return;
    const st = B.structure[acc.id];
    const err = B.structErr[acc.id];
    const d = lot.dest;
    const cur = acc.currency || "USD";
    if (!st) {
      setHTML(box, err ? h`<div class="err-box"><b>Não deu para ler campanhas, ad sets e anúncios da conta.</b><span>${err}</span><button class="btn sm" type="button" id="st-retry">Tentar de novo</button></div>` : h`<p class="upd spin">Lendo a estrutura da conta (campanhas, ad sets e anúncios)...</p>`);
      const rb = $("#st-retry");
      rb && (rb.onclick = () => { delete B.structErr[acc.id]; this.s4(box, acc, lot); structFor(acc, true).then(() => this.s4($("#lv-step"), acc, lot)); });
      if (!err) structFor(acc).then(() => { if (B.lot === lot && lot.step === 4) this.s4($("#lv-step"), acc, lot); });
      return;
    }
    const camps = st.campaigns.slice().sort(by((c) => (c.effective_status === "ACTIVE" ? 0 : 1)));
    const camp = camps.find((c) => c.id === d.campaignId);
    const setsOf = (cid) => st.adsets.filter((s) => s.campaign_id === cid);
    const adsOf = (sid) => st.ads.filter((a) => a.adset_id === sid);
    const sets = camp ? setsOf(camp.id) : [];
    const minsSum = sets.reduce((s, x) => s + (x.minSpend || 0), 0);
    const minsActive = sets.filter((x) => x.effective_status === "ACTIVE").reduce((s, x) => s + (x.minSpend || 0), 0);
    const newMins = d.path === "into_adset" ? 0 : lot.packs.reduce((s, p) => s + (Number(d.minDaily[p.id]) || 0), 0);
    const cbo = camp && isNum(camp.dailyBudget) ? camp.dailyBudget : null;
    const srcSet = st.adsets.find((s) => s.id === d.copyFromAdset);
    const srcAd = st.ads.find((a) => a.id === d.copyFromAd);
    const srcCopy = srcAd && NS.creatives && NS.creatives[srcAd.creative_id] ? copyOfCreative(NS.creatives[srcAd.creative_id]) : null;
    const setsByCamp = groupBy(st.adsets, (s) => s.campaign_id);
    setHTML(box, h`
      <p class="note">Estrutura lida ${fmtWhen(st.at)} pelo Meta via MCP${st.more && (st.more.campaigns || st.more.adsets || st.more.ads) ? " · o Meta tem mais itens do que os mostrados (limites 60 / 150 / 200)" : ""} · <button class="btn sm ghost" type="button" id="st-ref">${icon("refresh")}Ler de novo</button></p>
      <section class="card"><div class="ch"><h3>Como adicionar</h3></div><div class="cb stack small">
        ${[["new_adset", "Adicionar ad set: um ad set novo por pack na campanha de destino"], ["dup_adset", "Adicionar ad set duplicando um existente: uma cópia por pack, renomeada, com o original intocado"], ["into_adset", "Adicionar ad dentro do ad set: anúncios direto num ad set existente, sem mínimo nem orçamento novo"]].map(([k, l]) => h`<label class="row"><input type="radio" name="dpath" value="${k}" ${d.path === k ? "checked" : ""}> ${l}</label>`)}
      </div></section>
      <section class="card"><div class="ch"><h3>Campanha de destino</h3></div><div class="cb stack">
        <select class="sel" id="ds-camp" aria-label="Campanha de destino"><option value="">${camps.length ? "Escolha a campanha" : "Nenhuma campanha na conta"}</option>${camps.map((c) => h`<option value="${c.id}" ${c.id === d.campaignId ? "selected" : ""}>${c.name} · ${c.effective_status} · ${isNum(c.dailyBudget) ? "CBO " + fmt.money(c.dailyBudget, cur) + "/dia" : isNum(c.lifetimeBudget) ? "total " + fmt.money(c.lifetimeBudget, cur) : "orçamento no ad set"}</option>`)}</select>
        ${d.path !== "new_adset" && camp ? h`<label class="small" for="ds-set">${d.path === "dup_adset" ? "Ad set para duplicar" : "Ad set onde os ads entram"}</label><select class="sel" id="ds-set"><option value="">${sets.length ? "Escolha o ad set" : "Nenhum ad set nesta campanha"}</option>${sets.map((s) => h`<option value="${s.id}" ${s.id === d.adsetId ? "selected" : ""}>${s.name} · ${s.effective_status}${isNum(s.dailyBudget) ? " · " + fmt.money(s.dailyBudget, cur) + "/dia" : ""}${isNum(s.minSpend) ? " · mínimo " + fmt.money(s.minSpend, cur) : ""}</option>`)}</select>` : ""}
        ${d.path === "into_adset" && d.adsetId ? h`<div class="stack small"><b>Anúncios deste ad set</b>${adsOf(d.adsetId).map((a) => h`<button class="pop-item" type="button" data-showad="${a.id}" style="border:1px solid var(--line)">${a.name} <small>${a.effective_status}</small></button>`)}${!adsOf(d.adsetId).length ? h`<p class="note">Nenhum anúncio neste ad set.</p>` : ""}<div id="ds-adcopy"></div></div>` : ""}
      </div></section>
      <section class="card"><div class="ch"><h3>Copy duplicada de um anúncio</h3><span class="note">${lot.brief.copySource === "duplicate" ? "fonte escolhida no passo 1" : "opcional: troca a fonte da copy"}</span></div><div class="cb stack">
        <select class="sel" id="ds-csrcset" aria-label="Ad set de origem"><option value="">Ad set de origem</option>${Object.entries(setsByCamp).map(([cid, ss]) => { const c = st.campaigns.find((x) => x.id === cid); return h`<optgroup label="${c ? c.name : cid}">${ss.map((s) => h`<option value="${s.id}" ${s.id === d.copyFromAdset ? "selected" : ""}>${s.name} (${adsOf(s.id).length} anúncio(s))</option>`)}</optgroup>`; })}</select>
        ${srcSet ? h`<select class="sel" id="ds-csrcad" aria-label="Anúncio de origem"><option value="">Anúncio daquele ad set</option>${adsOf(srcSet.id).map((a) => h`<option value="${a.id}" ${a.id === d.copyFromAd ? "selected" : ""}>${a.name} · ${a.effective_status}</option>`)}</select>` : ""}
        ${srcAd ? (srcCopy ? h`<div class="copy-box small">${srcCopy.primary.map((p, i) => h`<div><b>Primary ${i + 1}:</b>\n${p}</div>`)}${srcCopy.headlines.length ? h`<div><b>Headlines:</b> ${srcCopy.headlines.join(" | ")}</div>` : ""}<div><b>Description:</b> ${srcCopy.description || "-"}</div><div><b>URL:</b> ${srcCopy.url || "-"}</div><div><b>UTMs:</b> ${srcCopy.utm || "-"}</div><div><b>CTA:</b> ${srcCopy.cta || "-"}</div></div>
          <div class="row"><button class="btn sm pri" type="button" id="ds-usecopy">Usar esta copy nos novos ads</button><label class="row small"><input type="checkbox" id="ds-useurl" checked> Trazer URL e UTMs</label></div>` : h`<p class="upd spin">Lendo a copy do anúncio...</p>`) : ""}
      </div></section>
      ${d.path !== "into_adset" ? h`<section class="card"><div class="ch"><h3>Mínimo diário e orçamento por ad set novo</h3><span class="note">vazio = sem mínimo</span></div><div class="cb stack">
        ${lot.packs.map((p) => h`<div class="fgrid"><div class="fld"><span class="lab">${p.name}</span><span class="note">${p.groups.length} criativo(s)</span></div><div class="fld"><label>Mínimo diário (${cur})</label><input class="inp num" inputmode="decimal" data-min="${p.id}" value="${d.minDaily[p.id] ?? ""}"></div><div class="fld"><label>Orçamento diário do ad set (${cur}, só sem CBO)</label><input class="inp num" inputmode="decimal" data-bud="${p.id}" value="${d.budget[p.id] ?? ""}"></div></div>`)}
        ${camp ? h`<div class="${cbo !== null && minsSum + newMins > cbo ? "err-box" : "info-box"} small"><b>Inventário de mínimos da campanha</b><span>Mínimos de todos os ad sets lidos (ativos, pausados e arquivados que o Meta devolve): ${fmt.money(minsSum, cur)} (ativos ${fmt.money(minsActive, cur)}). Novos do lote: ${fmt.money(newMins, cur)}. Total: ${fmt.money(minsSum + newMins, cur)}${cbo !== null ? ` contra o CBO de ${fmt.money(cbo, cur)}/dia` : ""}.</span>${cbo !== null && minsSum + newMins > cbo ? h`<span>A soma passa do orçamento: o Meta recusa (erro 1885648). Opções: publicar sem mínimo, mínimo menor, orçamento maior ou limpar mínimo de ad set pausado antigo (com aprovação).</span>` : h`<span>Mesmo cabendo, mínimos escondidos em ad sets antigos podem bloquear. Confira no Ads Manager antes de ativar.</span>`}</div>` : ""}
      </div></section>` : ""}
      <section class="card"><div class="ch"><h3>URL, UTMs e CTA</h3></div><div class="cb form">
        <div class="row small">${[["keep", "Manter a do destino ou do anúncio escolhido"], ["new", "URL nova"]].map(([k, l]) => h`<label class="row"><input type="radio" name="durl" value="${k}" ${d.urlMode === k ? "checked" : ""}> ${l}</label>`)}</div>
        <div class="fgrid"><div class="fld"><label for="ds-url">URL</label><input class="inp" id="ds-url" value="${d.url}" placeholder="https://"></div><div class="fld"><label for="ds-utm">UTMs</label><input class="inp" id="ds-utm" value="${d.utm}" placeholder="utm_source=..."></div><div class="fld"><label for="ds-cta">CTA</label><select class="sel" id="ds-cta"><option value="">Manter a do destino</option>${CTAS.map((c) => h`<option ${d.cta === c ? "selected" : ""}>${c}</option>`)}</select></div></div>
      </div></section>
      <section class="card"><div class="ch"><h3>Identidade, beneficiário e pagador</h3></div><div class="cb form">
        <div class="fgrid"><div class="fld"><label for="ds-page">Página do Facebook</label><select class="sel" id="ds-page"><option value="">Lendo as páginas...</option></select></div><div class="fld"><label for="ds-ig">Instagram</label><select class="sel" id="ds-ig"><option value="">Lendo as contas do Instagram...</option></select></div><div class="fld"><label for="ds-part">Identidade de parceria (partnership, opcional)</label><input class="inp" id="ds-part" value="${d.partnership}" placeholder="@criador ou id"></div></div>
        <p class="note" id="ds-idhint">Lendo a página e o Instagram dos anúncios da conta...</p>
        <div class="fgrid"><div class="fld"><label for="ds-ben">Beneficiário</label><input class="inp" id="ds-ben" value="${d.beneficiary}"><span class="hint">Exigido para entrega nos EUA. Nas contas da Copper Rock o Gabriel já usou Copper Rock Marketing.</span></div><div class="fld"><label for="ds-pay">Pagador</label><input class="inp" id="ds-pay" value="${d.payer}"></div></div>
      </div></section>
      <div class="row"><span class="spacer"></span><button class="btn pri" type="button" data-goto="5">Ir para a revisão</button></div>`);
    // identity reads (read-only tools)
    this.identity(acc, lot);
    if (srcAd && !srcCopy && srcAd.creative_id) VIEWS.conta.loadCreatives(acc, [srcAd.creative_id]).then(() => { if (B.lot === lot && lot.step === 4) this.s4($("#lv-step"), acc, lot); });
    // phase 2: copy of the ads of the chosen ad set, in the background
    if (d.adsetId && d.path === "into_adset") VIEWS.conta.loadCreatives(acc, adsOf(d.adsetId).map((a) => a.creative_id));
    box.onchange = (e) => {
      const t = e.target;
      if (t.name === "dpath") { d.path = t.value; lotTouch(lot); this.s4(box, acc, lot); }
      else if (t.id === "ds-camp") { d.campaignId = t.value; d.adsetId = ""; lotTouch(lot); this.s4(box, acc, lot); }
      else if (t.id === "ds-set") { d.adsetId = t.value; lotTouch(lot); this.s4(box, acc, lot); }
      else if (t.id === "ds-csrcset") { d.copyFromAdset = t.value; d.copyFromAd = ""; lotTouch(lot); this.s4(box, acc, lot); }
      else if (t.id === "ds-csrcad") { d.copyFromAd = t.value; lotTouch(lot); this.s4(box, acc, lot); }
      else if (t.name === "durl") { d.urlMode = t.value; lotTouch(lot); }
      else if (t.id === "ds-cta") { d.cta = t.value; lotTouch(lot); }
      else if (t.id === "ds-page") { d.pageId = t.value; d.igId = ""; d.identitySource = "escolhida por você"; lotTouch(lot); this.identity(acc, lot); }
      else if (t.id === "ds-ig") { d.igId = t.value; d.identitySource = "escolhida por você"; lotTouch(lot); }
    };
    box.oninput = (e) => {
      const t = e.target;
      if (t.dataset.min) d.minDaily[t.dataset.min] = parseInput(t.value);
      else if (t.dataset.bud) d.budget[t.dataset.bud] = parseInput(t.value);
      else if (t.id === "ds-url") d.url = t.value.trim();
      else if (t.id === "ds-utm") d.utm = t.value.trim();
      else if (t.id === "ds-part") d.partnership = t.value.trim();
      else if (t.id === "ds-ben") d.beneficiary = t.value.trim();
      else if (t.id === "ds-pay") d.payer = t.value.trim();
      else return;
      lotTouch(lot);
    };
    box.onclick = async (e) => {
      if (e.target.closest("#st-ref")) { B.structure[acc.id] = null; if (B.idn) delete B.idn[acc.id]; this.s4(box, acc, lot); await structFor(acc, true); this.s4($("#lv-step"), acc, lot); return; }
      const sa = e.target.closest("[data-showad]");
      if (sa) {
        const ad = st.ads.find((a) => a.id === sa.dataset.showad);
        const out = $("#ds-adcopy");
        setHTML(out, h`<p class="upd spin">Lendo a copy...</p>`);
        await VIEWS.conta.loadCreatives(acc, [ad.creative_id]);
        const cp = copyOfCreative(NS.creatives[ad.creative_id]);
        if (!cp || !cp.primary.length) { setHTML(out, h`<div class="warn-box">[MISSING: copy do anúncio escolhido não lida]</div>`); return; }
        setHTML(out, h`<div class="copy-box small">${cp.primary.map((p, i) => h`<div><b>Primary ${i + 1}:</b>\n${p}</div>`)}<div><b>Headlines:</b> ${cp.headlines.join(" | ") || "-"}</div><div><b>Description:</b> ${cp.description || "-"}</div><div><b>URL:</b> ${cp.url || "-"}</div><div><b>UTMs:</b> ${cp.utm || "-"}</div></div><button class="btn sm pri" type="button" id="ds-usethis">Usar esta copy nos novos ads</button>`);
        $("#ds-usethis").onclick = () => { this.applyCopy(lot, cp, true, ad); this.s4($("#lv-step"), acc, lot); };
        return;
      }
      if (e.target.id === "ds-usecopy" && srcCopy) { this.applyCopy(lot, srcCopy, $("#ds-useurl").checked, srcAd); this.s4(box, acc, lot); return; }
      const g = e.target.closest("[data-goto]");
      if (g) { lot.step = Number(g.dataset.goto); lotTouch(lot); this.lotView($("#view"), acc); }
    };
  },
  applyCopy(lot, cp, withUrl, ad) {
    for (const gk of Object.keys(groupsOf(lot))) {
      const c = (lot.creatives[gk] ||= {});
      c.original = { primary: cp.primary.slice(), headlines: cp.headlines.slice(), description: cp.description };
      Object.assign(c, { primary: cp.primary.slice(), headlines: cp.headlines.slice(), description: cp.description, claims: c.claims || [], copyFlags: [`Copy duplicada de "${ad ? ad.name : "anúncio"}" sem reescrever. Confira se ela conversa com o criativo novo, o site e a persona.`] });
    }
    lot.brief.copySource = "duplicate";
    lot.dest.copyFromAd = ad ? ad.id : lot.dest.copyFromAd;
    if (withUrl) { lot.dest.url = cp.url || lot.dest.url; lot.dest.utm = cp.utm || lot.dest.utm; lot.dest.cta = cp.cta || lot.dest.cta; lot.dest.urlMode = "keep"; }
    lotTouch(lot);
    toast("Copy aplicada em todos os criativos do lote (editável no passo 3).");
  },
  // Identity is read from the source: the page and Instagram the account's own ads use (creatives carry
  // page_id and instagram_user_id). The Instagram list of the user only names them (it spans every client).
  async identity(acc, lot) {
    const d = lot.dest;
    const hint = (t) => { const el = $("#ds-idhint"); if (el) el.textContent = t; };
    const fill = (sel, items, val, empty) => { const el = $(sel); if (!el) return; setHTML(el, [h`<option value="">${items.length ? "Escolha" : empty}</option>`, ...items.map(([v, l]) => h`<option value="${v}" ${v === val ? "selected" : ""}>${l}</option>`)].map(String).join("")); };
    B.idn ||= {};
    try {
      if (!B.idn[acc.id]) {
        const st = await structFor(acc);
        const ads = ((st && st.ads) || []).filter((a) => a.creative_id).sort(by((a) => a.spend || 0, -1));
        const crIds = uniq(ads.map((a) => a.creative_id)).slice(0, 100);
        const [pg, crs] = await Promise.all([
          meta.call("ads_get_ad_account_pages", meta.base({ ad_account_id: acc.id, limit: 50 }), { acc: acc.id, what: "páginas", cache: meta.cacheFor(86400000) }),
          crIds.length ? meta.readCreatives(crIds, { acc: acc.id, fields: ["id", "page_id", "instagram_user_id", "partnership_ad_format"] }) : [],
        ]);
        const igs = [];
        let cursor = null;
        for (let pgN = 0; pgN < 3; pgN++) {
          const r = await meta.call("ads_get_ig_accounts", meta.base({ ad_account_id: acc.id, limit: 25, ...(cursor ? { cursor } : {}) }), { acc: acc.id, what: "Instagram", cache: meta.cacheFor(86400000) });
          let list = r.payload.ig_accounts;
          if (typeof list === "string") { try { list = jparse(list); } catch { list = []; } }
          for (const x of list || []) igs.push({ id: String(x.id), username: x.username || "", pageId: x.page_id !== undefined && x.page_id !== null ? String(x.page_id) : "" });
          cursor = r.payload.next_cursor;
          if (!cursor) break;
        }
        const adByCr = {};
        for (const a of ads) (adByCr[a.creative_id] ||= []).push(a);
        const uses = [];
        for (const c of crs) for (const a of adByCr[c.id] || []) uses.push({ adset: a.adset_id, page: c.page_id ? String(c.page_id) : "", ig: c.instagram_user_id ? String(c.instagram_user_id) : "", partnership: !!c.partnership_ad_format });
        B.idn[acc.id] = { pages: (pg.payload.pages || []).map((p) => ({ id: String(p.page_id), name: p.page_name || "" })), igs, uses, at: Date.now() };
      }
      const I = B.idn[acc.id];
      const scope = (d.adsetId && I.uses.some((u) => u.adset === d.adsetId)) ? I.uses.filter((u) => u.adset === d.adsetId) : I.uses;
      const count = (arr, k) => { const m = {}; for (const u of arr) if (u[k]) m[u[k]] = (m[u[k]] || 0) + 1; return Object.entries(m).sort((a, b) => b[1] - a[1]); };
      const pageCounts = count(scope, "page");
      const pageName = (id) => (I.pages.find((p) => p.id === id) || {}).name;
      const pageIds = uniq([...pageCounts.map(([id]) => id), ...I.pages.map((p) => p.id)]);
      let source = "";
      if (!d.pageId) {
        if (pageCounts.length) { d.pageId = pageCounts[0][0]; source = `página lida de ${pageCounts[0][1]} anúncio(s)${scope !== I.uses ? " do ad set escolhido" : " da conta"}`; }
        else if (I.pages.length === 1) { d.pageId = I.pages[0].id; source = "a única página que esta conta já promoveu"; }
      }
      const igOfPage = scope.filter((u) => u.page === d.pageId);
      const igCounts = count(igOfPage.length ? igOfPage : scope, "ig");
      const paired = I.igs.filter((x) => x.pageId && x.pageId === d.pageId);
      const igIds = uniq([...igCounts.map(([id]) => id), ...paired.map((x) => x.id)]);
      const igName = (id) => { const x = I.igs.find((y) => y.id === id); return x && x.username ? "@" + x.username : `Instagram ${id}`; };
      if (!d.igId && igIds.length) {
        if (igCounts.length) { d.igId = igCounts[0][0]; source += `${source ? "; " : ""}Instagram lido de ${igCounts[0][1]} anúncio(s)`; }
        else if (paired.length === 1) { d.igId = paired[0].id; source += `${source ? "; " : ""}Instagram ligado a esta página`; }
      }
      if (source) { d.identitySource = source; lotTouch(lot); }
      fill("#ds-page", pageIds.map((id) => { const c = pageCounts.find((x) => x[0] === id); return [id, `${pageName(id) || "Página " + id}${c ? ` · em ${c[1]} anúncio(s)` : ""}`]; }), d.pageId, "Nenhuma página nos anúncios nem promovida por esta conta");
      fill("#ds-ig", igIds.map((id) => { const c = igCounts.find((x) => x[0] === id); return [id, `${igName(id)}${c ? ` · em ${c[1]} anúncio(s)` : " · ligado à página"}`]; }), d.igId, d.pageId ? "Nenhum Instagram nos anúncios desta página" : "Escolha a página primeiro");
      const part = scope.filter((u) => u.partnership).length;
      hint(`${d.identitySource ? "Preenchido sozinho: " + d.identitySource + ". " : ""}Lido de ${I.uses.length} anúncio(s) da conta em ${fmtWhen(I.at)}.${part ? ` ${part} deles são anúncios de parceria.` : ""} Só aparecem a página e os Instagram que esta conta já usa.`);
    } catch (e) {
      fill("#ds-page", d.pageId ? [[d.pageId, "Página " + d.pageId]] : [], d.pageId, "Não deu para ler: " + ((e && e.message) || "erro"));
      fill("#ds-ig", d.igId ? [[d.igId, "Instagram " + d.igId]] : [], d.igId, "Não deu para ler");
      hint("A leitura da identidade falhou. Tente de novo pelo botão Ler de novo, no alto deste passo.");
    }
  },
  // ---------- Step 5: review + checklist ----------
  s5(box, acc, lot) {
    const groups = groupsOf(lot);
    const keys = Object.keys(groups);
    const d = lot.dest;
    const st = B.structure[acc.id];
    const camp = st && st.campaigns.find((c) => c.id === d.campaignId);
    const aset = st && st.adsets.find((s) => s.id === d.adsetId);
    const cur = acc.currency || "USD";
    const inPack = new Set(lot.packs.flatMap((p) => p.groups));
    const claims = keys.flatMap((gk) => (lot.creatives[gk] && lot.creatives[gk].claims) || []);
    const unsupported = claims.filter((c) => c.status === "UNSUPPORTED");
    const confirm = claims.filter((c) => c.status === "REQUIRES CONFIRMATION");
    const copyAll = keys.every((gk) => { const c = lot.creatives[gk] || {}; return (c.primary || []).filter((x) => String(x).trim()).length > 0; });
    const url = d.url || "";
    const badUrl = !url ? d.urlMode === "new" : /example|placeholder|lorem|google\.com|^https?:\/\/(www\.)?$/i.test(url) || !/^https:\/\//i.test(url);
    const sets = camp ? st.adsets.filter((s) => s.campaign_id === camp.id) : [];
    const minsSum = sets.reduce((s, x) => s + (x.minSpend || 0), 0);
    const newMins = d.path === "into_adset" ? 0 : lot.packs.reduce((s, p) => s + (Number(d.minDaily[p.id]) || 0), 0);
    const cbo = camp && isNum(camp.dailyBudget) ? camp.dailyBudget : null;
    const aiOk = lot.aiMode && (lot.aiMode !== "per_file" || lot.files.every((f) => f.ai === true || f.ai === false));
    const C = (ok, label, detail, warn) => ({ ok, label, detail, warn });
    const checks = [
      C(lot.files.length > 0, "Criativos soltos no lote", `${lot.files.length} arquivo(s), ${keys.length} criativo(s)`),
      C(keys.length > 0 && keys.every((g) => inPack.has(g)), "Todos os criativos em packs", `${keys.filter((g) => !inPack.has(g)).length} fora de pack`),
      C(copyAll, "Copy em todos os criativos", copyAll ? "ok" : "falta copy em algum criativo"),
      C(!!lot.brief.copySource && (lot.brief.copySource !== "duplicate" || !!d.copyFromAd), "Fonte da copy", { framework: "framework", pasted: "colada ou falada", duplicate: d.copyFromAd ? "duplicada de um anúncio nomeado" : "duplicada, mas o anúncio não foi escolhido" }[lot.brief.copySource]),
      C(!unsupported.length, "QC de claims", `${unsupported.length} UNSUPPORTED (bloqueia) · ${confirm.length} aguardando confirmação${!claims.length ? " · sem tabela QC" : ""}`, !claims.length || confirm.length > 0),
      C(!!camp, "Campanha de destino resolvida", camp ? camp.name : "escolha no passo 4"),
      C(d.path === "new_adset" || !!aset, "Ad set resolvido (quando o caminho exige)", d.path === "new_adset" ? "não precisa" : aset ? aset.name : "escolha no passo 4"),
      C(!badUrl, "URL real", url ? url : d.urlMode === "keep" ? "mantém a do destino (conferir na construção)" : "falta a URL", d.urlMode === "keep" && !url),
      C(cbo === null || minsSum + newMins <= cbo, "Mínimos contra o CBO", camp ? `${fmt.money(minsSum, cur)} já na campanha + ${fmt.money(newMins, cur)} novos${cbo !== null ? ` contra ${fmt.money(cbo, cur)}` : " (sem CBO)"}` : "-", true),
      C(!!aiOk, "IA confirmada por criativo", lot.aiMode ? { none: "nenhum com IA", all: "todos com IA", per_file: "arquivo por arquivo" }[lot.aiMode] : "falta a declaração"),
      C(true, "Briefing falado aplicado e revisado", lot.brief.voice.length ? `${lot.brief.voice.length} trecho(s): confira as REQUIRES CONFIRMATION` : "sem briefing falado"),
      C(true, "Multi-advertiser desligado", "será enviado OPT_OUT e conferido na leitura de volta; se a rota não deixar conferir, fica marcado", true),
      C(true, "Enhancements Advantage+ e Related media desligados", "todos, item a item, na construção", true),
      C(!!d.pageId || !!d.partnership, "Identidade (página e Instagram, ou parceria)", d.partnership ? `parceria: ${d.partnership} (anúncio de parceria tem rota própria na construção)` : d.pageId ? `página ${d.pageId}${d.igId ? ` · Instagram ${d.igId}` : " · sem Instagram escolhido"}` : "escolha a página no passo 4", !!d.partnership || (!!d.pageId && !d.igId)),
      C(!!d.beneficiary && !!d.payer, "Beneficiário e pagador resolvidos", d.beneficiary && d.payer ? `${d.beneficiary} / ${d.payer}` : "preencha no passo 4"),
      C(true, "Tudo nasce pausado", "nada é ativado sem aprovação"),
    ];
    const blocked = checks.filter((c) => !c.ok);
    const toCheck = checks.filter((c) => c.ok && c.warn);
    const fileLine = (gk) => groups[gk].map((f) => `${f.name} (${f.ratio})`).join(", ");
    setHTML(box, h`
      <section class="card"><div class="ch"><h3>Mapeamento do lote</h3></div><div class="cb stack small">
        <div><b>Conta:</b> ${accLabel(acc)} · <b>Caminho:</b> ${{ new_adset: "ad set novo por pack", dup_adset: "duplicar ad set existente", into_adset: "anúncios dentro de um ad set" }[d.path]} · <b>Campanha:</b> ${camp ? camp.name : "-"}${aset ? h` · <b>Ad set:</b> ${aset.name}` : ""}</div>
        ${lot.packs.map((p) => h`<div class="copy-box"><b>${d.path === "into_adset" ? (aset ? aset.name : "Ad set existente") : p.name}</b> · ${p.stage} · ${p.groups.length} anúncio(s)${d.path !== "into_adset" && isNum(d.minDaily[p.id]) ? ` · mínimo ${fmt.money(d.minDaily[p.id], cur)}` : ""}${p.groups.map((gk) => { const c = lot.creatives[gk] || {}; return h`\n- ${c.adName || groups[gk][0].name.replace(/\.[^.]+$/, "")}: ${fileLine(gk)} · ${(c.primary || []).length} primary, ${(c.headlines || []).length} headlines${c.description ? ", 1 description" : ""}`; })}</div>`)}
        <div><b>CTA:</b> ${d.cta || "o do destino"} · <b>URL:</b> ${d.url || "a do destino"} · <b>UTMs:</b> ${d.utm || "as do destino"}</div>
        <div><b>Identidade:</b> página ${d.pageId || "-"} · Instagram ${d.igId || "-"}${d.partnership ? ` · parceria ${d.partnership}` : ""} · <b>Beneficiário/pagador:</b> ${d.beneficiary || "-"} / ${d.payer || "-"}</div>
      </div></section>
      <section class="card"><div class="ch"><h3>Checklist</h3><span class="chip ${blocked.length ? "bad" : toCheck.length ? "warn" : "good"}">${blocked.length ? `${blocked.length} item(ns) bloqueando` : toCheck.length ? `sem bloqueio · ${toCheck.length} para conferir` : "tudo certo"}</span></div><div class="cb stack small">
        ${checks.map((c) => h`<div class="row" style="align-items:flex-start"><span class="st ${!c.ok ? "red" : c.warn ? "yellow" : "green"}" style="flex:none">${icon(!c.ok ? "x" : c.warn ? "alert" : "check")}${!c.ok ? "Falta" : c.warn ? "Conferir" : "Ok"}</span><span><b>${c.label}</b><br><span class="muted">${c.detail || ""}</span></span></div>`)}
        ${(lot.flags || []).length ? h`<div class="warn-box">${lot.flags.map((f) => h`<span>${f}</span>`)}</div>` : ""}
      </div></section>
      <div class="row"><button class="btn pri" type="button" id="rv-ready">Salvar como pronto</button><button class="btn" type="button" id="rv-json">${icon("download")}Exportar plano (JSON)</button><button class="btn" type="button" id="rv-txt">Copiar o plano para o Claude</button>
        <button class="btn" type="button" disabled title="Liberar na fase de escrita, com aprovação do Gabriel">Construir pausado</button><button class="btn" type="button" disabled title="Liberar na fase de escrita, com aprovação do Gabriel">Publicar</button></div>
      <p class="note">"Construir pausado" e "Publicar": liberar na fase de escrita, com aprovação do Gabriel. Nada deste lote foi enviado ao Meta.</p>`);
    const planText = () => {
      const lines = [`Plano de lote do NorthScale Dashboard (NÃO publicar sem aprovação do Gabriel; tudo pausado).`, `Conta: ${accLabel(acc)} (ad_account_id ${acc.id}). Caminho: ${d.path}. Campanha: ${camp ? `${camp.name} (${camp.id})` : "-"}.${aset ? ` Ad set: ${aset.name} (${aset.id}).` : ""}`, `Declaração de IA: ${lot.aiMode}${lot.aiMode === "per_file" ? " - " + lot.files.map((f) => `${f.name}: ${f.ai ? "com IA" : "sem IA"}`).join("; ") : ""}.`, `Beneficiário/pagador: ${d.beneficiary || "-"} / ${d.payer || "-"}. Página: ${d.pageId || "-"}. Instagram: ${d.igId || "-"}.${d.partnership ? ` Parceria: ${d.partnership}.` : ""}`, `URL: ${d.url || "a do destino"}. UTMs: ${d.utm || "as do destino"}. CTA: ${d.cta || "o do destino"}.`, `Regras: tudo nasce PAUSADO; multi-advertiser OPT_OUT e conferido; todas as Advantage+ creative enhancements e Related media desligadas; não reutilizar Pack#; inventário de mínimos antes de ativar; relatório detalhado + versão simples.`, ""];
      for (const p of lot.packs) {
        lines.push(`## ${d.path === "into_adset" ? (aset ? aset.name : "ad set existente") : p.name} (${p.stage})${isNum(d.minDaily[p.id]) ? ` mínimo ${d.minDaily[p.id]}` : ""}`);
        for (const gk of p.groups) {
          const c = lot.creatives[gk] || {};
          lines.push(`### Anúncio: ${c.adName || groups[gk][0].name}`, `Arquivos: ${groups[gk].map((f) => `${f.name} (${f.ratio}, asset /_blob/${f.id})`).join("; ")}`);
          (c.primary || []).forEach((t, i) => lines.push(`Primary ${i + 1}:\n${t}`));
          (c.headlines || []).forEach((t, i) => lines.push(`Headline ${i + 1}: ${t}`));
          lines.push(`Description: ${c.description || "-"}`, `Claims: ${(c.claims || []).map((x) => `${x.claim} [${x.status}]`).join(" | ") || "sem tabela QC"}`, "");
        }
      }
      return lines.join("\n");
    };
    $("#rv-ready").onclick = () => { lot.status = blocked.length ? "rascunho" : "pronto"; lotTouch(lot); toast(blocked.length ? "Ainda há itens bloqueando: o lote ficou como rascunho." : "Lote salvo como pronto."); this.lotView($("#view"), acc); };
    $("#rv-json").onclick = async () => {
      const dl = await capUse("downloads");
      if (!dl) { toast("Baixar arquivos não está disponível nesta visualização.", "bad"); return; }
      try { await dl.save({ filename: `lote-${slug(accLabel(acc))}-${slug(lot.title)}.json`, data: JSON.stringify({ ...lot, checklist: checks, exportedAt: new Date().toISOString() }, null, 2) }); } catch (e) { if (e && e.code !== "declined") toast("Não deu para baixar.", "bad"); }
    };
    $("#rv-txt").onclick = async () => {
      const t = planText();
      try { await navigator.clipboard.writeText(t); toast("Plano copiado. Cole numa conversa com o Claude quando a fase de escrita for aprovada."); }
      catch { openModal(h`${mhead("Plano do lote")}<div class="mbody"><textarea class="inp" style="min-height:60vh" readonly>${t}</textarea></div>`, { wide: true }); }
    };
  },
  onAcc() {},
});
bus.on("acc-pick", (id) => { if (currentKey === "ad-builder") { ST.ui.builder = { accId: id, lotId: null }; saveUi(); VIEWS["ad-builder"].render($("#view")); } });
