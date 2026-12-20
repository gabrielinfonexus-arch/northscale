/* Shared UI: toasts, modal, popovers, pickers, status pill, tooltip and charts. */

const toast = (NS.toast = (msg, kind = "") => {
  const box = $("#toasts");
  const el = document.createElement("div");
  el.className = "toast " + kind;
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.remove(), kind === "bad" ? 7000 : 3800);
});

// ---------- modal ----------
let modalReturn = null;
const openModal = (NS.openModal = (html, o = {}) => {
  const m = $("#modal");
  modalReturn = document.activeElement;
  m.dataset.theme = $("#app").dataset.theme || "";
  setHTML(m, h`<div class="mbox ${o.wide ? "wide" : ""}" role="document">${html}</div>`);
  m.hidden = false;
  m.onclick = (e) => { if (e.target === m && !o.sticky) closeModal(); };
  const f = m.querySelector("[autofocus]") || m.querySelector("button,input,select,textarea,a[href]");
  f && f.focus();
  NS.modalOpen = true;
  return m.firstElementChild;
});
const closeModal = (NS.closeModal = () => {
  const m = $("#modal");
  if (m.hidden) return;
  m.querySelectorAll("video").forEach((v) => v.pause());
  m.hidden = true;
  setHTML(m, "");
  NS.modalOpen = false;
  bus.emit("modal:closed");
  modalReturn && modalReturn.focus && modalReturn.focus();
});
const mhead = (title, extra = "") => h`<div class="mhead"><h2>${title}</h2>${extra}<button class="icon-btn" type="button" data-close aria-label="Fechar">${icon("close")}</button></div>`;
document.addEventListener("click", (e) => {
  if (e.target.closest("[data-close]")) closeModal();
  if (e.target.closest("[data-reload]")) location.reload();
});

// ---------- popover ----------
let popAnchor = null;
const closePop = (NS.closePop = () => {
  const p = $("#pop");
  if (p.hidden) return;
  p.hidden = true;
  setHTML(p, "");
  popAnchor && popAnchor.setAttribute("aria-expanded", "false");
  popAnchor && popAnchor.focus();
  popAnchor = null;
});
const openPop = (NS.openPop = (anchor, html, onReady) => {
  const p = $("#pop");
  if (!p.hidden && popAnchor === anchor) return closePop();
  closePop();
  popAnchor = anchor;
  anchor.setAttribute("aria-expanded", "true");
  p.dataset.theme = $("#app").dataset.theme || "";
  setHTML(p, html);
  p.hidden = false;
  const r = anchor.getBoundingClientRect();
  const pw = Math.min(p.offsetWidth, innerWidth - 24);
  let left = Math.min(r.left, innerWidth - pw - 12);
  left = Math.max(12, left);
  let top = r.bottom + 6;
  if (top + p.offsetHeight > innerHeight - 12) top = Math.max(12, r.top - p.offsetHeight - 6);
  p.style.left = left + "px";
  p.style.top = top + "px";
  onReady && onReady(p);
  const f = p.querySelector("[autofocus]") || p.querySelector("button,input");
  f && f.focus();
});
document.addEventListener("pointerdown", (e) => {
  const p = $("#pop");
  if (!p.hidden && !p.contains(e.target) && !(popAnchor && popAnchor.contains(e.target))) closePop();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") { if (!$("#pop").hidden) closePop(); else if (!$("#modal").hidden) closeModal(); }
});
addEventListener("resize", () => closePop());

// ---------- status ----------
const pill = (NS.pill = (st, o = {}) => {
  if (!st) return "";
  const ic = STATUS_META[st.cls]?.icon || "minus";
  return h`<span class="st ${st.neutral ? "neutral" : st.cls}" title="${o.noTitle ? "" : st.reason || ""}">${icon(st.neutral ? "minus" : ic)}${st.label}</span>`;
});
const badges = (list) => (list || []).map((b) => h`<span class="badge-x ${b.k === "win" ? "win" : b.k === "cut" ? "cut" : b.k === "watch" ? "watch" : ""}" title="${b.tip || ""}">${b.label}</span>`);

// ---------- pickers ----------
function accountPicker(btn, current, onPick, o = {}) {
  const list = ST.accounts;
  const groups = groupBy(list, (a) => a.client || "Sem cliente");
  const render = (q) => {
    const ql = q.trim().toLowerCase();
    const parts = [];
    if (o.allowAll) parts.push(h`<button class="pop-item" type="button" data-acc=""><span class="ck">${!current ? "✓" : ""}</span>Todas as contas</button>`);
    for (const [g, arr] of Object.entries(groups)) {
      const items = arr.filter((a) => !ql || [accLabel(a), a.metaName, a.domain, a.id].some((s) => String(s || "").toLowerCase().includes(ql)));
      if (!items.length) continue;
      parts.push(h`<p class="pop-grp">${g}</p>`);
      for (const a of items) parts.push(h`<button class="pop-item" type="button" data-acc="${a.id}"><span class="ck">${a.id === current ? "✓" : ""}</span><span>${accLabel(a)}</span><small>${a.type === "ecommerce" ? "E-com" : "Lead"}</small></button>`);
    }
    return parts.length ? parts : [h`<p class="pop-item muted">Nenhuma conta encontrada</p>`];
  };
  openPop(btn, h`<div class="pop-search"><input class="inp" type="search" placeholder="Buscar conta" aria-label="Buscar conta" autofocus></div><div class="pop-list">${render("")}</div>`, (p) => {
    const inp = p.querySelector("input");
    inp.oninput = () => setHTML(p.querySelector(".pop-list"), render(inp.value).map(String).join(""));
    p.onclick = (e) => {
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      closePop();
      onPick(b.dataset.acc || null);
    };
  });
}
function periodPicker(btn, o = {}) {
  const cur = ST.ui.period;
  const opts = o.noToday ? PERIODS.filter((p) => p.k !== "today") : PERIODS;
  const c = ST.ui.custom || {};
  openPop(btn, h`${opts.map((p) => h`<button class="pop-item" type="button" data-p="${p.k}"><span class="ck">${cur === p.k ? "✓" : ""}</span>${p.label}</button>`)}
    <div class="pop-foot"><b class="small">Personalizado</b><div class="row"><input class="inp" type="date" id="pp-s" value="${c.since || ""}" aria-label="Início"><input class="inp" type="date" id="pp-u" value="${c.until || ""}" aria-label="Fim"></div><button class="btn sm pri" type="button" id="pp-go">Aplicar</button><p class="note">Dias completos no fuso da conta.</p></div>`, (p) => {
    p.onclick = (e) => {
      const b = e.target.closest("[data-p]");
      if (b) { closePop(); ST.ui.period = b.dataset.p; saveUi(); bus.emit("period"); return; }
      if (e.target.id === "pp-go") {
        const s = p.querySelector("#pp-s").value, u = p.querySelector("#pp-u").value;
        if (!s || !u || s > u) { toast("Escolha um início e um fim válidos.", "bad"); return; }
        ST.ui.custom = { since: s, until: u };
        ST.ui.period = "custom";
        saveUi();
        closePop();
        bus.emit("period");
      }
    };
  });
}
function cmpPicker(btn) {
  const cur = ST.ui.cmp;
  const c = ST.ui.cmpCustom || {};
  const opts = [["prev", "Período anterior (mesma duração)"], ["yoy", "Mesmo período do ano passado"], ["none", "Sem comparação"]];
  openPop(btn, h`${opts.map(([k, l]) => h`<button class="pop-item" type="button" data-c="${k}"><span class="ck">${cur === k ? "✓" : ""}</span>${l}</button>`)}
    <div class="pop-foot"><b class="small">Comparar com um período personalizado</b><div class="row"><input class="inp" type="date" id="cp-s" value="${c.since || ""}" aria-label="Início"><input class="inp" type="date" id="cp-u" value="${c.until || ""}" aria-label="Fim"></div><button class="btn sm pri" type="button" id="cp-go">Aplicar</button></div>`, (p) => {
    p.onclick = (e) => {
      const b = e.target.closest("[data-c]");
      if (b) { closePop(); ST.ui.cmp = b.dataset.c; saveUi(); bus.emit("period"); return; }
      if (e.target.id === "cp-go") {
        const s = p.querySelector("#cp-s").value, u = p.querySelector("#cp-u").value;
        if (!s || !u || s > u) { toast("Escolha um início e um fim válidos.", "bad"); return; }
        ST.ui.cmpCustom = { since: s, until: u };
        ST.ui.cmp = "custom";
        saveUi();
        closePop();
        bus.emit("period");
      }
    };
  });
}
const periodLabel = () => (ST.ui.period === "custom" && ST.ui.custom ? `${fmtD(ST.ui.custom.since)} a ${fmtD(ST.ui.custom.until)}` : (PERIODS.find((p) => p.k === ST.ui.period) || PERIODS[2]).label);
const cmpLabel = () => ({ prev: "vs período anterior", yoy: "vs ano passado", none: "sem comparação", custom: ST.ui.cmpCustom ? `vs ${fmtD(ST.ui.cmpCustom.since)} a ${fmtD(ST.ui.cmpCustom.until)}` : "vs personalizado" })[ST.ui.cmp] || "vs período anterior";

// ---------- tooltip ----------
const tip = $("#tip");
const showTip = (NS.showTip = (html, x, y) => {
  setHTML(tip, html);
  tip.hidden = false;
  const w = tip.offsetWidth, hh = tip.offsetHeight;
  let left = x + 14, top = y + 14;
  if (left + w > innerWidth - 8) left = x - w - 14;
  if (top + hh > innerHeight - 8) top = y - hh - 14;
  tip.style.left = Math.max(8, left) + "px";
  tip.style.top = Math.max(8, top) + "px";
});
const hideTip = (NS.hideTip = () => { tip.hidden = true; });

// ---------- charts ----------
const niceStep = (span, n = 4) => {
  if (!(span > 0)) return 1;
  const raw0 = span / n;
  const p = Math.pow(10, Math.floor(Math.log10(raw0)));
  const f = raw0 / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
};
const niceMax = (v, n = 4) => {
  if (!(v > 0)) return 1;
  const st = niceStep(v, n);
  return Math.ceil(v / st) * st;
};
const barPath = (x0, x1, yTop, yBase) => {
  const r = Math.min(4, (x1 - x0) / 2, Math.max(0, yBase - yTop));
  if (yBase - yTop < 0.5) return "";
  return `M${x0},${yBase}V${yTop + r}Q${x0},${yTop} ${x0 + r},${yTop}H${x1 - r}Q${x1},${yTop} ${x1},${yTop + r}V${yBase}Z`;
};
const svgText = (x, y, s, o = {}) => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}"${o.anchor ? ` text-anchor="${o.anchor}"` : ""}${o.cls ? ` class="${o.cls}"` : ""}>${esc(s)}</text>`;

/* Two stacked, synced panels (never a dual axis): daily spend bars on top, one metric line below.
   cfg: {days:[{date,spend,m,cm}], mKey, mLabel, cur, refs:[{v,label}], band:{since,until}, notes:[{date,title,color}], onNote} */
function drawStack(box, cfg) {
  const W = Math.max(300, box.clientWidth || 600);
  const n = cfg.days.length;
  if (!n) { setHTML(box, h`<p class="note">Sem dias para mostrar.</p>`); return; }
  const pl = 64, pr = 92, pt = 22, H1 = 120, gap = 44, H2 = 130, pb = 26;
  const iw = W - pl - pr;
  const step = iw / n;
  const x = (i) => pl + step * (i + 0.5);
  const bw = Math.max(1, Math.min(24, step * 0.72));
  const sp = cfg.days.map((d) => d.spend || 0);
  const maxS = niceMax(Math.max(...sp, 0.01));
  const y1 = (v) => pt + H1 - (H1 * v) / maxS;
  const mvals = cfg.days.flatMap((d) => [d.m, d.cm]).concat((cfg.refs || []).map((r) => r.v)).filter(isNum);
  const maxM = niceMax(Math.max(...mvals, 0.01));
  const top2 = pt + H1 + gap;
  const y2 = (v) => top2 + H2 - (H2 * v) / maxM;
  const HH = top2 + H2 + pb;
  const parts = [];
  // selected period band
  if (cfg.band) {
    const i0 = cfg.days.findIndex((d) => d.date >= cfg.band.since);
    let i1 = -1;
    cfg.days.forEach((d, i) => { if (d.date <= cfg.band.until) i1 = i; });
    if (i0 >= 0 && i1 >= i0 && !(i0 === 0 && i1 === n - 1)) {
      parts.push(`<rect class="band" x="${(pl + step * i0).toFixed(1)}" y="${pt}" width="${(step * (i1 - i0 + 1)).toFixed(1)}" height="${(top2 + H2 - pt).toFixed(1)}" rx="4"/>`);
    }
  }
  // grids + y labels
  const gridY = (maxV, yf, f) => {
    const st = niceStep(maxV);
    for (let v = 0; v <= maxV + 1e-9; v += st) {
      parts.push(`<line x1="${pl}" x2="${pl + iw}" y1="${yf(v).toFixed(1)}" y2="${yf(v).toFixed(1)}" stroke="var(--grid)"/>`);
      parts.push(svgText(pl - 8, yf(v) + 4, f(v), { anchor: "end" }));
    }
  };
  gridY(maxS, y1, (v) => fmt.money(v, cfg.cur, { compact: v >= 1000, dec: v >= 1000 ? undefined : 0 }));
  gridY(maxM, y2, (v) => mfmt(cfg.mKey, v, cfg.cur));
  parts.push(svgText(pl, pt - 9, "Gasto por dia", { cls: "lbl" }));
  parts.push(svgText(pl, top2 - 12, cfg.mLabel, { cls: "lbl" }));
  // bars
  for (let i = 0; i < n; i++) {
    const v = sp[i];
    if (v > 0) parts.push(`<path d="${barPath(x(i) - bw / 2, x(i) + bw / 2, y1(v), y1(0))}" fill="var(--s1)"/>`);
  }
  // reference lines
  for (const r of cfg.refs || []) {
    if (!isNum(r.v) || r.v > maxM) continue;
    const yy = y2(r.v).toFixed(1);
    parts.push(`<line class="refl" x1="${pl}" x2="${pl + iw}" y1="${yy}" y2="${yy}"/>`);
    parts.push(svgText(pl + iw + 6, +yy + 4, `${r.label} ${mfmt(cfg.mKey, r.v, cfg.cur)}`));
  }
  // comparison line (thin, dotted)
  const seg = (key, stroke, dash, wdt) => {
    let d = "", pen = false;
    cfg.days.forEach((dd, i) => {
      const v = dd[key];
      if (!isNum(v)) { pen = false; return; }
      d += (pen ? "L" : "M") + x(i).toFixed(1) + "," + y2(v).toFixed(1);
      pen = true;
    });
    if (d) parts.push(`<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${wdt}" ${dash ? `stroke-dasharray="${dash}"` : ""} stroke-linejoin="round" stroke-linecap="round"/>`);
  };
  if (cfg.days.some((d) => isNum(d.cm))) seg("cm", "var(--muted)", "2 3", 1.5);
  seg("m", "var(--s2)", "", 2);
  cfg.days.forEach((dd, i) => {
    if (isNum(dd.m) && (i === 0 || !isNum(cfg.days[i - 1].m)) && (i === n - 1 || !isNum(cfg.days[i + 1].m))) parts.push(`<circle cx="${x(i).toFixed(1)}" cy="${y2(dd.m).toFixed(1)}" r="3.5" fill="var(--s2)" stroke="var(--panel)" stroke-width="2"/>`);
  });
  // x labels
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 64))));
  for (let i = 0; i < n; i += every) parts.push(svgText(x(i), top2 + H2 + 17, fmtD(cfg.days[i].date), { anchor: "middle" }));
  parts.push(`<line x1="${pl}" x2="${pl + iw}" y1="${y1(0)}" y2="${y1(0)}" stroke="var(--axis)"/><line x1="${pl}" x2="${pl + iw}" y1="${y2(0)}" y2="${y2(0)}" stroke="var(--axis)"/>`);
  // chart notes
  for (const nt of cfg.notes || []) {
    const i = cfg.days.findIndex((d) => d.date === nt.date);
    if (i < 0) continue;
    parts.push(`<g class="note-mk" data-note="${esc(nt.id)}" tabindex="0" role="button" aria-label="Nota: ${esc(nt.title)}"><line x1="${x(i).toFixed(1)}" x2="${x(i).toFixed(1)}" y1="${pt}" y2="${top2 + H2}" stroke="${esc(nt.color || "var(--s3)")}" stroke-width="1" stroke-dasharray="1 3"/><circle cx="${x(i).toFixed(1)}" cy="${(top2 + H2 + 4).toFixed(1)}" r="5" fill="${esc(nt.color || "var(--s3)")}" stroke="var(--panel)" stroke-width="2"/></g>`);
  }
  parts.push(`<line class="xh" id="xh" x1="0" x2="0" y1="${pt}" y2="${top2 + H2}" visibility="hidden"/>`);
  for (let i = 0; i < n; i++) parts.push(`<rect class="hit" data-i="${i}" x="${(pl + step * i).toFixed(1)}" y="${pt}" width="${step.toFixed(1)}" height="${(top2 + H2 - pt).toFixed(1)}"/>`);
  const label = `Gasto diário e ${cfg.mLabel} de ${fmtD(cfg.days[0].date)} a ${fmtD(cfg.days[n - 1].date)}`;
  box.innerHTML = `<svg viewBox="0 0 ${W} ${HH}" height="${HH}" role="img" aria-label="${esc(label)}">${parts.join("")}</svg>`;
  const svg = box.firstElementChild;
  const xh = svg.querySelector("#xh");
  svg.onpointermove = (e) => {
    const r = e.target.closest("rect.hit");
    if (!r) return;
    const i = +r.dataset.i;
    const d = cfg.days[i];
    xh.setAttribute("x1", x(i));
    xh.setAttribute("x2", x(i));
    xh.setAttribute("visibility", "visible");
    const note = (cfg.notes || []).filter((nn) => nn.date === d.date).map((nn) => h`<div class="small">Nota: ${nn.title}</div>`);
    showTip(h`<div><b>${fmtWeekday(d.date)} ${fmtDLong(d.date)}</b></div>
      <div class="tr"><span><i class="key" style="background:var(--s1)"></i>Gasto</span><b>${fmt.money(d.spend, cfg.cur)}</b></div>
      <div class="tr"><span><i class="key" style="background:var(--s2)"></i>${cfg.mLabel}</span><b>${mfmt(cfg.mKey, d.m, cfg.cur)}</b></div>
      ${isNum(d.cm) ? h`<div class="tr"><span><i class="key" style="background:var(--muted)"></i>Comparação</span><b>${mfmt(cfg.mKey, d.cm, cfg.cur)}</b></div>` : ""}
      ${note}`, e.clientX, e.clientY);
  };
  svg.onpointerleave = () => { xh.setAttribute("visibility", "hidden"); hideTip(); };
  svg.onclick = (e) => {
    const g = e.target.closest("[data-note]");
    if (g && cfg.onNote) return cfg.onNote(g.dataset.note);
    const r = e.target.closest("rect.hit");
    if (r && cfg.onDay) cfg.onDay(cfg.days[+r.dataset.i].date);
  };
}
// Mount a chart that redraws at its own width.
const chartObservers = new WeakMap();
function mountChart(box, draw) {
  draw();
  if (chartObservers.has(box)) chartObservers.get(box).disconnect();
  let w = box.clientWidth;
  const ro = new ResizeObserver(() => { if (Math.abs(box.clientWidth - w) > 4) { w = box.clientWidth; draw(); } });
  ro.observe(box);
  chartObservers.set(box, ro);
}
function sparkline(vals, o = {}) {
  const v = vals.map((x) => (isNum(x) ? x : null));
  const nums = v.filter(isNum);
  if (nums.length < 2) return "";
  const W = o.w || 120, H = o.h || 28;
  const mx = Math.max(...nums), mn = Math.min(...nums, 0);
  const x = (i) => (i / (v.length - 1)) * (W - 4) + 2;
  const y = (n) => H - 3 - ((n - mn) / (mx - mn || 1)) * (H - 6);
  let d = "", pen = false;
  v.forEach((n, i) => { if (!isNum(n)) { pen = false; return; } d += (pen ? "L" : "M") + x(i).toFixed(1) + "," + y(n).toFixed(1); pen = true; });
  return raw(`<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><path d="${d}" fill="none" stroke="var(--s1)" stroke-width="1.6" stroke-linejoin="round"/></svg>`);
}
function funnelHTML(steps, cur) {
  const max = Math.max(...steps.map((s) => s.v || 0), 1);
  return h`<div class="funnel">${steps.map((s, i) => {
    const prev = i > 0 ? steps[i - 1].v : null;
    const rate = isNum(prev) && prev > 0 && isNum(s.v) ? (s.v / prev) * 100 : null;
    return h`<div class="fstep"><span>${s.label}</span><div class="ftrack"><div class="fbar" style="width:${(((s.v || 0) / max) * 100).toFixed(1)}%"></div></div><span class="fv"><b>${fmt.int(s.v)}</b>${i > 0 ? h`<small>${rate === null ? "-" : fmt.pct(rate, 1)} do passo anterior</small>` : ""}</span></div>`;
  })}</div>`;
}

Object.assign(NS, { pill, badges, accountPicker, periodPicker, cmpPicker, periodLabel, cmpLabel, drawStack, mountChart, sparkline, funnelHTML, mhead, niceMax });
