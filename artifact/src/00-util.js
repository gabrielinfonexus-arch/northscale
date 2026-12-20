/* NorthScale Dashboard (Meta) - utilities shared by every screen. */
const NS = (window.NS = window.NS || {});
// JSON.parse that keeps long integer ids (Instagram ids have 17 digits, past 2^53) as strings
const quoteBigInts = (s) => {
  let out = "", i = 0, inStr = false;
  const n = s.length;
  while (i < n) {
    const ch = s[i];
    if (inStr) {
      if (ch === "\\") { out += ch + (s[i + 1] ?? ""); i += 2; continue; }
      if (ch === '"') inStr = false;
      out += ch; i++; continue;
    }
    if (ch === '"') { inStr = true; out += ch; i++; continue; }
    if ((ch >= "0" && ch <= "9") || ch === "-") {
      let j = i + 1;
      while (j < n && "0123456789.eE+-".includes(s[j])) j++;
      const tok = s.slice(i, j);
      out += /^-?\d{16,}$/.test(tok) ? '"' + tok + '"' : tok;
      i = j; continue;
    }
    out += ch; i++;
  }
  return out;
};
const jparse = (s) => JSON.parse(/\d{16}/.test(s) ? quoteBigInts(s) : s);
NS.jparse = jparse;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

// ---------- Safe HTML ----------
// Every value from Meta, the db, files or Claude is text. h`...` escapes every
// interpolation unless it is wrapped with raw() (markup this file itself built).
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
class Raw {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}
const raw = (s) => new Raw(String(s ?? ""));
const part = (v) => {
  if (v === null || v === undefined || v === false) return "";
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(part).join("");
  return esc(v);
};
const h = (strings, ...vals) => {
  let out = "";
  for (let i = 0; i < strings.length; i++) {
    out += strings[i];
    if (i < vals.length) out += part(vals[i]);
  }
  return new Raw(out);
};
const safeUrl = (u) => (typeof u === "string" && /^https:\/\//i.test(u) ? u : null);
const setHTML = (el, html) => { if (el) el.innerHTML = String(html); };

// ---------- Numbers ----------
// Interface language PT (default) or EN: numbers and dates follow it (names, URLs and copy are never translated).
let LOC = (() => { try { return (JSON.parse(localStorage.getItem("ns.ui.v1")) || {}).lang === "en" ? "en-US" : "pt-BR"; } catch { return "pt-BR"; } })();
const nfc = new Map();
const nf = (o) => {
  const k = JSON.stringify(o);
  if (!nfc.has(k)) nfc.set(k, new Intl.NumberFormat(LOC, o));
  return nfc.get(k);
};
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const num = (v) => {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "object" && "value" in v) v = v.value;
  const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
};
const div = (a, b) => (isNum(a) && isNum(b) && b !== 0 ? a / b : null);
const fmt = {
  money(v, cur = "USD", o = {}) {
    if (!isNum(v)) return "-";
    const big = Math.abs(v) >= 10000;
    try {
      return nf({ style: "currency", currency: cur || "USD", minimumFractionDigits: o.dec ?? (big ? 0 : 2), maximumFractionDigits: o.dec ?? (big ? 0 : 2), notation: o.compact ? "compact" : "standard" }).format(v);
    } catch {
      return `${cur} ${nf({ maximumFractionDigits: 2 }).format(v)}`;
    }
  },
  int(v) { return isNum(v) ? nf({ maximumFractionDigits: 0 }).format(Math.round(v)) : "-"; },
  dec(v, d = 2) { return isNum(v) ? nf({ minimumFractionDigits: d, maximumFractionDigits: d }).format(v) : "-"; },
  pct(v, d = 2) { return isNum(v) ? nf({ minimumFractionDigits: d, maximumFractionDigits: d }).format(v) + "%" : "-"; },
  ratio(v) { return isNum(v) ? nf({ minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v) : "-"; },
  sec(v) { return isNum(v) ? nf({ minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v) + " s" : "-"; },
  compact(v) { return isNum(v) ? nf({ notation: "compact", maximumFractionDigits: 1 }).format(v) : "-"; },
  signedPct(v) {
    if (!isNum(v)) return "-";
    const s = nf({ minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Math.abs(v * 100));
    return (v > 0 ? "+" : v < 0 ? "-" : "") + s + "%";
  },
};

// ---------- Dates (account time zone, YYYY-MM-DD strings) ----------
const DAY = 86400000;
const ymdT = (s) => {
  const [y, m, d] = String(s).split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const tYmd = (t) => {
  const d = new Date(t);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
};
const addDays = (s, n) => tYmd(ymdT(s) + n * DAY);
const daysBetween = (a, b) => Math.round((ymdT(b) - ymdT(a)) / DAY); // b - a
const localYmd = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dtfc = new Map();
NS.setLocale = (l) => { LOC = l; nfc.clear(); dtfc.clear(); };
const dtf = (o) => {
  const k = JSON.stringify(o);
  if (!dtfc.has(k)) dtfc.set(k, new Intl.DateTimeFormat(o.locale || LOC, o));
  return dtfc.get(k);
};
const todayIn = (tz) => {
  try {
    return dtf({ locale: "en-CA", timeZone: tz || undefined, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  } catch {
    return localYmd();
  }
};
const yesterdayIn = (tz) => addDays(todayIn(tz), -1);
// The calendar day (YYYY-MM-DD) and the clock (HH:MM) of a timestamp in a time zone.
const dayIn = (ms, tz) => { try { return dtf({ locale: "en-CA", timeZone: tz || undefined, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms)); } catch { return localYmd(new Date(ms)); } };
const timeIn = (ms, tz) => (isNum(ms) ? dtf({ timeZone: tz || undefined, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(ms)) : "-");
const SP = "America/Sao_Paulo";
const fmtD = (s, o = { day: "2-digit", month: "2-digit" }) => (s ? dtf({ ...o, timeZone: "UTC" }).format(new Date(ymdT(s))) : "-");
const fmtDLong = (s) => fmtD(s, { day: "2-digit", month: "2-digit", year: "numeric" });
const fmtWeekday = (s) => fmtD(s, { weekday: "short" });
const weekdayOf = (s) => new Date(ymdT(s)).getUTCDay();
const fmtWhen = (ms) => {
  if (!isNum(ms)) return "-";
  return dtf({ timeZone: SP, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(ms)) + " (SP)";
};
const ago = (ms) => {
  if (!isNum(ms)) return "nunca";
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return "agora";
  if (m < 60) return `há ${m} min`;
  const hh = Math.round(m / 60);
  if (hh < 48) return `há ${hh} h`;
  return `há ${Math.round(hh / 24)} dias`;
};
const monthKey = (s) => s.slice(0, 7);
const isoWeekStart = (s) => addDays(s, -((weekdayOf(s) + 6) % 7)); // Monday

// ---------- Misc ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ALNUM = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const rid = (n = 12) => {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return Array.from(a, (x) => ALNUM[x % ALNUM.length]).join("");
};
const debounce = (fn, ms) => {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
};
const slug = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "conta";
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const uniq = (a) => [...new Set(a)];
const by = (f, dir = 1) => (a, b) => {
  const x = f(a), y = f(b);
  if (x === y) return 0;
  if (x === null || x === undefined) return 1;
  if (y === null || y === undefined) return -1;
  return (x < y ? -1 : 1) * dir;
};
const groupBy = (arr, f) => arr.reduce((m, x) => ((m[f(x)] ||= []).push(x), m), {});
const ls = {
  get(k, d) {
    try {
      const v = localStorage.getItem(k);
      return v === null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* storage can be missing; the page works without it */
    }
  },
};
// A tiny event bus so screens can redraw only what changed.
const bus = {
  m: new Map(),
  on(e, f) {
    (this.m.get(e) || this.m.set(e, new Set()).get(e)).add(f);
    return () => this.m.get(e)?.delete(f);
  },
  emit(e, d) {
    for (const f of this.m.get(e) || []) {
      try {
        f(d);
      } catch (err) {
        console.error(err);
      }
    }
  },
};
const domainOf = (u) => {
  try {
    const host = new URL(u).hostname.replace(/^www\./, "");
    if (/^(fb\.me|l\.facebook\.com|facebook\.com|m\.facebook\.com|instagram\.com)$/.test(host)) return null;
    const p = host.split(".");
    if (p.length > 2) {
      const sld = p.slice(-2).join(".");
      if (/^(co|com|org|net)\.[a-z]{2}$/.test(sld)) return p.slice(-3).join(".");
      return sld;
    }
    return host;
  } catch {
    return null;
  }
};
const ICON = {
  check: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
  spark: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.9 5.8L20 10l-6.1 1.2L12 17l-1.9-5.8L4 10l6.1-1.2z"/></svg>',
  alert: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg>',
  x: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m15 9-6 6M9 9l6 6"/></svg>',
  minus: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12h8"/></svg>',
  up: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
  down: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M19 12l-7 7-7-7"/></svg>',
  flat: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>',
  refresh: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>',
  ext: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>',
  plus: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  back: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>',
  close: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  mic: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M19 10v1a7 7 0 0 1-14 0v-1M12 18v4"/></svg>',
  download: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>',
  upload: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/></svg>',
};
const icon = (k) => raw(ICON[k] || "");
// Capabilities: window.claude may be missing (a copy of the page opened outside Claude).
// The dashboard's AI can be paused (Targets > Configurações, paused by default): every Claude call of the page goes
// through this guard, so nothing spends the Claude usage limit while it is paused.
NS.aiPaused = () => !(NS.ST && NS.ST.settings && NS.ST.settings.aiEnabled === true);
const aiGuard = (s) => {
  if (!s) return s;
  const stop = () => Promise.reject({ code: "ai_paused", message: "IA do painel pausada" });
  const g = (...a) => (NS.aiPaused() ? stop() : s(...a));
  g.json = (...a) => (NS.aiPaused() ? stop() : s.json(...a));
  g.limits = (...a) => s.limits(...a);
  return g;
};
const capUse = (n) => { try { return window.claude && window.claude.use ? Promise.resolve(window.claude.use(n)).then((v) => (n === "sample" ? aiGuard(v) : v)).catch(() => null) : Promise.resolve(null); } catch { return Promise.resolve(null); } };

Object.assign(NS, { capUse, $, $$, esc, h, raw, Raw, safeUrl, setHTML, fmt, num, div, isNum, addDays, daysBetween, todayIn, yesterdayIn, fmtD, fmtDLong, fmtWhen, ago, rid, slug, ls, bus, icon, domainOf, by, groupBy, uniq, clamp, sleep, debounce, ymdT, tYmd, monthKey, isoWeekStart, weekdayOf, fmtWeekday, localYmd, SP });
