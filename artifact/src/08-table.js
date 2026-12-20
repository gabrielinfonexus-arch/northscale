/* Table kit: every table sorts by any column (empty values always last) and filters by range (minimum and
   maximum), with the same control on the phone and on the desktop. The state of each table lives in
   ST.ui.tk, so it comes back after a reload. Handlers are delegated once, on the document. */

const TK = (NS.TK = {
  reg: {}, // id -> { cols, redraw }
  st(id, def = {}) {
    ST.ui.tk ||= {};
    const s = (ST.ui.tk[id] ||= { sort: def.sort ?? null, dir: def.dir ?? -1, f: {} });
    s.f ||= {};
    return s;
  },
  use(id, cols, redraw) { this.reg[id] = { cols, redraw }; },
  active(st) { return Object.entries(st.f || {}).filter(([, v]) => v && (isNum(v[0]) || isNum(v[1]))); },
  // rows filtered and sorted; o.pin(row) keeps a row last whatever the order (e.g. "Sem URL")
  apply(rows, cols, st, o = {}) {
    const byK = Object.fromEntries(cols.map((c) => [c.k, c]));
    const nul = (v) => v === null || v === undefined || (typeof v === "number" && !Number.isFinite(v));
    let out = rows.filter((r) => {
      for (const [k, [mn, mx]] of this.active(st)) {
        const c = byK[k];
        if (!c) continue;
        const v = c.get(r);
        if (nul(v)) return false;
        if (isNum(mn) && v < mn) return false;
        if (isNum(mx) && v > mx) return false;
      }
      return true;
    });
    const c = byK[st.sort];
    const dir = st.dir === 1 ? 1 : -1;
    out = out.map((r, i) => ({ r, i, v: c ? c.get(r) : null, p: o.pin && o.pin(r) ? 1 : 0 }));
    out.sort((a, b) => {
      if (a.p !== b.p) return a.p - b.p;
      if (!c) return a.i - b.i;
      const na = nul(a.v), nb = nul(b.v);
      if (na !== nb) return na ? 1 : -1;
      if (na) return a.i - b.i;
      if (typeof a.v === "string" || typeof b.v === "string") return dir * String(a.v).localeCompare(String(b.v), LOC) || a.i - b.i;
      return dir * (a.v - b.v) || a.i - b.i;
    });
    return out.map((x) => x.r);
  },
  bar(id, cols, st, o = {}) {
    const n = this.active(st).length;
    return h`<div class="tk" data-tk="${id}"><label class="small muted" for="tk-${id}-s">Ordenar por</label><select class="sel sel-sm" id="tk-${id}-s" data-tk-sort>${o.none ? h`<option value="" ${!st.sort ? "selected" : ""}>${o.none}</option>` : ""}${cols.filter((c) => c.sort !== false).map((c) => h`<option value="${c.k}" ${st.sort === c.k ? "selected" : ""}>${c.label}</option>`)}</select><button type="button" class="btn sm" data-tk-dir title="Inverter a ordem">${st.dir === 1 ? "Crescente" : "Decrescente"}</button><button type="button" class="btn sm" data-tk-filter aria-haspopup="dialog">Filtrar por faixa${n ? ` (${n})` : ""}</button>${n ? h`<button type="button" class="btn sm ghost" data-tk-clear>Limpar filtros</button>` : ""}${o.extra || ""}</div>`;
  },
  th(id, col, st) {
    const on = st.sort === col.k;
    return h`<th class="${col.lft ? "lft" : ""}${on ? " sorted" : ""}${col.thCls ? " " + col.thCls : ""}" aria-sort="${on ? (st.dir === 1 ? "ascending" : "descending") : "none"}"${col.tip ? raw(` title="${esc(col.tip)}"`) : ""}><button type="button" class="thb" data-tk-col="${col.k}" data-tk-id="${id}">${col.label}${on ? (st.dir === 1 ? " ↑" : " ↓") : ""}</button></th>`;
  },
  idOf(el) { const w = el.closest("[data-tk],[data-tk-id]"); return w ? w.dataset.tk || w.dataset.tkId : null; },
  filterPop(anchor, id) {
    const r = this.reg[id];
    if (!r) return;
    const st = this.st(id);
    const cols = r.cols.filter((c) => c.num !== false);
    openPop(anchor, h`<form class="tkpop stack" id="tkf"><b class="small">Filtrar por faixa</b><p class="note">Deixe em branco para não limitar. Valores na unidade da coluna.</p>
      <div class="tkgrid">${cols.map((c) => { const v = st.f[c.k] || []; return h`<label class="small" for="tkn-${c.k}">${c.label}${c.unit ? ` (${c.unit})` : ""}</label><input class="inp num" id="tkn-${c.k}" data-min="${c.k}" inputmode="decimal" placeholder="mín." value="${isNum(v[0]) ? String(v[0]) : ""}" aria-label="${c.label} mínimo"><input class="inp num" data-max="${c.k}" inputmode="decimal" placeholder="máx." value="${isNum(v[1]) ? String(v[1]) : ""}" aria-label="${c.label} máximo">`; })}</div>
      <div class="row"><button class="btn pri sm" type="submit">Aplicar</button><button class="btn sm" type="button" id="tkf-clear">Limpar</button></div></form>`, (p) => {
      const f = p.querySelector("#tkf");
      const num = (x) => { const t = String(x || "").trim(); if (!t) return null; const v = typeof parseInput === "function" ? parseInput(t) : Number(t.replace(",", ".")); return isNum(v) ? v : null; };
      f.onsubmit = (e) => {
        e.preventDefault();
        const nf2 = {};
        for (const c of cols) {
          const mn = num(f.querySelector(`[data-min="${c.k}"]`).value), mx = num(f.querySelector(`[data-max="${c.k}"]`).value);
          if (isNum(mn) || isNum(mx)) nf2[c.k] = [mn, mx];
        }
        st.f = nf2;
        saveUi();
        closePop();
        r.redraw();
      };
      p.querySelector("#tkf-clear").onclick = () => { st.f = {}; saveUi(); closePop(); r.redraw(); };
    });
  },
});
document.addEventListener("click", (e) => {
  const col = e.target.closest("[data-tk-col]");
  const dirB = e.target.closest("[data-tk-dir]");
  const filt = e.target.closest("[data-tk-filter]");
  const clr = e.target.closest("[data-tk-clear]");
  const el = col || dirB || filt || clr;
  if (!el) return;
  const id = TK.idOf(el);
  const r = id && TK.reg[id];
  if (!r) return;
  e.preventDefault();
  e.stopPropagation();
  const st = TK.st(id);
  if (col) { if (st.sort === col.dataset.tkCol) st.dir = st.dir === 1 ? -1 : 1; else { st.sort = col.dataset.tkCol; st.dir = -1; } }
  else if (dirB) st.dir = st.dir === 1 ? -1 : 1;
  else if (clr) st.f = {};
  else if (filt) { TK.filterPop(filt, id); return; }
  saveUi();
  r.redraw();
}, true);
document.addEventListener("change", (e) => {
  const s = e.target.closest("[data-tk-sort]");
  if (!s) return;
  const id = TK.idOf(s);
  const r = id && TK.reg[id];
  if (!r) return;
  const st = TK.st(id);
  st.sort = s.value || null;
  saveUi();
  r.redraw();
});
